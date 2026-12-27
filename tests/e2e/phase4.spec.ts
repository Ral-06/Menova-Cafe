import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from 'playwright/test';

test.describe('Menova Local Phase 4 E2E Inventory, Recipes & Purchases', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-p4-e2e-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('executes Ingredient (1000g) -> Product -> Recipe (20g) -> Paid Order -> Stock 980g -> Supplier Purchase & Persistence', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');

    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });

    const page = await app1.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // 1. Create Menu Category & Coffee Product
    await page.getByRole('button', { name: /^Menu/i }).click();
    await page.getByRole('button', { name: /New Category/i }).click();
    await page.getByLabel(/Category Name/i).fill('Coffee');
    await page.getByRole('button', { name: /Save Category/i }).click();

    await page.getByRole('button', { name: /New Product/i }).click();
    await page.getByLabel(/Product Name/i).fill('Black Coffee');
    await page.getByLabel(/Base Selling Price/i).fill('80.00');
    await page.getByRole('button', { name: /Save Product/i }).click();

    // 2. Create Coffee Beans ingredient with 1000g opening stock & Recipe (20g)
    await page.getByRole('button', { name: /^Inventory/i }).click();
    await page.getByRole('button', { name: /New Ingredient/i }).click();
    await page.getByLabel(/Ingredient Name/i).fill('Coffee Beans');
    await page.getByLabel(/Opening Stock/i).fill('1000');
    await page.getByLabel(/Min Stock Alert/i).fill('100');
    await page.getByRole('button', { name: /Save Ingredient/i }).click();
    await expect(page.getByText('1,000 g').first()).toBeVisible();

    await page.getByRole('tab', { name: /^Recipes/i }).click();
    await page.getByRole('button', { name: /New Recipe/i }).click();
    await page.getByPlaceholder(/Qty/i).fill('20');
    await page.getByRole('button', { name: /Save Recipe/i }).click();
    await expect(page.getByText(/Version 1/i)).toBeVisible();

    // 3. Complete a Black Coffee order in POS
    await page.getByRole('button', { name: /^POS/i }).click();
    await page.getByRole('button', { name: /\+ Add to Cart/i }).click();
    await page.getByRole('button', { name: /Checkout & Pay/i }).click();
    await page.getByRole('button', { name: /Confirm Payment & Bill/i }).click();
    await page.getByRole('dialog', { name: 'Bill Receipt' }).getByRole('button', { name: 'Done' }).click();

    // 4. Verify Coffee Beans stock deducted to 980 g
    await page.getByRole('button', { name: /^Inventory/i }).click();
    await expect(page.getByText('980 g').first()).toBeVisible();

    // 5. Create Supplier and Confirmed Purchase (+500 g -> 1,480 g)
    await page.getByRole('button', { name: /^Suppliers/i }).click();
    await page.getByRole('button', { name: /New Supplier/i }).click();
    await page.getByLabel(/Supplier Name/i).fill('Coorg Roasters');
    await page.getByLabel(/Phone Number/i).fill('+91 94480 11223');
    await page.getByRole('button', { name: /Save Supplier/i }).click();

    await page.getByRole('button', { name: /^Purchases/i }).click();
    await page.getByRole('button', { name: /New Purchase/i }).click();
    await page.getByPlaceholder(/Qty/i).fill('500');
    await page.getByPlaceholder(/₹ \/ unit/i).fill('1.50');
    await page.getByRole('button', { name: /Confirm & Receive Stock/i }).click();
    await expect(page.getByText(/updated ingredient stock/i)).toBeVisible();

    await app1.close();

    // 6. Restart Electron and verify 1,480 g persists
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });
    const page2 = await app2.firstWindow();
    await page2.waitForLoadState('domcontentloaded');

    await page2.getByRole('button', { name: /^Inventory/i }).click();
    await expect(page2.getByText('1,480 g').first()).toBeVisible();

    await app2.close();
  });
});
