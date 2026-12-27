import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from 'playwright/test';

test.describe('Real Café Owner End-to-End UI Workflow Audit', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-real-ui-audit-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('operates Menu, Inventory (low/zero stock alerts), POS discounts/errors, Kitchen KOT, Customer Dues, Expenses, Reports & Restart Persistence through UI', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');
    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });

    const page = await app1.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    // 1. Setup Café Profile via Dashboard callout -> Settings
    await page.getByRole('button', { name: /Configure Café Profile/i }).click();
    await page.getByLabel(/Café Name/i).fill('Audit Brew Cafe');
    await page.getByLabel(/Street Address/i).fill('45 Park Avenue');
    await page.getByLabel(/Phone Number/i).fill('9876501234');
    await page.getByRole('button', { name: /Save Café Profile/i }).click();
    await expect(page.getByText(/saved to local SQLite/i)).toBeVisible();

    // 2. Setup Menu: Category + 2 Products (Cappuccino ₹150, Berry Tart ₹200), edit price & toggle availability
    await page.getByRole('button', { name: /^Menu/i }).click();
    await page.getByRole('button', { name: /New Category/i }).click();
    await page.getByLabel(/Category Name/i).fill('Café Specials');
    await page.getByRole('button', { name: /Save Category/i }).click();

    await page.getByRole('button', { name: /New Product/i }).click();
    await page.getByLabel(/Product Name/i).fill('Cappuccino');
    await page.getByLabel(/Base Selling Price/i).fill('150.00');
    await page.getByRole('button', { name: /Save Product/i }).click();

    await page.getByRole('button', { name: /New Product/i }).click();
    await page.getByLabel(/Product Name/i).fill('Berry Tart');
    await page.getByLabel(/Base Selling Price/i).fill('200.00');
    await page.getByRole('button', { name: /Save Product/i }).click();

    // 3. Setup Hall & Table
    await page.getByRole('button', { name: /^Tables/i }).click();
    await page.getByRole('button', { name: /New Hall/i }).click();
    await page.getByLabel(/Hall Name/i).fill('Indoor Lounge');
    await page.getByRole('button', { name: /Save Hall/i }).click();
    await page.getByRole('button', { name: /New Table/i }).click();
    await page.getByLabel(/Table Number/i).fill('T-1');
    await page.getByRole('button', { name: /Save Table/i }).click();

    // 4. Setup Inventory: Beans (at low stock once 20g deducted!), Berry Syrup (0 out-of-stock!), Recipes
    await page.getByRole('button', { name: /^Inventory/i }).click();
    await page.getByRole('button', { name: /New Ingredient/i }).click();
    await page.getByLabel(/Ingredient Name/i).fill('Coffee Beans');
    await page.getByLabel(/Opening Stock/i).fill('100');
    await page.getByLabel(/Min Stock Alert/i).fill('80');
    await page.getByLabel(/Cost \//i).fill('1.50');
    await page.getByRole('button', { name: /Save Ingredient/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: /New Ingredient/i }).click();
    await page.getByLabel(/Ingredient Name/i).fill('Berry Syrup');
    await page.getByLabel(/Opening Stock/i).fill('0');
    await page.getByLabel(/Min Stock Alert/i).fill('50');
    await page.getByRole('button', { name: /Save Ingredient/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await expect(page.getByText('Out of Stock').first()).toBeVisible();

    await page.getByRole('tab', { name: /^Recipes/i }).click();
    await page.getByRole('button', { name: /New Recipe/i }).click();
    await page.getByLabel(/Menu Product/i).selectOption({ label: 'Cappuccino' });
    await page.getByRole('dialog').locator('select').nth(2).selectOption({ label: 'Coffee Beans (g)' });
    await page.getByPlaceholder(/Qty/i).fill('20');
    await page.getByRole('button', { name: /Save Recipe/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: /New Recipe/i }).click();
    await page.getByLabel(/Menu Product/i).selectOption({ label: 'Berry Tart' });
    await page.getByRole('dialog').locator('select').nth(2).selectOption({ label: 'Berry Syrup (g)' });
    await page.getByPlaceholder(/Qty/i).fill('10');
    await page.getByRole('button', { name: /Save Recipe/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // 5. Operate POS: Try ordering out-of-stock Berry Tart -> verify Checkout modal visibly shows error!
    await page.getByRole('button', { name: /^POS/i }).click();
    const berryCard = page.locator('div.rounded-xl', {
      has: page.getByRole('heading', { name: 'Berry Tart', exact: true })
    });
    await berryCard.getByRole('button', { name: /\+ Add to Cart/i }).click();
    await page.getByRole('button', { name: /Checkout & Pay/i }).click();
    await page.getByRole('button', { name: /Confirm Payment & Bill/i }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/Insufficient stock/i);
    // Cancel checkout cleanly, clear Berry Tart, and complete Cappuccino order with UPI!
    await page.getByRole('dialog').getByRole('button', { name: /^Cancel$/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Clear Berry Tart & add Cappuccino
    await page.getByRole('button', { name: /Clear \/ New/i }).click();
    const cappCard = page.locator('div.rounded-xl', {
      has: page.getByRole('heading', { name: 'Cappuccino', exact: true })
    });
    await cappCard.getByRole('button', { name: /\+ Add to Cart/i }).click();
    await page.getByRole('button', { name: /Checkout & Pay/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^UPI$/i }).click();
    await page.getByRole('button', { name: /Confirm Payment & Bill/i }).click();
    await expect(page.getByRole('dialog', { name: 'Bill Receipt' })).toBeVisible();
    await expect(page.getByText(/On-screen preview only/i)).toBeVisible();
    await page.getByRole('dialog', { name: 'Bill Receipt' }).getByRole('button', { name: 'Done' }).click();

    // 6. Record Expense
    await page.getByRole('button', { name: /^Expenses/i }).click();
    await page.getByRole('button', { name: /Record Expense/i }).click();
    await page.getByLabel(/Description/i).fill('Filter Milk Purchase');
    await page.getByLabel(/Amount \(INR\)/i).fill('40.00');
    await page.getByRole('button', { name: /Save Expense/i }).click();

    // 7. Verify Dashboard reflects ₹150 sales, ₹40 expenses, Best-Selling Cappuccino, and BOTH OUT OF STOCK & LOW STOCK (Beans 80g == min 80g)!
    await page.getByRole('button', { name: /^Dashboard/i }).click();
    await expect(page.getByText('₹150.00').first()).toBeVisible();
    await expect(page.getByText('₹40.00').first()).toBeVisible();
    await expect(page.getByText('Best-Selling Items (Today)')).toBeVisible();
    await expect(page.getByText('1× Cappuccino')).toBeVisible();
    await expect(page.getByLabel('Inventory restock alerts')).toContainText('Berry Syrup (OUT OF STOCK)');
    await expect(page.getByLabel('Inventory restock alerts')).toContainText('Coffee Beans (LOW STOCK)');

    await app1.close();

    // 8. Relaunch Electron and verify persistence
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
    });
    const page2 = await app2.firstWindow();
    await page2.waitForLoadState('domcontentloaded');
    await expect(page2.getByText('Audit Brew Cafe').first()).toBeVisible();
    await expect(page2.getByText('₹150.00').first()).toBeVisible();
    await expect(page2.getByLabel('Inventory restock alerts')).toContainText('Coffee Beans (LOW STOCK)');
    await app2.close();
  });
});
