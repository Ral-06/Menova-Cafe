import { eq } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import { settings } from '../schema';
import type { DiscountType } from '@/types/models';
import { DomainValidationError } from '@/services/cafeService';

export type DbTx = Parameters<Parameters<MenovaDb['transaction']>[0]>[0];

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export function getIstDateStamp(date = new Date()): string {
  const parts = IST_DATE_FORMATTER.formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getIstCompactDate(date = new Date()): string {
  return getIstDateStamp(date).replaceAll('-', '');
}

/**
 * Splits large ID lists into safe SQLite IN (...) batches below SQLITE_MAX_VARIABLE_NUMBER.
 */
export function selectInChunks<T>(
  ids: string[],
  queryChunk: (chunk: string[]) => T[],
  chunkSize = 400
): T[] {
  if (ids.length === 0) return [];
  if (ids.length <= chunkSize) return queryChunk(ids);
  const results: T[] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    results.push(...queryChunk(ids.slice(i, i + chunkSize)));
  }
  return results;
}

/**
 * Returns conservative UTC ISO boundaries covering an IST YYYY-MM-DD range
 * with a +/- 1 day padding so indexed SQL queries never miss boundary timestamps.
 */
export function utcBoundsForIstDateRange(
  fromDate: string,
  toDate: string
): { utcStartIso: string; utcEndIso: string } {
  const fromMs = new Date(`${fromDate}T00:00:00.000Z`).getTime() - 24 * 60 * 60 * 1000;
  const toMs = new Date(`${toDate}T23:59:59.999Z`).getTime() + 24 * 60 * 60 * 1000;
  return {
    utcStartIso: new Date(fromMs).toISOString(),
    utcEndIso: new Date(toMs).toISOString()
  };
}

export function calculateOrderTotalsInTx(
  tx: DbTx,
  subtotalPaise: number,
  discountType: DiscountType,
  discountValue: number
): { discountPaise: number; taxRateBps: number; taxPaise: number; totalPaise: number } {
  let discountPaise = 0;
  if (discountType === 'flat') {
    if (discountValue > subtotalPaise) {
      throw new DomainValidationError('Flat discount cannot exceed order subtotal.');
    }
    discountPaise = discountValue;
  } else if (discountType === 'percent') {
    if (discountValue > 10000) {
      throw new DomainValidationError('Percentage discount cannot exceed 100%.');
    }
    discountPaise = Math.round((subtotalPaise * discountValue) / 10000);
  }

  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);

  const taxEnabledRow = tx
    .select()
    .from(settings)
    .where(eq(settings.key, 'tax.enabled'))
    .get();
  const taxRateRow = tx
    .select()
    .from(settings)
    .where(eq(settings.key, 'tax.default_rate_bps'))
    .get();

  const taxEnabled = taxEnabledRow?.value === 'true';
  const parsedBps = Number.parseInt(taxRateRow?.value ?? '0', 10);
  const taxRateBps = taxEnabled && Number.isInteger(parsedBps) && parsedBps > 0 ? parsedBps : 0;
  const taxPaise = taxRateBps > 0 ? Math.round((taxablePaise * taxRateBps) / 10000) : 0;
  const totalPaise = taxablePaise + taxPaise;

  return { discountPaise, taxRateBps, taxPaise, totalPaise };
}
