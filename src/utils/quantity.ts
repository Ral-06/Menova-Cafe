/**
 * Integer milli-unit quantity utilities (1 unit = 1,000 milli-units).
 * Supports up to 3 decimal places (e.g., 12.5 g, 0.250 kg, 1.5 L) using exact integer math.
 */

export const MILLI_SCALE = 1000;

export function parseQuantityToMilli(input: string): number {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,3})?$/.test(trimmed)) {
    throw new Error(`Invalid quantity format: "${input}" (expected up to 3 decimal places).`);
  }

  const [wholePart, fracPart = ''] = trimmed.split('.');
  const paddedFrac = fracPart.padEnd(3, '0');
  const milli = Number.parseInt(wholePart, 10) * MILLI_SCALE + Number.parseInt(paddedFrac, 10);

  if (!Number.isSafeInteger(milli)) {
    throw new Error(`Quantity exceeds safe integer range: "${input}".`);
  }

  return milli;
}

export function formatMilliQuantity(milli: number, unit = ''): string {
  if (!Number.isInteger(milli)) {
    throw new Error(`Expected integer milli-unit quantity, received: ${milli}`);
  }

  const negative = milli < 0;
  const abs = Math.abs(milli);
  const whole = Math.floor(abs / MILLI_SCALE);
  const rem = abs % MILLI_SCALE;

  const wholeText = whole.toLocaleString('en-IN');
  let numText = wholeText;
  if (rem > 0) {
    const frac = String(rem).padStart(3, '0').replace(/0+$/, '');
    numText = `${wholeText}.${frac}`;
  }

  const signed = negative ? `-${numText}` : numText;
  return unit ? `${signed} ${unit}` : signed;
}

export function calculateCostFromMilliPaise(qtyMilli: number, unitCostPaise: number): number {
  if (!Number.isInteger(qtyMilli) || !Number.isInteger(unitCostPaise)) {
    throw new Error('Expected integer quantities and paise costs.');
  }
  return Math.round((qtyMilli * unitCostPaise) / MILLI_SCALE);
}
