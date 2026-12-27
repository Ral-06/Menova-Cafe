import { describe, expect, it } from 'vitest';
import { saveCafeProfileSchema, updateSettingsBatchSchema } from '@/utils/validation';

describe('Validation Schemas', () => {
  it('accepts a valid Indian café profile', () => {
    const res = saveCafeProfileSchema.safeParse({
      name: 'Malabar Roast Café',
      address: '42 MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      phone: '+91 98765 43210',
      email: 'hello@malabarroast.in',
      gstin: '29ABCDE1234F1Z5'
    });
    expect(res.success).toBe(true);
  });

  it('rejects invalid phone, GSTIN, or oversized logo payloads', () => {
    const badPhone = saveCafeProfileSchema.safeParse({
      name: 'Test Café',
      address: 'Street 1',
      phone: 'not-a-phone!!'
    });
    expect(badPhone.success).toBe(false);

    const badGstin = saveCafeProfileSchema.safeParse({
      name: 'Test Café',
      address: 'Street 1',
      phone: '9876543210',
      gstin: 'INVALID123'
    });
    expect(badGstin.success).toBe(false);

    const badLogo = saveCafeProfileSchema.safeParse({
      name: 'Test Café',
      address: 'Street 1',
      phone: '9876543210',
      logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4='
    });
    expect(badLogo.success).toBe(false);
  });

  it('validates settings batch keys and categories', () => {
    const ok = updateSettingsBatchSchema.safeParse({
      items: [{ key: 'business.date_format', value: 'YYYY-MM-DD', category: 'business' }]
    });
    expect(ok.success).toBe(true);

    const badKey = updateSettingsBatchSchema.safeParse({
      items: [{ key: 'BAD KEY!', value: 'x', category: 'business' }]
    });
    expect(badKey.success).toBe(false);
  });
});
