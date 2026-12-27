import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { getCurrentMachineFingerprint } from './machineFingerprint';
import * as schema from './schema';
import type { PermissionKey, RoleName } from '@/types/models';
import { APP_META, DEFAULT_SETTINGS } from '@/utils/constants';

export type MenovaDb = BetterSQLite3Database<typeof schema>;
type MenovaTransaction = Parameters<Parameters<MenovaDb['transaction']>[0]>[0];

export interface DatabaseContext {
  sqlite: Database.Database;
  db: MenovaDb;
  dbPath: string;
  close: () => void;
  getDiagnostics: () => DatabaseDiagnostics;
}

export interface DatabaseDiagnostics {
  databasePath: string;
  databaseSizeBytes: number;
  walMode: boolean;
  foreignKeysEnabled: boolean;
  integrityOk: boolean;
  migrationsApplied: number;
  migrationNames: string[];
}

export function initializeDatabase(dbPath: string, migrationsFolder: string): DatabaseContext {
  if (dbPath !== ':memory:') {
    const parentDir = dirname(dbPath);
    if (!existsSync(parentDir)) {
      mkdirSync(parentDir, { recursive: true, mode: 0o700 });
    }
    try {
      chmodSync(parentDir, 0o700);
    } catch {
      // Ignore on filesystems that do not support POSIX chmod (e.g. Windows).
    }
  }

  const sqlite = new Database(dbPath);
  if (dbPath !== ':memory:') {
    try {
      chmodSync(dbPath, 0o600);
    } catch {
      // Ignore on filesystems that do not support POSIX chmod (e.g. Windows).
    }
  }
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('busy_timeout = 5000');

  const db = drizzle(sqlite, { schema });

  migrate(db, {
    migrationsFolder,
    migrationsTable: 'schema_migrations'
  });

  seedInitialData(db);

  const getDiagnostics = (): DatabaseDiagnostics => {
    const journalRow = sqlite.pragma('journal_mode', { simple: true }) as string;
    const fkRow = sqlite.pragma('foreign_keys', { simple: true }) as number;
    const integrityRow = sqlite.pragma('integrity_check(1)', { simple: true }) as string;

    let migrationRows: Array<{ id: number; hash: string; created_at: number }> = [];
    try {
      migrationRows = sqlite
        .prepare('SELECT rowid as id, hash, created_at FROM schema_migrations ORDER BY rowid ASC')
        .all() as Array<{ id: number; hash: string; created_at: number }>;
    } catch {
      migrationRows = [];
    }

    const sizeBytes = dbPath !== ':memory:' && existsSync(dbPath) ? statSync(dbPath).size : 0;

    return {
      databasePath: dbPath,
      databaseSizeBytes: sizeBytes,
      walMode: String(journalRow).toLowerCase() === 'wal' || dbPath === ':memory:',
      foreignKeysEnabled: Number(fkRow) === 1,
      integrityOk: String(integrityRow).toLowerCase() === 'ok',
      migrationsApplied: migrationRows.length,
      migrationNames: migrationRows.map((m) => `v${String(m.id).padStart(4, '0')} (${m.hash.slice(0, 10)})`)
    };
  };

  const close = (): void => {
    try {
      if (sqlite.open) {
        sqlite.pragma('wal_checkpoint(PASSIVE)');
        sqlite.close();
      }
    } catch {
      if (sqlite.open) {
        sqlite.close();
      }
    }
  };

  return { sqlite, db, dbPath, close, getDiagnostics };
}

export function wipeBusinessData(db: MenovaDb): void {
  db.transaction((tx) => {
    tx.delete(schema.kitchenTicketItems).run();
    tx.delete(schema.kitchenTickets).run();
    tx.delete(schema.paymentAllocations).run();
    tx.delete(schema.customerLedger).run();
    tx.delete(schema.payments).run();
    tx.delete(schema.orderItems).run();
    tx.delete(schema.supplierPayments).run();
    tx.delete(schema.purchaseItems).run();
    tx.delete(schema.stockMovements).run();
    tx.delete(schema.recipeItems).run();
    tx.delete(schema.expenses).run();
    tx.delete(schema.orders).run();
    tx.delete(schema.purchases).run();
    tx.delete(schema.recipes).run();
    tx.delete(schema.users).run();
    tx.delete(schema.diningTables).run();
    tx.delete(schema.productVariants).run();
    tx.delete(schema.products).run();
    tx.delete(schema.categories).run();
    tx.delete(schema.halls).run();
    tx.delete(schema.ingredients).run();
    tx.delete(schema.suppliers).run();
    tx.delete(schema.expenseCategories).run();
    tx.delete(schema.cafes).run();
    tx.delete(schema.settings).run();
    tx.delete(schema.auditLogs).run();
    seedInitialDataInTransaction(tx);
  });
}

function seedInitialData(db: MenovaDb): void {
  db.transaction((tx) => seedInitialDataInTransaction(tx));
}

