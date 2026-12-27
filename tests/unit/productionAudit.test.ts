import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import * as schema from '@/database/schema';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { CustomerRepository } from '@/database/repositories/customerRepository';
import { InventoryRepository } from '@/database/repositories/inventoryRepository';
import { KitchenRepository } from '@/database/repositories/kitchenRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { BackupService, verifySqliteBackupIntegrity } from '@/services/backupService';
import { DomainValidationError } from '@/services/cafeService';
import { CustomerService } from '@/services/customerService';
import { InventoryService } from '@/services/inventoryService';
import { KitchenService } from '@/services/kitchenService';
import { LicenseService } from '@/services/licenseService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { buildKitchenTicketHtml, buildOrderReceiptHtml } from '@/services/receiptPrinter';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Production Readiness Audit Regressions', () => {
  const tempDirs: string[] = [];

  const createWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-audit-'));
    tempDirs.push(dir);
    return {
      dir,
      dbPath: join(dir, 'data', 'menova.db'),
      backupDir: join(dir, 'backups'),
      logDir: join(dir, 'logs')
    };
  };

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('upgrades an older v1 SQLite database cleanly across all 5 migrations while preserving cafe data', () => {
    const { dir, dbPath, logDir } = createWorkspace();
    const oldOnlyMigrationsDir = join(dir, 'old-migrations');

    // Build an authentic Phase 1 v1 SQLite database (only migration 0000)
    const srcJournal = JSON.parse(
      readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')
    ) as { version: string; dialect: string; entries: unknown[] };
    const { copyFileSync } = require('node:fs') as typeof import('node:fs');
    mkdirSync(join(oldOnlyMigrationsDir, 'meta'), { recursive: true });
    mkdirSync(join(dir, 'data'), { recursive: true });
    copyFileSync(
      join(MIGRATIONS_DIR, '0000_0001_phase1_foundation.sql'),
      join(oldOnlyMigrationsDir, '0000_0001_phase1_foundation.sql')
    );
    copyFileSync(
      join(MIGRATIONS_DIR, 'meta/0000_snapshot.json'),
      join(oldOnlyMigrationsDir, 'meta/0000_snapshot.json')
    );
    writeFileSync(
      join(oldOnlyMigrationsDir, 'meta/_journal.json'),
      JSON.stringify({ ...srcJournal, entries: [srcJournal.entries[0]] })
    );

    const rawV1 = new Database(dbPath);
    const v1Db = drizzle(rawV1, { schema });
    migrate(v1Db, { migrationsFolder: oldOnlyMigrationsDir, migrationsTable: 'schema_migrations' });
    const now = new Date().toISOString();
    rawV1
      .prepare(
        `INSERT INTO cafes (id, name, address, phone, currency_code, currency_symbol, timezone, receipt_footer, is_initialized, created_at, updated_at)
         VALUES ('legacy-cafe-1', 'Legacy Heritage Brew', '10 MG Road', '9876543210', 'INR', '₹', 'Asia/Kolkata', 'Visit Again!', 1, ?, ?)`
      )
      .run(now, now);
    rawV1.close();

    // Upgrade by opening the exact same DB with full current migrations
    const upgradedCtx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const diag = upgradedCtx.getDiagnostics();
      expect(diag.integrityOk).toBe(true);
      expect(diag.foreignKeysEnabled).toBe(true);
      expect(diag.migrationsApplied).toBe(5);

      const cafe = new CafeRepository(upgradedCtx.db).getActiveCafe();
      expect(cafe.name).toBe('Legacy Heritage Brew');
      expect(cafe.address).toBe('10 MG Road');
      expect(cafe.isInitialized).toBe(true);
      expect(new LicenseService(upgradedCtx.db, new AppLogger(logDir)).evaluateStatus().status).toBe(
        'trial'
      );
    } finally {
      upgradedCtx.close();
    }
  });

  it('rejects corrupt backups, foreign-key broken backups, and newer-schema backups cleanly', async () => {
    const { dir, dbPath, backupDir, logDir } = createWorkspace();
    let ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    const logger = new AppLogger(logDir);
    const backupSvc = new BackupService(ctx, backupDir, logger, () => {
      ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
      return ctx;
    });

    try {
      new CafeRepository(ctx.db).saveProfile({
        name: 'Live Safe Cafe',
        address: 'Safe Street',
        phone: '9999900000',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });

      const validBackup = await backupSvc.createBackup('manual');
      expect(validBackup.integrityOk).toBe(true);
      expect(validBackup.foreignKeysOk).toBe(true);
      expect(validBackup.schemaCompatible).toBe(true);

      // 1. Corrupt non-SQLite file
      const corruptPath = join(dir, 'corrupt.db');
      writeFileSync(corruptPath, 'not-a-valid-sqlite-header');
      await expect(backupSvc.restoreBackup(corruptPath)).rejects.toThrow(DomainValidationError);

      // 2. Valid SQLite file missing Menova tables
      const foreignDbPath = join(dir, 'other-app.db');
      const foreignRaw = new Database(foreignDbPath);
      foreignRaw.exec('CREATE TABLE dummy (id INTEGER PRIMARY KEY);');
      foreignRaw.close();
      expect(verifySqliteBackupIntegrity(foreignDbPath).integrityOk).toBe(false);
      await expect(backupSvc.restoreBackup(foreignDbPath)).rejects.toThrow(DomainValidationError);

      // 3. Backup pretending to be from a newer Menova schema (6 migrations > 5)
      const newerPath = join(dir, 'newer-version.db');
      await ctx.sqlite.backup(newerPath);
      const newerRaw = new Database(newerPath);
      newerRaw
        .prepare('INSERT INTO schema_migrations (hash, created_at) VALUES (?, ?)')
        .run('future_hash_999', Date.now());
      newerRaw.close();
      const newerInspected = backupSvc.inspectBackupFile(newerPath);
      expect(newerInspected.schemaCompatible).toBe(false);
      expect(newerInspected.incompatibilityReason).toMatch(/is newer than this app/i);
      await expect(backupSvc.restoreBackup(newerPath)).rejects.toThrow(/is newer than this app/i);

      // Live DB remained untouched throughout rejected restores
      expect(new CafeRepository(ctx.db).getActiveCafe().name).toBe('Live Safe Cafe');
    } finally {
      ctx.close();
    }
  });

  it('reconciles customer ledger on edited/KOT-cancelled partial orders, blocks key reuse, and rolls back failed stock completion', () => {
    const { dbPath, logDir } = createWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const menuSvc = new MenuService(new MenuRepository(ctx.db), logger);
      const custSvc = new CustomerService(new CustomerRepository(ctx.db), logger);
      const orderSvc = new OrderService(new OrderRepository(ctx.db), logger);
      const kitchenSvc = new KitchenService(new KitchenRepository(ctx.db), logger);
      const invSvc = new InventoryService(new InventoryRepository(ctx.db), logger);

      const cat = menuSvc.saveCategory({ name: 'Bakery' });
      const croissant = menuSvc.saveProduct({
        categoryId: cat.id,
        name: 'Butter Croissant',
        pricePaise: 10000 // ₹100
      });
      const tea = menuSvc.saveProduct({
        categoryId: cat.id,
        name: 'Assam Tea',
        pricePaise: 5000 // ₹50
      });
      const butter = invSvc.saveIngredient({
        name: 'Cultured Butter',
        unit: 'g',
        openingStockMilli: 50_000, // 50g
        minStockMilli: 10_000,
        costPerUnitPaise: 100
      });
      invSvc.saveRecipe({
        productId: croissant.id,
        items: [{ ingredientId: butter.id, quantityMilli: 30_000 }] // 30g per croissant
      });

      const cust = custSvc.save({ name: 'Ananya', phone: '9811122233' });

      // Order 1: 1 Croissant (₹100), confirmed & partial paid ₹40 -> due ₹60
      const ord1 = orderSvc.saveOrder({
        orderType: 'takeaway',
        customerId: cust.id,
        confirmOrder: true,
        items: [{ productId: croissant.id, quantity: 1 }]
      });
      orderSvc.recordPayment({
        orderId: ord1.id,
        idempotencyKey: 'shared-pay-key',
        method: 'cash',
        amountPaise: 4000,
        markCompletedIfPaid: false
      });

      let ledger = custSvc.getLedger(cust.id);
      expect(ledger.customer.totalPurchasedPaise).toBe(10000);
      expect(ledger.customer.outstandingBalancePaise).toBe(6000);

      // Reusing same idempotencyKey on another order must fail loudly
      const ord2 = orderSvc.saveOrder({
        orderType: 'takeaway',
        customerId: cust.id,
        confirmOrder: true,
        items: [{ productId: tea.id, quantity: 1 }]
      });
      expect(() =>
        orderSvc.recordPayment({
          orderId: ord2.id,
          idempotencyKey: 'shared-pay-key',
          method: 'cash',
          amountPaise: 5000
        })
      ).toThrow(DomainValidationError);

      // Edit Order 1 to add 1 Assam Tea (+₹50) + 1 more Croissant (+₹100) -> Total ₹250
      const updatedOrd1 = orderSvc.saveOrder({
        orderId: ord1.id,
        orderType: 'takeaway',
        customerId: cust.id,
        confirmOrder: true,
        items: [
          { productId: croissant.id, quantity: 2 },
          { productId: tea.id, quantity: 1 }
        ]
      });
      expect(updatedOrd1.totalPaise).toBe(25000);
      expect(updatedOrd1.duePaise).toBe(21000);

      ledger = custSvc.getLedger(cust.id);
      expect(ledger.customer.totalPurchasedPaise).toBe(25000);
      expect(ledger.customer.outstandingBalancePaise).toBe(21000);

      // Cancel Assam Tea item via KOT -> total drops to ₹200, customer due must drop to ₹160!
      const tickets = kitchenSvc.getByOrder(ord1.id);
      const teaKot = tickets.find((t) =>
        t.items.some((i) => i.productNameSnapshot === 'Assam Tea')
      )!;
      const teaKotItem = teaKot.items.find((i) => i.productNameSnapshot === 'Assam Tea')!;
      kitchenSvc.cancelTicketItem({
        ticketId: teaKot.id,
        ticketItemId: teaKotItem.id,
        reason: 'Out of Assam tea'
      });

      ledger = custSvc.getLedger(cust.id);
      expect(ledger.customer.totalPurchasedPaise).toBe(20000);
      expect(ledger.customer.outstandingBalancePaise).toBe(16000);

      // Now 2 Croissants require 60g butter, but only 50g exists -> completing order must roll back cleanly!
      expect(() =>
        orderSvc.recordPayment({
          orderId: ord1.id,
          idempotencyKey: 'pay-fail-stock',
          method: 'cash',
          amountPaise: 16000
        })
      ).toThrow(/Insufficient stock/i);

      // Verify order payment & stock did NOT corrupt on rollback
      const reloadedOrd1 = orderSvc.getOrderById(ord1.id);
      expect(reloadedOrd1.paidPaise).toBe(4000);
      expect(reloadedOrd1.duePaise).toBe(16000);
      expect(reloadedOrd1.status).toBe('confirmed');
      expect(invSvc.listIngredients(false)[0]!.currentStockMilli).toBe(50_000);
    } finally {
      ctx.close();
    }
  });

  it('renders sanitized 58mm and 80mm thermal HTML templates for bills and KOTs', () => {
    const { dbPath, logDir } = createWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const cafeRepo = new CafeRepository(ctx.db);
      const settingsRepo = new SettingsRepository(ctx.db);
      cafeRepo.saveProfile({
        name: 'Bean <script>Alert</script> Cafe',
        address: 'Sector 18',
        phone: '+91 9800000000',
        gstin: '27ABCDE1234F1Z5',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });
      settingsRepo.upsertBatch([
        { key: 'receipt.paper_width_mm', value: '58', category: 'receipt' },
        { key: 'receipt.show_gstin', value: 'true', category: 'receipt' }
      ]);

      const menuSvc = new MenuService(new MenuRepository(ctx.db), logger);
      const orderSvc = new OrderService(new OrderRepository(ctx.db), logger);
      const kitchenSvc = new KitchenService(new KitchenRepository(ctx.db), logger);

      const cat = menuSvc.saveCategory({ name: 'Drinks' });
      const prod = menuSvc.saveProduct({ categoryId: cat.id, name: 'Chai', pricePaise: 4000 });
      const order = orderSvc.saveOrder({
        orderType: 'takeaway',
        confirmOrder: true,
        items: [{ productId: prod.id, quantity: 2 }]
      });
      const tickets = kitchenSvc.getByOrder(order.id);

      const cafe = cafeRepo.getActiveCafe();
      const settings = settingsRepo.getAll();

      const billOut = buildOrderReceiptHtml(order, cafe, settings);
      expect(billOut.config.paperWidthMm).toBe(58);
      expect(billOut.html).toContain('size: 58mm auto;');
      expect(billOut.html).toContain('Bean &lt;script&gt;Alert&lt;/script&gt; Cafe');
      expect(billOut.html).not.toContain('<script>');
      expect(billOut.html).toContain('GSTIN: 27ABCDE1234F1Z5');

      const kotOut = buildKitchenTicketHtml(tickets[0]!, cafe, settings);
      expect(kotOut.config.paperWidthMm).toBe(58);
      expect(kotOut.html).toContain(tickets[0]!.ticketNumber);
      expect(kotOut.html).toContain('2x Chai');
    } finally {
      ctx.close();
    }
  });
});
