import { desc } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import { auditLogs } from '../schema';
import type { AuditLogRecord } from '@/types/models';

export class AuditLogRepository {
  constructor(private readonly db: MenovaDb) {}

  getRecent(limit = 50): AuditLogRecord[] {
    return this.db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .all();
  }
}