function seedInitialDataInTransaction(tx: MenovaTransaction): void {
  const now = new Date().toISOString();

    const existingCafe = tx.select({ id: schema.cafes.id }).from(schema.cafes).limit(1).get();
    if (!existingCafe) {
      tx.insert(schema.cafes)
        .values({
          id: randomUUID(),
          name: '',
          tagline: '',
          address: '',
          city: '',
          state: '',
          postalCode: '',
          phone: '',
          email: '',
          gstin: '',
          logoDataUrl: null,
          currencyCode: APP_META.DEFAULT_CURRENCY_CODE,
          currencySymbol: APP_META.DEFAULT_CURRENCY_SYMBOL,
          timezone: APP_META.DEFAULT_TIMEZONE,
          receiptHeader: '',
          receiptFooter: 'Thank you for visiting!',
          isInitialized: 0,
          createdAt: now,
          updatedAt: now
        })
        .run();
    }

    for (const def of DEFAULT_SETTINGS) {
      tx.insert(schema.settings)
        .values({
          key: def.key,
          value: def.value,
          category: def.category,
          description: def.description,
          updatedAt: now
        })
        .onConflictDoNothing()
        .run();
    }

    // Seed default roles & permissions
    const OWNER_PERMISSIONS: PermissionKey[] = [
      'pos.operate',
      'orders.cancel',
      'orders.refund',
      'menu.manage',
      'tables.manage',
      'kitchen.operate',
      'inventory.manage',
      'purchases.manage',
      'customers.manage',
      'expenses.manage',
      'reports.view',
      'settings.manage',
      'backup.manage',
      'users.manage',
      'licensing.manage'
    ];
    const CASHIER_PERMISSIONS: PermissionKey[] = [
      'pos.operate',
      'tables.manage',
      'kitchen.operate',
      'customers.manage'
    ];

    const existingRoles = tx.select().from(schema.roles).all();
    const roleMap = new Map<RoleName, string>();
    for (const r of existingRoles) {
      roleMap.set(r.name as RoleName, r.id);
    }

    if (!roleMap.has('owner')) {
      const ownerId = randomUUID();
      roleMap.set('owner', ownerId);
      tx.insert(schema.roles)
        .values({
          id: ownerId,
          name: 'owner',
          description: 'Full administrative, financial, inventory, backup, and user permissions',
          createdAt: now,
          updatedAt: now
        })
        .run();
    }
    if (!roleMap.has('cashier')) {
      const cashierId = randomUUID();
      roleMap.set('cashier', cashierId);
      tx.insert(schema.roles)
        .values({
          id: cashierId,
          name: 'cashier',
          description: 'POS billing, tables, kitchen queue, and customer checkout operations',
          createdAt: now,
          updatedAt: now
        })
        .run();
    }

    const existingPerms = tx.select().from(schema.permissions).all();
    if (existingPerms.length === 0) {
      for (const perm of OWNER_PERMISSIONS) {
        tx.insert(schema.permissions)
          .values({
            id: randomUUID(),
            roleId: roleMap.get('owner')!,
            permissionKey: perm,
            allowed: 1,
            createdAt: now
          })
          .onConflictDoNothing()
          .run();
      }
      for (const perm of OWNER_PERMISSIONS) {
        tx.insert(schema.permissions)
          .values({
            id: randomUUID(),
            roleId: roleMap.get('cashier')!,
            permissionKey: perm,
            allowed: CASHIER_PERMISSIONS.includes(perm) ? 1 : 0,
            createdAt: now
          })
          .onConflictDoNothing()
          .run();
      }
    }

    // Seed default expense categories on first initialization
    const existingExpCats = tx.select().from(schema.expenseCategories).limit(1).get();
    if (!existingExpCats) {
      const defaultExpCats = [
        'Rent & Utilities',
        'Staff Wages',
        'Dairy & Perishables',
        'Packaging & Supplies',
        'Maintenance',
        'Miscellaneous'
      ];
      for (const name of defaultExpCats) {
        tx.insert(schema.expenseCategories)
          .values({
            id: randomUUID(),
            name,
            description: '',
            isActive: 1,
            archivedAt: null,
            createdAt: now,
            updatedAt: now
          })
          .run();
      }
    }

    // Seed initial 7-day trial license on first initialization
    const existingLic = tx.select().from(schema.licenses).limit(1).get();
    if (!existingLic) {
      const trialEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      // const trialEnd = new Date(Date.now() + 60 * 1000).toISOString();
      const fingerprint = getCurrentMachineFingerprint();

      tx.insert(schema.licenses)
        .values({
          id: randomUUID(),
          productId: 'menova-local',
          cafeIdentifier: '',
          licenseKey: null,
          status: 'trial',
          trialStartedAt: now,
          trialEndsAt: trialEnd,
          lastSeenAt: now,
          issuedAt: null,
          expiresAt: null,
          isPerpetual: 0,
          signatureVerified: 0,
          machineFingerprint: fingerprint,
          createdAt: now,
          updatedAt: now
        })
        .run();
    }
}
