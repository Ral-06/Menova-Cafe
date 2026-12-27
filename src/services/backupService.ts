import { randomUUID } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync
} from 'node:fs';
import { basename, join } from 'node:path';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import type { DatabaseContext } from '@/database/client';
import { auditLogs, settings } from '@/database/schema';
import type { BackupFileInfo } from '@/types/models';
import { DomainValidationError } from './cafeService';
import type { AppLogger } from './logger';

const REQUIRED_CORE_TABLES = ['schema_migrations', 'cafes', 'settings', 'orders', 'audit_logs'] as const;

export function verifySqliteBackupIntegrity(
  backupPath: string,
  expectedMigrationHashes?: string[]
): {
  integrityOk: boolean;
  foreignKeysOk: boolean;
  schemaCompatible: boolean;
  incompatibilityReason: string | null;
  migrationsCount: number;
} {
  if (!existsSync(backupPath)) {
    return {
      integrityOk: false,
      foreignKeysOk: false,
      schemaCompatible: false,
      incompatibilityReason: 'Backup file does not exist.',
      migrationsCount: 0
    };
  }
  let testDb: Database.Database | null = null;
  try {
    testDb = new Database(backupPath, { readonly: true, fileMustExist: true });
    const integrity = testDb.pragma('integrity_check(1)', { simple: true }) as string;
    const pragmaOk = String(integrity).toLowerCase() === 'ok';
    if (!pragmaOk) {
      return {
        integrityOk: false,
        foreignKeysOk: false,
        schemaCompatible: false,
        incompatibilityReason: 'SQLite integrity_check failed (file is corrupt).',
        migrationsCount: 0
      };
    }

    const tableRows = testDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const tableSet = new Set(tableRows.map((t) => t.name));
    const missingTables = REQUIRED_CORE_TABLES.filter((t) => !tableSet.has(t));
    if (missingTables.length > 0) {
      return {
        integrityOk: false,
        foreignKeysOk: false,
        schemaCompatible: false,
        incompatibilityReason: `Missing core Menova tables: ${missingTables.join(', ')}.`,
        migrationsCount: 0
      };
    }

    const fkViolations = testDb.pragma('foreign_key_check') as unknown[];
    const foreignKeysOk = Array.isArray(fkViolations) && fkViolations.length === 0;

    const migrations = testDb
      .prepare('SELECT hash FROM schema_migrations ORDER BY rowid ASC')
      .all() as Array<{ hash: string }>;
    const migrationsCount = migrations.length;

    let schemaCompatible = migrationsCount >= 1;
    let incompatibilityReason: string | null = foreignKeysOk
      ? null
      : 'Foreign-key integrity violations found in backup.';

    if (!schemaCompatible) {
      incompatibilityReason = 'No applied migrations recorded in backup.';
    } else if (expectedMigrationHashes && expectedMigrationHashes.length > 0) {
      if (migrationsCount > expectedMigrationHashes.length) {
        schemaCompatible = false;
        incompatibilityReason = `Backup schema (${migrationsCount} migrations) is newer than this app (${expectedMigrationHashes.length}). Upgrade Menova before restoring.`;
      } else {
        for (let i = 0; i < migrations.length; i += 1) {
          if (migrations[i]?.hash !== expectedMigrationHashes[i]) {
            schemaCompatible = false;
            incompatibilityReason = 'Backup migration history is incompatible with Menova Local.';
            break;
          }
        }
      }
    }

    return {
      integrityOk: pragmaOk && foreignKeysOk && migrationsCount >= 1,
      foreignKeysOk,
      schemaCompatible,
      incompatibilityReason,
      migrationsCount
    };
  } catch (err) {
    return {
      integrityOk: false,
      foreignKeysOk: false,
      schemaCompatible: false,
      incompatibilityReason:
        err instanceof Error ? err.message : 'Unable to open SQLite database file.',
      migrationsCount: 0
    };
  } finally {
    testDb?.close();
  }
}

export class BackupService {
  constructor(
    private dbContext: DatabaseContext,
    private readonly defaultBackupDir: string,
    private readonly logger: AppLogger,
    private readonly onReopenDatabase: () => DatabaseContext
  ) {
    if (!existsSync(this.defaultBackupDir)) {
      mkdirSync(this.defaultBackupDir, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(this.defaultBackupDir, 0o700);
    } catch {
      // Ignore on filesystems without POSIX chmod.
    }
  }

  updateDatabaseContext(nextContext: DatabaseContext): void {
    this.dbContext = nextContext;
  }

  getBackupDirectory(): string {
    const row = this.dbContext.db
      .select()
      .from(settings)
      .where(eq(settings.key, 'backup.destination_dir'))
      .get();
    const configured = row?.value?.trim();
    const dir = configured && configured.length > 0 ? configured : this.defaultBackupDir;
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(dir, 0o700);
    } catch {
      // Ignore on filesystems without POSIX chmod.
    }
    return dir;
  }

