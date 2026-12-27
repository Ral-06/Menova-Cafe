import type { Order } from '@/types/models';

/**
 * Integer paise money utilities.
 * All monetary amounts in Menova Local are stored and computed in integer paise (1 INR = 100 paise)
 * to avoid IEEE-754 floating-point rounding drift.
 */

export function parseRupeesToPaise(input: string): number {
  const trimmed = input.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) {
    throw new Error(`Invalid INR amount format: "${input}"`);
  }

  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const paise = Number.parseInt(wholePart, 10) * 100 + Number.parseInt(paddedFrac, 10);

  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Amount exceeds safe integer range: "${input}"`);
  }

  return negative ? -paise : paise;
}

export function formatPaiseAsInr(paise: number, symbol = '₹'): string {
  if (!Number.isInteger(paise)) {
    throw new Error(`Expected integer paise value, received: ${paise}`);
  }

  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedRupees = rupees.toLocaleString('en-IN');
  const prefix = negative ? `-${symbol}` : symbol;

  return `${prefix}${formattedRupees}.${String(rem).padStart(2, '0')}`;
}

export function summarizeOrderPaymentMethod(order: Order): string {
  const activePayments = order.payments.filter((p) => p.paymentKind !== 'refund');
  const refunds = order.payments.filter((p) => p.paymentKind === 'refund');

  if (activePayments.length === 0) {
    if (order.duePaise > 0) return 'Credit / Due';
    if (refunds.length > 0) return 'Refunded';
    return order.paymentStatus.toUpperCase();
  }

  let cashPaise = 0;
  let upiPaise = 0;
  const refs: string[] = [];

  for (const p of activePayments) {
    if (p.referenceNumber) {
      refs.push(p.referenceNumber);
    }
    if (p.allocations.length > 0) {
      for (const a of p.allocations) {
        if (a.tenderMethod === 'cash') cashPaise += a.amountPaise;
        if (a.tenderMethod === 'upi') upiPaise += a.amountPaise;
      }
    } else if (p.method === 'cash') {
      cashPaise += p.amountPaise;
    } else if (p.method === 'upi') {
      upiPaise += p.amountPaise;
    }
  }

  const parts: string[] = [];
  if (cashPaise > 0 && upiPaise > 0) {
    parts.push(
      `Split (Cash ${formatPaiseAsInr(cashPaise, 'INR ')} + UPI ${formatPaiseAsInr(upiPaise, 'INR ')})`
    );
  } else if (cashPaise > 0) {
    parts.push('Cash');
  } else if (upiPaise > 0) {
    parts.push('UPI');
  } else {
    parts.push('Credit / Due');
  }

  if (order.duePaise > 0) {
    parts.push(`Due ${formatPaiseAsInr(order.duePaise, 'INR ')}`);
  }
  if (refs.length > 0) {
    parts.push(`Ref: ${refs.join(', ')}`);
  }
  if (refunds.length > 0) {
    parts.push('Refund Recorded');
  }
  return parts.join(' · ');
}
