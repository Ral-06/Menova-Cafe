#!/usr/bin/env node
/**
 * Reproducible Electron Desktop Startup, Memory & Screen Responsiveness Benchmark
 * Targets Windows 10/11 64-bit (4 GB RAM baseline) and Linux x64.
 *
 * Usage:
 *   npm run build
 *   node scripts/benchmark-performance.mjs         # on Windows / desktop Linux
 *   xvfb-run -a node scripts/benchmark-performance.mjs   # on headless Linux
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron } from 'playwright';

const ROOT = resolve(process.cwd());
const MAIN_ENTRY = join(ROOT, 'out/main/index.js');

async function sumWorkingSetMb(app) {
  const metrics = await app.evaluate(({ app: electronApp }) => electronApp.getAppMetrics());
  const totalKb = metrics.reduce((sum, proc) => sum + (proc.memory?.workingSetSize ?? 0), 0);
  return {
    totalWorkingSetMb: Number((totalKb / 1024).toFixed(1)),
    processCount: metrics.length,
    breakdown: metrics.map((m) => ({
      type: m.type,
      workingSetMb: Number(((m.memory?.workingSetSize ?? 0) / 1024).toFixed(1))
    }))
  };
}

async function launchAndMeasure(userDataDir, label) {
  const t0 = performance.now();
  const app = await electron.launch({
    args: [MAIN_ENTRY, '--no-sandbox'],
    env: { ...process.env, MENOVA_USER_DATA_DIR: userDataDir }
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.getByRole('button', { name: /^Dashboard/i }).waitFor({ state: 'visible', timeout: 20000 });
  const startupMs = Number((performance.now() - t0).toFixed(1));
  const mem = await sumWorkingSetMb(app);
  return { app, page, startupMs, mem, label };
}

async function measureNav(page, buttonRegex, headingRegex) {
  const t0 = performance.now();
  await page.getByRole('button', { name: buttonRegex }).click();
  await page.getByText(headingRegex).first().waitFor({ state: 'visible', timeout: 15000 });
  return Number((performance.now() - t0).toFixed(1));
}

async function main() {
  const userDataDir = mkdtempSync(join(tmpdir(), 'menova-bench-'));
  try {
    // 1. Cold startup (fresh user-data dir + initial migrations)
    const cold = await launchAndMeasure(userDataDir, 'cold');
    const idleMem = cold.mem;
    await cold.app.close();

    // 2. Warm startup (existing initialized SQLite database)
    const warm = await launchAndMeasure(userDataDir, 'warm');

    // Quick initial café setup so all business tabs render live workspace state
    await warm.page.getByRole('button', { name: /^Settings/i }).click();
    await warm.page.getByLabel(/Café Name/i).fill('Benchmark Roast');
    await warm.page.getByLabel(/Street Address/i).fill('22 Park Lane');
    await warm.page.getByLabel(/Phone Number/i).fill('9876543210');
    await warm.page.getByRole('button', { name: /Save Café Profile/i }).click();
    await warm.page.getByText('Café profile saved to local SQLite database.').waitFor({ state: 'visible', timeout: 10000 });

    const navTimings = {};
    let peakWorkingSetMb = Math.max(idleMem.totalWorkingSetMb, warm.mem.totalWorkingSetMb);

    navTimings.dashboardMs = await measureNav(warm.page, /^Dashboard/i, /Recent Orders/i);
    peakWorkingSetMb = Math.max(peakWorkingSetMb, (await sumWorkingSetMb(warm.app)).totalWorkingSetMb);

    navTimings.posMs = await measureNav(warm.page, /^POS/i, /Current Order Cart/i);
    peakWorkingSetMb = Math.max(peakWorkingSetMb, (await sumWorkingSetMb(warm.app)).totalWorkingSetMb);

    navTimings.inventoryMs = await measureNav(warm.page, /^Inventory/i, /Ingredients & Stock/i);
    peakWorkingSetMb = Math.max(peakWorkingSetMb, (await sumWorkingSetMb(warm.app)).totalWorkingSetMb);

    navTimings.reportsMs = await measureNav(warm.page, /^Reports/i, /Export PDF Report/i);
    peakWorkingSetMb = Math.max(peakWorkingSetMb, (await sumWorkingSetMb(warm.app)).totalWorkingSetMb);

    // Simulate navigating rapidly across screens (stability / leak check)
    for (let cycle = 0; cycle < 5; cycle += 1) {
      await warm.page.getByRole('button', { name: /^POS/i }).click();
      await warm.page.getByRole('button', { name: /^Dashboard/i }).click();
      await warm.page.getByRole('button', { name: /^Inventory/i }).click();
    }
    const postCycleMem = await sumWorkingSetMb(warm.app);
    peakWorkingSetMb = Math.max(peakWorkingSetMb, postCycleMem.totalWorkingSetMb);

    await warm.app.close();

    const summary = {
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      coldStartupMs: cold.startupMs,
      warmStartupMs: warm.startupMs,
      idleWorkingSetMb: idleMem.totalWorkingSetMb,
      postCycleWorkingSetMb: postCycleMem.totalWorkingSetMb,
      peakWorkingSetMb,
      screenNavigationMs: navTimings
    };

    console.log('\n=== MENOVA PERFORMANCE BENCHMARK RESULT ===');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
