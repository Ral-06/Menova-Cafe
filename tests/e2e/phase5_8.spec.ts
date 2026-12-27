import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from 'playwright/test';
import {
  canonicalLicensePayloadString,
  type SignedLicensePayload
} from '../../src/services/licenseService';

test.describe('Menova Local Phases 5–8 E2E Expenses, Reports, Auth, Backup & Licensing', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-p58-e2e-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('executes Expenses -> Reports -> Backup -> Ed25519 License -> Owner/Cashier Auth -> Restart Persistence', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

    const env = {
      ...process.env,
      MENOVA_USER_DATA_DIR: userDataDir,
      MENOVA_TEST_PUBLIC_KEY_PEM: publicPem
    };

    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env
    });

    const page = await app1.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // 1. Record an Expense
    await page.getByRole('button', { name: /^Expenses/i }).click();
    await page.getByRole('button', { name: /Record Expense/i }).click();
    await page.getByLabel(/Description/i).fill('Electricity Bill');
    await page.getByLabel(/Amount \(INR\)/i).fill('350.00');
    await page.getByRole('button', { name: /Save Expense/i }).click();
    await expect(page.getByText('Electricity Bill').first()).toBeVisible();
    await expect(page.getByText('₹350.00').first()).toBeVisible();

    // 2. Verify Reports & Analytics shows the active expense
    await page.getByRole('button', { name: /^Reports/i }).click();
    await expect(page.getByText('Business Analytics & Reports')).toBeVisible();
    await page.getByRole('button', { name: /Expenses & Profitability/i }).click();
    await expect(page.getByText('− ₹350.00')).toBeVisible();

    // 3. Create Manual SQLite Backup & verify Integrity
    await page.getByRole('button', { name: /^Settings/i }).click();
    await page.getByRole('tab', { name: /Backup & Restore/i }).click();
    await page.getByRole('button', { name: /Create Manual Backup/i }).click();
    await expect(page.getByText(/Verified backup created/i)).toBeVisible();
    await expect(page.getByText(/Verified \(5 migrations\)/i).first()).toBeVisible();

    // 4. Activate Ed25519 Signed Offline License bound to this terminal's Machine / Terminal Reference
    await page.getByRole('tab', { name: /^Licensing/i }).click();
    const fingerprintRes = await page.evaluate(async () => {
      const m = (globalThis as unknown as { menova: import('../../src/types/ipc').MenovaBridge })
        .menova;
      return m.license.getStatus();
    });
    const machineFingerprint = fingerprintRes.ok ? fingerprintRes.data.machineFingerprint : '';
    expect(machineFingerprint.length).toBeGreaterThanOrEqual(8);

    const payload: SignedLicensePayload = {
      licenseId: 'LIC-E2E-1001',
      productId: 'menova-local',
      cafeIdentifier: 'H1 Pilot Cafe',
      machineFingerprint,
      issuedAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: null,
      isPerpetual: true
    };
    const canonical = canonicalLicensePayloadString(payload);
    const signature = sign(null, Buffer.from(canonical, 'utf-8'), privateKey).toString('base64');
    const token = Buffer.from(JSON.stringify({ payload, signature }), 'utf-8').toString('base64');

    await page.getByLabel(/Paste Signed Offline License Key/i).fill(token);
    await page.getByRole('button', { name: /Activate Offline License/i }).click();
    await expect(page.getByText('Perpetual Offline License')).toBeVisible();

    // 5. Setup Owner Account & Create Cashier Account
    await page.getByRole('tab', { name: /Users & Security/i }).click();
    await page.getByLabel(/Owner Username/i).fill('owner1');
    await page.getByLabel(/Owner Full Name/i).fill('Aarav Owner');
    await page.getByLabel(/^Password/i).fill('OwnerPass#2026');
    await page.getByLabel(/Confirm Password/i).fill('OwnerPass#2026');
    await page.getByRole('button', { name: /Create Owner & Enable Login/i }).click();
    await expect(page.getByText(/Signed in as Aarav Owner/i)).toBeVisible();

    await page.getByRole('button', { name: /Add Staff User/i }).click();
    await page.getByLabel(/Username \*/i).fill('cashier1');
    await page.getByLabel(/Full Name \*/i).fill('Rohan Cashier');
    await page.getByLabel(/Password \*/i).fill('CashierPass#2026');
    await page.getByRole('button', { name: /Save User/i }).click();
    await expect(page.getByRole('cell', { name: 'cashier1', exact: true })).toBeVisible();

    // 6. Logout and Sign In as Cashier to verify RBAC sidebar & restrictions
    await page.getByRole('button', { name: /Logout/i }).click();
    await expect(page.getByText('Menova Local Sign In')).toBeVisible();

    await page.getByLabel(/Username/i).fill('cashier1');
    await page.getByLabel(/Password/i).fill('CashierPass#2026');
    await page.getByRole('button', { name: /Sign In/i }).click();

    await expect(page.getByRole('button', { name: /^POS/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Settings/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Reports/i })).toHaveCount(0);

    // 6b. Verify Main-Process IPC RBAC blocks unauthorized calls even directly from renderer
    const cashierIpcProbe = await page.evaluate(async () => {
      const m = (globalThis as unknown as { menova: import('../../src/types/ipc').MenovaBridge })
        .menova;
      const invRes = await m.inventory.listIngredients(false);
      const expRes = await m.expenses.list();
      const backupRes = await m.backups.list();
      const printerRes = await m.printing.listPrinters();
      return { invRes, expRes, backupRes, printerRes };
    });
    expect(cashierIpcProbe.invRes.ok).toBe(false);
    if (!cashierIpcProbe.invRes.ok) {
      expect(cashierIpcProbe.invRes.error.code).toBe('UNAUTHORIZED');
    }
    expect(cashierIpcProbe.expRes.ok).toBe(false);
    expect(cashierIpcProbe.backupRes.ok).toBe(false);
    expect(cashierIpcProbe.printerRes.ok).toBe(true);

    await app1.close();

    // 7. Relaunch Application & Verify Auth Gate + Persistence across restart
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env
    });

    const page2 = await app2.firstWindow();
    await page2.waitForLoadState('domcontentloaded');

    await expect(page2.getByText('Menova Local Sign In')).toBeVisible();
    await page2.getByLabel(/Username/i).fill('owner1');
    await page2.getByLabel(/Password/i).fill('OwnerPass#2026');
    await page2.getByRole('button', { name: /Sign In/i }).click();

    await expect(page2.getByRole('button', { name: /^Settings/i })).toBeVisible();
    await page2.getByRole('button', { name: /^Expenses/i }).click();
    await expect(page2.getByText('Electricity Bill').first()).toBeVisible();

    await page2.getByRole('button', { name: /^Settings/i }).click();
    await page2.getByRole('tab', { name: /^Licensing/i }).click();
    await expect(page2.getByText('Perpetual Offline License')).toBeVisible();

    await app2.close();
  });
});
