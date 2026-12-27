import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from 'playwright/test';

test.describe('Menova Local Phase 2 E2E Order-to-Payment & Dues Workflow', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-p2-e2e-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('executes Menu -> Tables -> Dine-In Order -> Partial Cash Payment -> Due UPI Settlement and persists across restart', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');

    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });

    const page = await app1.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // 1. Create Menu Category & Product
    await page.getByRole('button', { name: /^Menu/i }).click();
    await page.getByRole('button', { name: /New Category/i }).click();
    await page.getByLabel(/Category Name/i).fill('Hot Beverages');
    await page.getByRole('button', { name: /Save Category/i }).click();
    await expect(page.getByText('Category "Hot Beverages" saved.')).toBeVisible();

    await page.getByRole('button', { name: /New Product/i }).click();
    await page.getByLabel(/Product Name/i).fill('Filter Coffee');
    await page.getByLabel(/Base Selling Price/i).fill('60.00');
    await page.getByRole('button', { name: /Save Product/i }).click();
    await expect(page.getByText('Product "Filter Coffee" saved.')).toBeVisible();

    // 2. Create Hall & Table
    await page.getByRole('button', { name: /^Tables/i }).click();
    await page.getByRole('button', { name: /New Hall/i }).click();
    await page.getByLabel(/Hall Name/i).fill('Main Floor');
    await page.getByRole('button', { name: /Save Hall/i }).click();
    await expect(page.getByText('Hall "Main Floor" saved.')).toBeVisible();

    await page.getByRole('button', { name: /New Table/i }).click();
    await page.getByLabel(/Table Number/i).fill('1');
    await page.getByRole('button', { name: /Save Table/i }).click();
    await expect(page.getByText('Table 1 saved.')).toBeVisible();

    // 3. Create Customer
    await page.getByRole('button', { name: /^Customers/i }).click();
    await page.getByRole('button', { name: /New Customer/i }).click();
    await page.getByLabel(/Customer Name/i).fill('Rohan Sharma');
    await page.getByLabel(/Phone Number/i).fill('+91 98765 12345');
    await page.getByRole('button', { name: /Save Customer/i }).click();
    await expect(page.getByText('Customer "Rohan Sharma" saved.')).toBeVisible();

    // 4. Start Dine-In Order on Table 1
    await page.getByRole('button', { name: /^Tables/i }).click();
    await page.getByRole('button', { name: /Start Order/i }).click();

    // Add 2x Filter Coffee (₹120.00)
    await page.getByRole('button', { name: /\+ Add to Cart/i }).click();
    await page.getByRole('button', { name: /Increase Filter Coffee/i }).click();
    await expect(page.getByText('₹120.00').first()).toBeVisible();

    // Select Rohan Sharma and checkout with partial ₹50.00 Cash
    await page.getByLabel(/Customer \(Required for Partial/i).selectOption({ label: 'Rohan Sharma (+91 98765 12345)' });
    await page.getByRole('button', { name: /Checkout & Pay/i }).click();
    await page.getByLabel(/Amount Paying Now/i).fill('50.00');
    await page.getByRole('button', { name: /Confirm Payment & Bill/i }).click();

    const billDialog = page.getByRole('dialog', { name: 'Bill Receipt' });
    await expect(billDialog).toBeVisible();
    await expect(billDialog.getByText('₹70.00')).toBeVisible();
    await billDialog.getByRole('button', { name: 'Done' }).click();

    // 5. Verify Customer Due & Settle Remaining ₹70.00 via UPI
    await page.getByRole('button', { name: /^Customers/i }).click();
    await expect(page.getByRole('main').getByText('₹70.00').first()).toBeVisible();
    await page.getByRole('button', { name: /Ledger/i }).click();
    await page.getByRole('button', { name: /Settle Due/i }).click();
    await page.getByRole('button', { name: 'upi', exact: true }).click();
    await page.getByRole('button', { name: /Record Settlement/i }).click();
    await expect(page.getByText('Cleared')).toBeVisible();

    await app1.close();

    // 6. Restart Electron and verify SQLite persistence on Dashboard
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });

    const page2 = await app2.firstWindow();
    await page2.waitForLoadState('domcontentloaded');

    await expect(page2.getByText('₹120.00').first()).toBeVisible();
    await expect(page2.getByText(/Cash: ₹50\.00 · UPI: ₹70\.00/)).toBeVisible();

    await app2.close();
  });
});