  private getRetentionDays(): number {
    const row = this.dbContext.db
      .select()
      .from(settings)
      .where(eq(settings.key, 'backup.retention_days'))
      .get();
    const val = Number.parseInt(row?.value ?? '14', 10);
    return Number.isInteger(val) && val >= 1 ? val : 14;
  }

  private inferKind(fileName: string): BackupFileInfo['kind'] {
    if (fileName.includes('-auto-')) return 'auto';
    if (fileName.includes('-pre-update-')) return 'pre_update';
    if (fileName.includes('-pre-restore-')) return 'pre_restore';
    return 'manual';
  }

  private getExpectedMigrationHashes(): string[] {
    try {
      const rows = this.dbContext.sqlite
        .prepare('SELECT hash FROM schema_migrations ORDER BY rowid ASC')
        .all() as Array<{ hash: string }>;
      return rows.map((r) => r.hash);
    } catch {
      return [];
    }
  }

  inspectBackupFile(filePath: string): BackupFileInfo {
    const fileName = basename(filePath);
    const stat = statSync(filePath);
    const check = verifySqliteBackupIntegrity(filePath, this.getExpectedMigrationHashes());
    return {
      fileName,
      filePath,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      integrityOk: check.integrityOk,
      foreignKeysOk: check.foreignKeysOk,
      schemaCompatible: check.schemaCompatible,
      incompatibilityReason: check.incompatibilityReason,
      migrationsCount: check.migrationsCount,
      kind: this.inferKind(fileName)
    };
  }

  listBackups(): BackupFileInfo[] {
    const dir = this.getBackupDirectory();
    if (!existsSync(dir)) return [];

    const expectedHashes = this.getExpectedMigrationHashes();
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.db'))
      .sort()
      .reverse();

    return files.map((fileName) => {
      const filePath = join(dir, fileName);
      const stat = statSync(filePath);
      const check = verifySqliteBackupIntegrity(filePath, expectedHashes);
      return {
        fileName,
        filePath,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        integrityOk: check.integrityOk,
        foreignKeysOk: check.foreignKeysOk,
        schemaCompatible: check.schemaCompatible,
        incompatibilityReason: check.incompatibilityReason,
        migrationsCount: check.migrationsCount,
        kind: this.inferKind(fileName)
      };
    });
  }

  async createBackup(
    kind: 'auto' | 'manual' | 'pre_update' | 'pre_restore' = 'manual',
    overrideDestinationDir?: string
  ): Promise<BackupFileInfo> {
    const targetDir =
      overrideDestinationDir && overrideDestinationDir.trim().length > 0
        ? overrideDestinationDir.trim()
        : this.getBackupDirectory();

    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(targetDir, 0o700);
    } catch {
      // Ignore on filesystems without POSIX chmod.
    }

    const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
    const prefix =
      kind === 'auto'
        ? `menova-auto-${new Date().toISOString().slice(0, 10)}`
        : kind === 'pre_update'
          ? `menova-pre-update-${stamp}`
          : kind === 'pre_restore'
            ? `menova-pre-restore-${stamp}`
            : `menova-manual-${stamp}`;

    const fileName = `${prefix}.db`;
    const filePath = join(targetDir, fileName);

    // Use SQLite official online backup API (safe under WAL mode)
    await this.dbContext.sqlite.backup(filePath);
    try {
      chmodSync(filePath, 0o600);
    } catch {
      // Ignore on filesystems without POSIX chmod.
    }

    const check = verifySqliteBackupIntegrity(filePath, this.getExpectedMigrationHashes());
    if (!check.integrityOk || !check.schemaCompatible) {
      throw new DomainValidationError(
        check.incompatibilityReason ?? 'Generated backup failed SQLite integrity verification.'
      );
    }

    if (kind === 'auto') {
      this.rotateAutoBackups(targetDir);
    }

    const stat = statSync(filePath);

