import { asc } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { MenovaDb } from '../client';
import { auditLogs, settings, type SettingRow } from '../schema';
import type { AppSetting, SettingCategory } from '@/types/models';
import type { SettingUpdateItem } from '@/types/ipc';

function mapSettingRow(row: SettingRow): AppSetting {
  return {
    key: row.key,
    value: row.value,
    category: row.category as SettingCategory,
    description: row.description,
    updatedAt: row.updatedAt
  };
}

export class SettingsRepository {
  constructor(private readonly db: MenovaDb) {}

  getAll(): AppSetting[] {
    const rows = this.db.select().from(settings).orderBy(asc(settings.key)).all();
    return rows.map(mapSettingRow);
  }

  upsertBatch(items: SettingUpdateItem[], actorName = 'Local Operator'): AppSetting[] {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      for (const item of items) {
        tx.insert(settings)
          .values({
            key: item.key,
            value: item.value,
            category: item.category,
            description: item.description ?? '',
            updatedAt: now
          })
          .onConflictDoUpdate({
            target: settings.key,
            set: {
              value: item.value,
              category: item.category,
              ...(item.description !== undefined && item.description !== ''
                ? { description: item.description }
                : {}),
              updatedAt: now
            }
          })
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'SETTINGS_UPDATED',
          entityType: 'settings',
          entityId: 'batch',
          detailsJson: JSON.stringify({
            keys: items.map((i) => i.key)
          }),
          createdAt: now
        })
        .run();

      const rows = tx.select().from(settings).orderBy(asc(settings.key)).all();
      return rows.map(mapSettingRow);
    });
  }
}
