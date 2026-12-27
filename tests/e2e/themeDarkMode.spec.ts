import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test, type Page } from 'playwright/test';

const NAV_BUTTONS = [
  'Dashboard',
  'POS',
  'Orders',
  'Tables',
  'Kitchen',
  'Menu',
  'Inventory',
  'Purchases',
  'Suppliers',
  'Customers',
  'Expenses',
  'Reports',
  'Settings'
] as const;

async function saveShotIfRequested(page: Page, filename: string): Promise<void> {
  const dir = process.env.MENOVA_SCREENSHOT_DIR;
  if (!dir) return;
  await page.waitForTimeout(220);
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, filename), fullPage: false });
}

interface DomElementLike {
  tagName: string;
  className?: string;
  textContent?: string | null;
  closest(selector: string): DomElementLike | null;
  getBoundingClientRect(): { width: number; height: number };
}

interface DomGlobalLike {
  document: {
    documentElement: { classList: { contains(token: string): boolean } };
    body: DomElementLike;
    querySelector(selector: string): DomElementLike | null;
    querySelectorAll(selector: string): Iterable<DomElementLike>;
  };
  getComputedStyle(el: DomElementLike): {
    backgroundColor: string;
    color: string;
    fill: string;
    display: string;
    visibility: string;
    opacity: string;
  };
}

async function scanDarkModeSurfaces(page: Page, screenLabel: string): Promise<void> {
  const report = await page.evaluate((label) => {
    const parseRgb = (color: string): [number, number, number, number] | null => {
      const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
      if (!m) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };

    const g = globalThis as unknown as DomGlobalLike;
    const html = g.document.documentElement;
    const isDarkClass = html.classList.contains('dark');
    const bodyBg = g.getComputedStyle(g.document.body).backgroundColor;
    const bodyParsed = parseRgb(bodyBg);

    const aside = g.document.querySelector('aside');
    const asideBg = aside ? g.getComputedStyle(aside).backgroundColor : null;
    const asideParsed = asideBg ? parseRgb(asideBg) : null;

    const brightOffenders: Array<{ tag: string; classes: string; bg: string; text: string }> = [];
    const selector = 'div, section, article, table, thead, tbody, tr, th, td, input, select, textarea, header, form';
    const nodes = g.document.querySelectorAll(selector);

    for (const el of Array.from(nodes)) {
      if (el.closest('.menova-receipt-paper')) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) {
        continue;
      }
      const style = g.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        continue;
      }
      const rgb = parseRgb(style.backgroundColor);
      if (!rgb || rgb[3] < 0.85) {
        continue;
      }
      // Flag bright white/near-white containers left behind in Dark Mode
      if (rgb[0] >= 245 && rgb[1] >= 245 && rgb[2] >= 245) {
        brightOffenders.push({
          tag: el.tagName.toLowerCase(),
          classes: (el.className || '').toString().slice(0, 120),
          bg: style.backgroundColor,
          text: (el.textContent || '').trim().slice(0, 40)
        });
      }
    }

    return {
      label,
      isDarkClass,
      bodyBg,
      bodyIsDark: bodyParsed ? bodyParsed[0] < 40 && bodyParsed[1] < 45 && bodyParsed[2] < 60 : false,
      asideBg,
      asideIsDark: asideParsed ? asideParsed[0] < 35 && asideParsed[1] < 40 && asideParsed[2] < 55 : true,
      brightOffenders: brightOffenders.slice(0, 8)
    };
  }, screenLabel);

  expect(report.isDarkClass, `[${screenLabel}] html.dark missing`).toBe(true);
  expect(report.bodyIsDark, `[${screenLabel}] body background too light: ${report.bodyBg}`).toBe(true);
  expect(report.asideIsDark, `[${screenLabel}] aside background too light: ${report.asideBg}`).toBe(true);
  expect(
    report.brightOffenders,
    `[${screenLabel}] found bright white elements in Dark Mode: ${JSON.stringify(report.brightOffenders)}`
  ).toEqual([]);
}

