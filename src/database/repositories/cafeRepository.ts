import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import { auditLogs, cafes, type CafeRow } from '../schema';
import type { CafeProfile } from '@/types/models';
import type { SaveCafeProfileInput } from '@/types/ipc';

function mapCafeRow(row: CafeRow): CafeProfile {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline,
    address: row.address,
    city: row.city,
    state: row.state,
    postalCode: row.postalCode,
    phone: row.phone,
    email: row.email,
    gstin: row.gstin,
    logoDataUrl: row.logoDataUrl ?? null,
    currencyCode: row.currencyCode,
    currencySymbol: row.currencySymbol,
    timezone: row.timezone,
    receiptHeader: row.receiptHeader,
    receiptFooter: row.receiptFooter,
    isInitialized: row.isInitialized === 1,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export class CafeRepository {
  constructor(private readonly db: MenovaDb) {}

  getActiveCafe(): CafeProfile {
    const row = this.db.select().from(cafes).limit(1).get();
    if (!row) {
      throw new Error('Café record not initialized in database.');
    }
    return mapCafeRow(row);
  }

  saveProfile(input: SaveCafeProfileInput, actorName = 'System Setup'): CafeProfile {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      const existing = tx.select().from(cafes).limit(1).get();
      if (!existing) {
        throw new Error('Café record not found in database.');
      }

      tx.update(cafes)
        .set({
          name: input.name,
          tagline: input.tagline ?? '',
          address: input.address,
          city: input.city ?? '',
          state: input.state ?? '',
          postalCode: input.postalCode ?? '',
          phone: input.phone,
          email: input.email ?? '',
          gstin: (input.gstin ?? '').toUpperCase(),
          logoDataUrl: input.logoDataUrl ?? null,
          currencyCode: input.currencyCode ?? 'INR',
          currencySymbol: input.currencySymbol ?? '₹',
          timezone: input.timezone ?? 'Asia/Kolkata',
          receiptHeader: input.receiptHeader ?? '',
          receiptFooter: input.receiptFooter ?? 'Thank you for visiting!',
          isInitialized: 1,
          updatedAt: now
        })
        .where(eq(cafes.id, existing.id))
        .run();

      const updated = tx.select().from(cafes).where(eq(cafes.id, existing.id)).get();
      if (!updated) {
        throw new Error('Failed to load updated café profile.');
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: existing.isInitialized === 0 ? 'CAFE_INITIALIZED' : 'CAFE_PROFILE_UPDATED',
          entityType: 'cafe',
          entityId: updated.id,
          detailsJson: JSON.stringify({
            name: updated.name,
            city: updated.city,
            phone: updated.phone,
            currencyCode: updated.currencyCode,
            timezone: updated.timezone
          }),
          createdAt: now
        })
        .run();

      return mapCafeRow(updated);
    });
  }
}
