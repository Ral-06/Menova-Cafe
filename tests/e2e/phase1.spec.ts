import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from 'playwright/test';

test.describe('Menova Local Phase 1 E2E Persistence & Security', () => {
  let userDataDir: string;

  test.beforeAll(() => {
    userDataDir = mkdtempSync(join(tmpdir(), 'menova-e2e-'));
  });

  test.afterAll(() => {
    if (userDataDir) {
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test('saves café profile & settings and persists across Electron app restart', async () => {
    const mainEntry = resolve(process.cwd(), 'out/main/index.js');

    // Launch #1
    const app1 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: {
        ...process.env,
        MENOVA_USER_DATA_DIR: userDataDir
      }
    });

    const page1 = await app1.firstWindow();
    await page1.waitForLoadState('domcontentloaded');

    // Verify Electron security boundaries in renderer
    const securityCheck = await page1.evaluate(() => {
      const g = globalThis as unknown as Record<string, unknown>;
      return {
        hasMenovaBridge: typeof g.menova === 'object' && g.menova !== null,
        hasRequire: typeof g.require !== 'undefined',
        hasProcess: typeof g.process !== 'undefined'
      };
    });
    expect(securityCheck.hasMenovaBridge).toBe(true);
    expect(securityCheck.hasRequire).toBe(false);
    expect(securityCheck.hasProcess).toBe(false);

    // Dashboard should show Setup Pending initially
    await expect(page1.getByText('Setup Pending')).toBeVisible();
    await expect(page1.getByText('WAL Active')).toBeVisible();

    // Navigate to Café Setup
    await page1.getByRole('button', { name: 'Configure Café Profile' }).click();
    await page1.getByLabel(/Café Name/i).fill('Kaveri Brew House');
    await page1.getByLabel(/Street Address/i).fill('22 Park Lane');
    await page1.getByLabel(/City/i).fill('Jaipur');
    await page1.getByLabel(/Phone Number/i).fill('+91 98290 55443');
    await page1.getByRole('button', { name: /Save Café Profile/i }).click();

    await expect(
      page1.getByText('Café profile saved to local SQLite database.')
    ).toBeVisible();

    // Update Business settings
    await page1.getByRole('tab', { name: /Business & Tax/i }).click();
    await page1.getByLabel(/Date Format/i).selectOption('YYYY-MM-DD');
    await page1.getByRole('button', { name: /Save Business Settings/i }).click();
    await expect(page1.getByText('Business and tax settings saved.')).toBeVisible();

    // Close app cleanly
    await app1.close();

    // Launch #2 with same MENOVA_USER_DATA_DIR
    const app2 = await electron.launch({
      args: [mainEntry, '--no-sandbox'],
      env: {
        ...process.env,
        MENOVA_USER_DATA_DIR: userDataDir
      }
    });

    const page2 = await app2.firstWindow();
    await page2.waitForLoadState('domcontentloaded');

    await expect(page2.getByText('Café Configured')).toBeVisible();
    await expect(page2.getByText('Kaveri Brew House').first()).toBeVisible();
    await expect(page2.getByText(/YYYY-MM-DD/)).toBeVisible();

    await app2.close();
  });
});