test.describe('Menova Local Dark Mode, System Theme & Print Fidelity E2E', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-theme-e2e-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('switches themes live across all screens/modals/charts/login, protects thermal print, and persists across restart', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');
    const env = {
      ...process.env,
      MENOVA_USER_DATA_DIR: userDataDir
    };

    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env
    });

    const page = await app1.firstWindow();
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.waitForLoadState('domcontentloaded');

    // Verify safe appearance preload bridge without Node leakage
    const bridgeCheck = await page.evaluate(() => {
      const g = globalThis as unknown as {
        menova?: { appearance?: { get?: unknown; set?: unknown; onChange?: unknown } };
        require?: unknown;
      };
      return {
        hasAppearanceGet: typeof g.menova?.appearance?.get === 'function',
        hasAppearanceSet: typeof g.menova?.appearance?.set === 'function',
        hasAppearanceOnChange: typeof g.menova?.appearance?.onChange === 'function',
        hasRequire: typeof g.require !== 'undefined'
      };
    });
    expect(bridgeCheck.hasAppearanceGet).toBe(true);
    expect(bridgeCheck.hasAppearanceSet).toBe(true);
    expect(bridgeCheck.hasAppearanceOnChange).toBe(true);
    expect(bridgeCheck.hasRequire).toBe(false);

    // 1. Seed realistic demo records so charts, tables, POS, KOT, and receipts render live content
    await page.getByRole('button', { name: /Configure Café Profile/i }).click();
    await page.getByLabel(/Café Name/i).fill('Aurora Roasters');
    await page.getByLabel(/Street Address/i).fill('18 MG Road');
    await page.getByLabel(/City/i).fill('Bengaluru');
    await page.getByLabel(/Phone Number/i).fill('9880011223');
    await page.getByRole('button', { name: /Save Café Profile/i }).click();
    await expect(page.getByText(/saved to local SQLite/i)).toBeVisible();

    // Category + Menu Item
    await page.getByRole('button', { name: /^Menu/i }).click();
    await page.getByRole('button', { name: /New Category/i }).click();
    await page.getByLabel(/Category Name/i).fill('Espresso Bar');
    await page.getByRole('button', { name: /Save Category/i }).click();
    await page.getByRole('button', { name: /New Product/i }).click();
    await page.getByLabel(/Product Name/i).fill('Flat White');
    await page.getByLabel(/Base Selling Price/i).fill('180.00');
    await page.getByRole('button', { name: /Save Product/i }).click();

    // Hall & Table
    await page.getByRole('button', { name: /^Tables/i }).click();
    await page.getByRole('button', { name: /New Hall/i }).click();
    await page.getByLabel(/Hall Name/i).fill('Main Lounge');
    await page.getByRole('button', { name: /Save Hall/i }).click();
    await page.getByRole('button', { name: /New Table/i }).click();
    await page.getByLabel(/Table Number/i).fill('T-1');
    await page.getByRole('button', { name: /Save Table/i }).click();

    // Ingredient + Expense
    await page.getByRole('button', { name: /^Inventory/i }).click();
    await page.getByRole('button', { name: /New Ingredient/i }).click();
    await page.getByLabel(/Ingredient Name/i).fill('Arabica Roast');
    await page.getByLabel(/Opening Stock/i).fill('500');
    await page.getByLabel(/Min Stock Alert/i).fill('100');
    await page.getByRole('button', { name: /Save Ingredient/i }).click();

    await page.getByRole('button', { name: /^Expenses/i }).click();
    await page.getByRole('button', { name: /Record Expense/i }).click();
    await page.getByLabel(/Description/i).fill('Morning Milk Delivery');
    await page.getByLabel(/Amount \(INR\)/i).fill('120.00');
    await page.getByRole('button', { name: /Save Expense/i }).click();

    // POS bill for Reports & Receipt Paper checks
    await page.getByRole('button', { name: /^POS/i }).click();
    await page
      .locator('div.rounded-xl', { has: page.getByRole('heading', { name: 'Flat White', exact: true }) })
      .getByRole('button', { name: /\+ Add to Cart/i })
      .click();
    await page.getByRole('button', { name: /Checkout & Pay/i }).click();
    await page.getByRole('button', { name: /Confirm Payment & Bill/i }).click();
    await expect(page.getByRole('dialog', { name: 'Bill Receipt' })).toBeVisible();
    await page.getByRole('dialog', { name: 'Bill Receipt' }).getByRole('button', { name: 'Done' }).click();

    // Ensure baseline explicitly set to Light Mode and capture Light reference screenshots
    await page.getByRole('button', { name: /^Settings/i }).click();
    await page.getByRole('tab', { name: /Appearance/i }).click();
    await page.getByTestId('theme-option-light').click();
    await expect(page.getByTestId('current-theme-label')).toHaveText('Light Mode');
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
    await saveShotIfRequested(page, '01-light-settings-appearance.png');

    await page.getByRole('button', { name: /^Dashboard/i }).click();
    await expect(page.getByText('Aurora Roasters').first()).toBeVisible();
    await saveShotIfRequested(page, '02-light-dashboard.png');

    await page.getByRole('button', { name: /^POS/i }).click();
    await saveShotIfRequested(page, '03-light-pos.png');

    await page.getByRole('button', { name: /^Reports/i }).click();
    await expect(page.locator('svg.recharts-surface').first()).toBeVisible();
    await saveShotIfRequested(page, '04-light-reports.png');

    // 2. Switch to Dark Mode live in Settings -> Appearance without restart
    await page.getByRole('button', { name: /^Settings/i }).click();
    await page.getByRole('tab', { name: /Appearance/i }).click();
    await page.getByTestId('theme-option-dark').click();
    await expect(page.getByTestId('current-theme-label')).toHaveText('Dark Mode');
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await saveShotIfRequested(page, '05-dark-settings-appearance.png');

    // Verify BrowserWindow native background color also switched to dark navy (#0d1321)
    const winBgDark = await app1.evaluate(({ BrowserWindow }) => {
      return BrowserWindow.getAllWindows()[0]?.getBackgroundColor() ?? '';
    });
    expect(winBgDark.toLowerCase()).toBe('#0d1321');

    // Verify appearance.json persisted outside SQLite DB
    const appearanceJsonPath = join(userDataDir, 'appearance.json');
    expect(existsSync(appearanceJsonPath)).toBe(true);
    expect(JSON.parse(readFileSync(appearanceJsonPath, 'utf8')).preference).toBe('dark');

    // 3. Scan every screen in Dark Mode for dark surfaces and zero accidental white containers
    for (const label of NAV_BUTTONS) {
      await page.getByRole('button', { name: new RegExp(`^${label}\\b`, 'i') }).click();
      await page.waitForTimeout(150);
      await scanDarkModeSurfaces(page, label);

      if (label === 'Dashboard') {
        await saveShotIfRequested(page, '06-dark-dashboard.png');
      } else if (label === 'Inventory') {
        await saveShotIfRequested(page, '07-dark-inventory.png');
        await page.getByRole('tab', { name: /^Recipes/i }).click();
        await page.waitForTimeout(100);
        await scanDarkModeSurfaces(page, 'Inventory-Recipes');
      } else if (label === 'Settings') {
        for (const tabName of ['Business & Tax', 'Backup & Restore', 'Licensing', 'Users & Security']) {
          await page.getByRole('tab', { name: new RegExp(tabName, 'i') }).click();
          await page.waitForTimeout(100);
          await scanDarkModeSurfaces(page, `Settings-${tabName}`);
        }
      }
    }

    // 4. Verify Recharts readability in Dark Mode AND @media print safety override
    await page.getByRole('button', { name: /^Reports/i }).click();
    await expect(page.locator('svg.recharts-surface').first()).toBeVisible();
    const chartStrokeAndText = await page.evaluate(() => {
      const g = globalThis as unknown as DomGlobalLike;
      const tick = g.document.querySelector('svg.recharts-surface .recharts-cartesian-axis-tick-value tspan, svg.recharts-surface text');
      return tick ? g.getComputedStyle(tick).fill : '';
    });
    expect(chartStrokeAndText).not.toBe('');
    await saveShotIfRequested(page, '08-dark-reports.png');

    await page.emulateMedia({ media: 'print' });
    const printColors = await page.evaluate(() => {
      const g = globalThis as unknown as DomGlobalLike;
      return {
        bg: g.getComputedStyle(g.document.body).backgroundColor,
        fg: g.getComputedStyle(g.document.body).color
      };
    });
    expect(printColors.bg).toBe('rgb(255, 255, 255)');
    await page.emulateMedia({ media: 'screen' });

    // 5. Verify Modals, Select Dropdowns, and White Thermal Receipt Preview Paper in Dark Mode
    await page.getByRole('button', { name: /^Menu/i }).click();
    await page.getByRole('button', { name: /New Product/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await scanDarkModeSurfaces(page, 'Menu-NewProductModal');
    await page.getByRole('dialog').getByRole('button', { name: /^Cancel$/i }).click();

    await page.getByRole('button', { name: /^POS/i }).click();
    await saveShotIfRequested(page, '09-dark-pos.png');
    await page
      .locator('div.rounded-xl', { has: page.getByRole('heading', { name: 'Flat White', exact: true }) })
      .getByRole('button', { name: /\+ Add to Cart/i })
      .click();
    await page.getByRole('button', { name: /Checkout & Pay/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await scanDarkModeSurfaces(page, 'POS-CheckoutModal');
    await saveShotIfRequested(page, '10-dark-checkout-modal.png');

    await page.getByRole('button', { name: /Confirm Payment & Bill/i }).click();
    const receiptDialog = page.getByRole('dialog', { name: 'Bill Receipt' });
    await expect(receiptDialog).toBeVisible();
    const receiptPaperStyle = await page.evaluate(() => {
      const g = globalThis as unknown as DomGlobalLike;
      const paper = g.document.querySelector('.menova-receipt-paper');
      if (!paper) return null;
      const cs = g.getComputedStyle(paper);
      return { bg: cs.backgroundColor, color: cs.color };
    });
    expect(receiptPaperStyle).not.toBeNull();
    expect(receiptPaperStyle?.bg).toBe('rgb(255, 255, 255)');
    await saveShotIfRequested(page, '11-dark-receipt-preview-paper.png');
    await receiptDialog.getByRole('button', { name: 'Done' }).click();

    // 6. Configure Owner account and inspect Dark Login Screen before restarting
    await page.getByRole('button', { name: /^Settings/i }).click();
    await page.getByRole('tab', { name: /Users & Security/i }).click();
    await page.getByLabel(/Owner Username/i).fill('owner1');
    await page.getByLabel(/Owner Full Name/i).fill('Vikram Owner');
    await page.getByLabel(/^Password/i).fill('OwnerDark#2026');
    await page.getByLabel(/Confirm Password/i).fill('OwnerDark#2026');
    await page.getByRole('button', { name: /Create Owner & Enable Login/i }).click();
    await expect(page.getByText(/Signed in as Vikram Owner/i)).toBeVisible();

    await app1.close();

    // 7. Cold Restart Electron and verify ZERO white-flash boot in Dark Mode + Data Persistence
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env
    });

    const page2 = await app2.firstWindow();
    await page2.setViewportSize({ width: 1366, height: 840 });
    await page2.waitForLoadState('domcontentloaded');

    const bootWinBg = await app2.evaluate(({ BrowserWindow }) => {
      return BrowserWindow.getAllWindows()[0]?.getBackgroundColor() ?? '';
    });
    expect(bootWinBg.toLowerCase()).toBe('#0d1321');
    await expect(page2.getByText('Menova Local Sign In')).toBeVisible();
    await scanDarkModeSurfaces(page2, 'Dark-Login');
    await saveShotIfRequested(page2, '12-dark-login.png');

    await page2.getByLabel(/Username/i).fill('owner1');
    await page2.getByLabel(/Password/i).fill('OwnerDark#2026');
    await page2.getByRole('button', { name: /Sign In/i }).click();

    await expect(page2.getByText('Aurora Roasters').first()).toBeVisible();

    // Confirm SQLite order records preserved intact after theme restarts
    await page2.getByRole('button', { name: /^Orders/i }).click();
    await expect(page2.getByText('₹180.00').first()).toBeVisible();

    // 8. Verify Follow System responds dynamically to OS colorScheme transitions + Dark-to-Light switch without restart
    await page2.getByRole('button', { name: /^Settings/i }).click();
    await page2.getByRole('tab', { name: /Appearance/i }).click();
    await expect(page2.getByTestId('current-theme-label')).toHaveText('Dark Mode');

    await page2.getByTestId('theme-option-system').click();
    await expect(page2.getByTestId('current-theme-label')).toHaveText('Follow System');

    // Trigger both dark and light OS color-scheme transitions in Follow System mode
    await page2.emulateMedia({ colorScheme: 'dark' });
    await expect(page2.locator('html')).toHaveClass(/\bdark\b/);

    await page2.emulateMedia({ colorScheme: 'light' });
    await expect(page2.locator('html')).not.toHaveClass(/\bdark\b/);

    await page2.emulateMedia({ colorScheme: 'dark' });
    await expect(page2.locator('html')).toHaveClass(/\bdark\b/);

    await page2.getByTestId('theme-option-light').click();
    await expect(page2.getByTestId('current-theme-label')).toHaveText('Light Mode');
    await expect(page2.locator('html')).not.toHaveClass(/\bdark\b/);

    // Capture Light Login screenshot too
    await page2.getByRole('button', { name: /Logout/i }).click();
    await expect(page2.getByText('Menova Local Sign In')).toBeVisible();
    await saveShotIfRequested(page2, '13-light-login.png');

    await app2.close();
  });
});
