import os from 'node:os';
import type { DatabaseContext } from '@/database/client';
import type { SystemHealthInfo } from '@/types/models';
import { APP_META } from '@/utils/constants';
import type { AppLogger } from './logger';

export class SystemService {
  constructor(
    private readonly dbContext: DatabaseContext,
    private readonly logger: AppLogger,
    private readonly appVersion: string
  ) {}

  getHealth(): SystemHealthInfo {
    const dbDiag = this.dbContext.getDiagnostics();

    return {
      appName: APP_META.NAME,
      appVersion: this.appVersion,
      phase: APP_META.PHASE,
      nodeVersion: process.versions.node,
      electronVersion: process.versions.electron ?? 'N/A',
      chromiumVersion: process.versions.chrome ?? 'N/A',
      platform: process.platform,
      arch: process.arch,
      osRelease: os.release(),
      totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
      databasePath: dbDiag.databasePath,
      databaseSizeBytes: dbDiag.databaseSizeBytes,
      walMode: dbDiag.walMode,
      foreignKeysEnabled: dbDiag.foreignKeysEnabled,
      integrityOk: dbDiag.integrityOk,
      migrationsApplied: dbDiag.migrationsApplied,
      migrationNames: dbDiag.migrationNames,
      logFilePath: this.logger.getCurrentLogFilePath(),
      windowsSupportNotice: APP_META.WINDOWS_SUPPORT_NOTICE
    };
  }
}
