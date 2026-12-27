import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from 'playwright/test';

test.describe('Menova Local Phase 3 E2E Kitchen Order Tickets', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-p3-e2e-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('auto-creates KOT from POS, progresses kitchen prep statuses, reprints, and persists history across restart', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');

    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });

    const page = await app1.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // Setup Menu + Table
    await page.getByRole('button', { name: /^Menu/i }).click();
    await page.getByRole('button', { name: /New Category/i }).click();
    await page.getByLabel(/Category Name/i).fill('Beverages');
    await page.getByRole('button', { name: /Save Category/i }).click();

    await page.getByRole('button', { name: /New Product/i }).click();
    await page.getByLabel(/Product Name/i).fill('Cappuccino');
    await page.getByLabel(/Base Selling Price/i).fill('120.00');
    await page.getByRole('button', { name: /Save Product/i }).click();

    await page.getByRole('button', { name: /^Tables/i }).click();
    await page.getByRole('button', { name: /New Hall/i }).click();
    await page.getByLabel(/Hall Name/i).fill('Lounge');
    await page.getByRole('button', { name: /Save Hall/i }).click();

    await page.getByRole('button', { name: /New Table/i }).click();
    await page.getByLabel(/Table Number/i).fill('5');
    await page.getByRole('button', { name: /Save Table/i }).click();

    // Place Dine-In Open Order on Table 5
    await page.getByRole('button', { name: /Start Order/i }).click();
    await page.getByRole('button', { name: /\+ Add to Cart/i }).click();
    await page.getByRole('button', { name: /Save Open Order/i }).click();
    await expect(page.getByText(/synced Kitchen Ticket/i)).toBeVisible();

    // Saving open order a second time without changes must NOT duplicate KOT
    await page.getByRole('button', { name: /Save Open Order/i }).click();

    // Navigate to Kitchen Queue
    await page.getByRole('button', { name: /^Kitchen/i }).click();
    await expect(page.getByText(/1× Cappuccino/i)).toBeVisible();
    await expect(page.getByText(/ORD-\d{8}-\d{4} · Lounge · T5/i)).toBeVisible();

    // Verify only 1 KOT exists (duplicate prevented)
    await expect(page.getByText(/^KOT-\d{8}-0001$/)).toBeVisible();
    await expect(page.getByText(/^KOT-\d{8}-0002$/)).toHaveCount(0);

    // Reprint KOT
    await page.getByRole('button', { name: /^Reprint$/i }).click();
    const reprintDialog = page.getByRole('dialog', { name: 'KOT Reprint Slip' });
    await expect(reprintDialog).toBeVisible();
    await expect(reprintDialog.getByText('*** REPRINT #1 ***')).toBeVisible();
    await reprintDialog.getByRole('button', { name: 'Close' }).click();

    // Progress Pending -> Preparing -> Ready -> Served
    await page.getByRole('button', { name: /Start Preparing/i }).click();
    await expect(page.getByRole('button', { name: /Mark Ready/i })).toBeVisible();
    await page.getByRole('button', { name: /Mark Ready/i }).click();
    await expect(page.getByRole('button', { name: /Mark Served/i })).toBeVisible();
    await page.getByRole('button', { name: /Mark Served/i }).click();

    // Ticket moves out of Active Queue into Kitchen History
    await expect(page.getByText(/No active tickets in the kitchen queue/i)).toBeVisible();

    // Verify Order status synced to 'served' (and NOT 'completed') in Orders view
    await page.getByRole('button', { name: /^Orders/i }).click();
    await expect(page.getByRole('table').getByText('served')).toBeVisible();

    await app1.close();

    // Restart Electron and verify Kitchen History & Reprint count persist
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });

    const page2 = await app2.firstWindow();
    await page2.waitForLoadState('domcontentloaded');

    await page2.getByRole('button', { name: /^Kitchen/i }).click();
    await page2.getByRole('tab', { name: /Kitchen History/i }).click();
    await expect(page2.getByText(/^KOT-\d{8}-0001$/)).toBeVisible();
    await expect(page2.getByText(/Reprint #1/i)).toBeVisible();

    await app2.close();
  });
});
