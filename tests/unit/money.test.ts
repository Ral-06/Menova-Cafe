import { describe, expect, it } from 'vitest';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';

describe('Integer Paise Money Utilities', () => {
  it('parses integer and decimal INR strings into exact paise without floats', () => {
    expect(parseRupeesToPaise('0')).toBe(0);
    expect(parseRupeesToPaise('100')).toBe(10000);
    expect(parseRupeesToPaise('19.99')).toBe(1999);
    expect(parseRupeesToPaise('0.1')).toBe(10);
    expect(parseRupeesToPaise('-45.50')).toBe(-4550);
  });

  it('rejects malformed money strings', () => {
    expect(() => parseRupeesToPaise('12.345')).toThrow();
    expect(() => parseRupeesToPaise('abc')).toThrow();
    expect(() => parseRupeesToPaise('')).toThrow();
  });

  it('formats integer paise into Indian-grouped INR strings', () => {
    expect(formatPaiseAsInr(0)).toBe('₹0.00');
    expect(formatPaiseAsInr(18000)).toBe('₹180.00');
    expect(formatPaiseAsInr(1234567)).toBe('₹12,345.67');
    expect(formatPaiseAsInr(-505)).toBe('-₹5.05');
  });
});