    try {
      this.dbContext.db
        .insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName: 'System',
          action: 'BACKUP_CREATED',
          entityType: 'backup',
          entityId: fileName,
          detailsJson: JSON.stringify({ kind, filePath, sizeBytes: stat.size }),
          createdAt: new Date().toISOString()
        })
        .run();
    } catch {
      // Non-fatal if called during restore teardown
    }

    this.logger.info('BackupService', 'Backup created and verified', {
      kind,
      filePath,
      sizeBytes: stat.size
    });

    return {
      fileName,
      filePath,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
      integrityOk: check.integrityOk,
      foreignKeysOk: check.foreignKeysOk,
      schemaCompatible: check.schemaCompatible,
      incompatibilityReason: check.incompatibilityReason,
      migrationsCount: check.migrationsCount,
      kind
    };
  }

  async runAutoDailyBackupIfNeeded(): Promise<BackupFileInfo | null> {
    const enabledRow = this.dbContext.db
      .select()
      .from(settings)
      .where(eq(settings.key, 'backup.auto_daily_enabled'))
      .get();
    if (enabledRow?.value !== 'true') {
      return null;
    }

    const dir = this.getBackupDirectory();
    const todayName = `menova-auto-${new Date().toISOString().slice(0, 10)}.db`;
    if (existsSync(join(dir, todayName))) {
      return null;
    }

    return this.createBackup('auto', dir);
  }

  private rotateAutoBackups(dir: string): void {
    const keep = this.getRetentionDays();
    try {
      const autoFiles = readdirSync(dir)
        .filter((f) => /^menova-auto-\d{4}-\d{2}-\d{2}\.db$/.test(f))
        .sort();
      if (autoFiles.length <= keep) return;
      for (const oldFile of autoFiles.slice(0, autoFiles.length - keep)) {
        unlinkSync(join(dir, oldFile));
      }
    } catch (err) {
      this.logger.warn('BackupService', 'Failed rotating old auto backups', {
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }

  async restoreBackup(
    backupFilePath: string
  ): Promise<{ restoredFrom: string; safetyBackupPath: string }> {
    const expectedHashes = this.getExpectedMigrationHashes();
    const preCheck = verifySqliteBackupIntegrity(backupFilePath, expectedHashes);
    if (!preCheck.integrityOk || !preCheck.schemaCompatible) {
      throw new DomainValidationError(
        preCheck.incompatibilityReason ??
          'Selected backup file failed SQLite integrity or schema compatibility verification.'
      );
    }

    const liveDbPath = this.dbContext.dbPath;
    if (liveDbPath === ':memory:') {
      throw new DomainValidationError('Restore is not supported for in-memory databases.');
    }

    // Mandatory pre-restore safety snapshot — never overwrite the only existing database!
    const safetyBackup = await this.createBackup('pre_restore', this.defaultBackupDir);

    this.dbContext.close();

    try {
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${liveDbPath}${suffix}`;
        if (existsSync(sidecar)) {
          rmSync(sidecar, { force: true });
        }
      }

      copyFileSync(backupFilePath, liveDbPath);
      try {
        chmodSync(liveDbPath, 0o600);
      } catch {
        // Ignore on filesystems without POSIX chmod.
      }

      const newCtx = this.onReopenDatabase();
      this.dbContext = newCtx;

      // Verify restored & migrated DB passes integrity and FK checks
      const postIntegrity = newCtx.sqlite.pragma('integrity_check(1)', { simple: true }) as string;
      const postFks = newCtx.sqlite.pragma('foreign_key_check') as unknown[];
      if (String(postIntegrity).toLowerCase() !== 'ok' || postFks.length > 0) {
        throw new Error('Post-restore database verification failed.');
      }

      newCtx.db
        .insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName: 'Owner',
          action: 'DATABASE_RESTORED',
          entityType: 'backup',
          entityId: basename(backupFilePath),
          detailsJson: JSON.stringify({
            restoredFrom: backupFilePath,
            safetyBackupPath: safetyBackup.filePath
          }),
          createdAt: new Date().toISOString()
        })
        .run();

      this.logger.warn('BackupService', 'Database restored from backup', {
        restoredFrom: backupFilePath,
        safetyBackupPath: safetyBackup.filePath
      });

      return {
        restoredFrom: backupFilePath,
        safetyBackupPath: safetyBackup.filePath
      };
    } catch (err) {
      // Attempt automatic rollback from safetyBackup
      try {
        copyFileSync(safetyBackup.filePath, liveDbPath);
        this.dbContext = this.onReopenDatabase();
      } catch {
        // Re-throw original error
      }
      throw new DomainValidationError(
        `Restore failed and rolled back to safety snapshot: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }
}
