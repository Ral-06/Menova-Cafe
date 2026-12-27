import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { CustomerRepository } from '@/database/repositories/customerRepository';
import { ExpenseRepository } from '@/database/repositories/expenseRepository';
import { InventoryRepository } from '@/database/repositories/inventoryRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { AuthorizationError, AuthService, hashPassword, verifyPassword } from '@/services/authService';
import { BackupService, verifySqliteBackupIntegrity } from '@/services/backupService';
import { DomainValidationError } from '@/services/cafeService';
import { CustomerService } from '@/services/customerService';
import { ExpenseService } from '@/services/expenseService';
import { InventoryService } from '@/services/inventoryService';
import {
  canonicalLicensePayloadString,
  LicenseService,
  type SignedLicensePayload
} from '@/services/licenseService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { ReportService } from '@/services/reportService';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Phase 5–7: Expenses, Reports, Auth, Backup/Restore & Ed25519 Licensing', () => {
  const tempDirs: string[] = [];

  const createWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-p57-'));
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

  it('records expenses with audit-logged edits & cancellations and generates analytics, CSV & PDF reports', async () => {
    const { dir, dbPath, logDir } = createWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const menuService = new MenuService(new MenuRepository(ctx.db), logger);
      const inventoryService = new InventoryService(new InventoryRepository(ctx.db), logger);
      const customerService = new CustomerService(new CustomerRepository(ctx.db), logger);
      const orderRepo = new OrderRepository(ctx.db);
      const orderService = new OrderService(orderRepo, logger);
      const expenseRepo = new ExpenseRepository(ctx.db);
      const expenseService = new ExpenseService(expenseRepo, logger);
      const reportService = new ReportService(ctx.db);

      const cat = menuService.saveCategory({ name: 'Coffee' });
      const espresso = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Double Espresso',
        pricePaise: 12000
      });
      const beans = inventoryService.saveIngredient({
        name: 'Arabica Beans',
        unit: 'g',
        openingStockMilli: 1_000_000, // 1000 g
        minStockMilli: 100_000,
        costPerUnitPaise: 200 // ₹2.00 per gram -> 20g cost = ₹4.00 per cup
      });
      inventoryService.saveRecipe({
        productId: espresso.id,
        items: [{ ingredientId: beans.id, quantityMilli: 20_000 }] // 20g
      });

      const cust = customerService.save({ name: 'Riya', phone: '9876500001' });
      const order = orderService.saveOrder({
        orderType: 'takeaway',
        customerId: cust.id,
        items: [{ productId: espresso.id, quantity: 2 }]
      }); // ₹240 total, recipe COGS = 2 * 20g * ₹2/g = ₹80 = 8000 paise -> wait: 200 paise/g => 20g = 4000 paise/cup * 2 = 8000 paise (₹80)
      orderService.recordPayment({
        orderId: order.id,
        idempotencyKey: 'rep-pay-1',
        method: 'cash',
        amountPaise: 14000
      });

      // Record two expenses, edit one, cancel the second
      const expCats = expenseService.listCategories(false);
      const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      const e1 = expenseService.saveExpense(
        {
          categoryId: expCats[0]!.id,
          description: 'Milk & Utilities Bill',
          amountPaise: 5000,
          expenseDate: todayIst,
          paymentMethod: 'upi'
        },
        'Owner'
      );
      const e1Updated = expenseService.saveExpense(
        {
          id: e1.id,
          categoryId: expCats[0]!.id,
          description: 'Milk & Electricity Bill',
          amountPaise: 6000,
          expenseDate: todayIst,
          paymentMethod: 'upi'
        },
        'Owner'
      );
      expect(e1Updated.amountPaise).toBe(6000);

      const e2 = expenseService.saveExpense(
        {
          categoryId: expCats[0]!.id,
          description: 'Duplicate Entry',
          amountPaise: 9900,
          expenseDate: todayIst,
          paymentMethod: 'cash'
        },
        'Owner'
      );
      const e2Cancelled = expenseService.cancelExpense(
        { expenseId: e2.id, reason: 'Duplicate entry' },
        'Owner'
      );
      expect(e2Cancelled.status).toBe('cancelled');

      const report = reportService.generateComprehensiveReport({
        fromDate: todayIst,
        toDate: todayIst
      });
      expect(report.sales.ordersCount).toBe(1);
      expect(report.sales.netSalesPaise).toBe(24000);
      expect(report.collections.cashCollectedPaise).toBe(14000);
      expect(report.dues.totalOutstandingCustomerDuesPaise).toBe(10000);
      expect(report.expenses.activeCount).toBe(1);
      expect(report.expenses.totalExpensesPaise).toBe(6000);
      expect(report.profitability.estimatedCogsPaise).toBe(8000);
      expect(report.profitability.estimatedGrossProfitPaise).toBe(16000); // 240 - 80
      expect(report.profitability.estimatedNetOperatingProfitPaise).toBe(10000); // 160 - 60

      const csvPath = join(dir, 'sales.csv');
      reportService.exportCsvToFile({ fromDate: todayIst, toDate: todayIst }, 'sales', csvPath);
      expect(existsSync(csvPath)).toBe(true);
      expect(readFileSync(csvPath, 'utf-8')).toContain(todayIst);

      const pdfPath = join(dir, 'report.pdf');
      const cafe = new CafeRepository(ctx.db).getActiveCafe();
      await reportService.exportPdfToFile({ fromDate: todayIst, toDate: todayIst }, cafe, pdfPath);
      expect(existsSync(pdfPath)).toBe(true);
      const pdfBytes = readFileSync(pdfPath);
      expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(pdfBytes.length).toBeGreaterThan(500);
    } finally {
      ctx.close();
    }
  });

  it('hashes passwords via scrypt and enforces owner/cashier RBAC permissions cleanly', () => {
    const { dbPath, logDir } = createWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const hash = hashPassword('CafeOwner#2026');
      expect(hash.startsWith('scrypt$')).toBe(true);
      expect(verifyPassword('CafeOwner#2026', hash)).toBe(true);
      expect(verifyPassword('wrong-password', hash)).toBe(false);

      const auth = new AuthService(ctx.db, new AppLogger(logDir));
      expect(auth.hasAnyUsers()).toBe(false);
      // Pre-setup backward compatibility
      expect(() => auth.requirePermission('settings.manage')).not.toThrow();

      const ownerSession = auth.setupOwner({
        username: 'owner1',
        fullName: 'Main Owner',
        password: 'StrongPassword123'
      });
      expect(ownerSession.hasUsers).toBe(true);
      expect(ownerSession.authenticated).toBe(true);
      expect(ownerSession.permissions).toContain('users.manage');

      // Duplicate setup rejected
      expect(() =>
        auth.setupOwner({ username: 'owner2', fullName: 'Second', password: 'AnotherPassword1' })
      ).toThrow(DomainValidationError);

      // Owner creates Cashier account
      const cashier = auth.saveUser({
        username: 'cashier1',
        fullName: 'Front Counter',
        role: 'cashier',
        password: 'CashierPass123',
        isActive: true
      });
      expect(cashier.role).toBe('cashier');

      // Logout -> permissions blocked until login
      const loggedOut = auth.logout();
      expect(loggedOut.authenticated).toBe(false);
      expect(() => auth.requirePermission('pos.operate')).toThrow(AuthorizationError);

      // Cashier logs in -> POS allowed, Reports/Orders cancel blocked
      const cashierSession = auth.login({ username: 'cashier1', password: 'CashierPass123' });
      expect(cashierSession.authenticated).toBe(true);
      expect(() => auth.requirePermission('pos.operate')).not.toThrow();
      expect(() => auth.requirePermission('reports.view')).toThrow(AuthorizationError);
      expect(() => auth.requirePermission('orders.cancel')).toThrow(AuthorizationError);
      expect(() => auth.requirePermission('backup.manage')).toThrow(AuthorizationError);

      // Change cashier password & re-verify login
      auth.changePassword({ currentPassword: 'CashierPass123', newPassword: 'NewCashierPass999' });
      auth.logout();
      expect(() => auth.login({ username: 'cashier1', password: 'CashierPass123' })).toThrow(
        DomainValidationError
      );
      expect(auth.login({ username: 'cashier1', password: 'NewCashierPass999' }).authenticated).toBe(
        true
      );
    } finally {
      ctx.close();
    }
  });

  it('creates verified SQLite online backups, rotates daily backups, and restores cleanly with safety snapshot', async () => {
    const { dbPath, backupDir, logDir } = createWorkspace();
    let activeCtx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    const logger = new AppLogger(logDir);
    const backupService = new BackupService(activeCtx, backupDir, logger, () => {
      activeCtx = initializeDatabase(dbPath, MIGRATIONS_DIR);
      return activeCtx;
    });

    try {
      const cafeRepo1 = new CafeRepository(activeCtx.db);
      cafeRepo1.saveProfile({
        name: 'Menova Snapshot Cafe',
        address: 'Indiranagar',
        phone: '9888877777',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });

      const backup = await backupService.createBackup('manual');
      expect(backup.integrityOk).toBe(true);
      expect(backup.migrationsCount).toBe(5);
      expect(verifySqliteBackupIntegrity(backup.filePath).integrityOk).toBe(true);

      // Mutate database after backup
      new CafeRepository(activeCtx.db).saveProfile({
        name: 'Modified Name Before Restore',
        address: 'Koramangala',
        phone: '9888877777',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });
      expect(new CafeRepository(activeCtx.db).getActiveCafe().name).toBe(
        'Modified Name Before Restore'
      );

      // Restore original snapshot
      const restored = await backupService.restoreBackup(backup.filePath);
      expect(existsSync(restored.safetyBackupPath)).toBe(true);
      expect(verifySqliteBackupIntegrity(restored.safetyBackupPath).integrityOk).toBe(true);

      const restoredCafe = new CafeRepository(activeCtx.db).getActiveCafe();
      expect(restoredCafe.name).toBe('Menova Snapshot Cafe');
      expect(restoredCafe.address).toBe('Indiranagar');

      // Automatic daily backup runs once per day
      const auto1 = await backupService.runAutoDailyBackupIfNeeded();
      expect(auto1).not.toBeNull();
      const auto2 = await backupService.runAutoDailyBackupIfNeeded();
      expect(auto2).toBeNull();
    } finally {
      activeCtx.close();
    }
  });

  it('enforces 7-day trial phases, verifies Ed25519 offline licenses, rejects forged tokens, and detects clock rollback', () => {
    const { dbPath, logDir } = createWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();

      const svc = new LicenseService(ctx.db, new AppLogger(logDir), publicPem);
      const initial = svc.evaluateStatus(new Date());
      expect(initial.status).toBe('trial');
      expect(initial.uiPhase).toBe('trial_normal');
      expect(initial.businessOperationsLocked).toBe(false);

      const startMs = new Date(initial.trialStartedAt).getTime();

      // Day 5 (4 full days + 2 hours elapsed)
      const day5 = svc.evaluateStatus(new Date(startMs + 4.1 * 24 * 60 * 60 * 1000));
      expect(day5.uiPhase).toBe('trial_reminder');
      expect(day5.businessOperationsLocked).toBe(false);

      // Day 6-7 warning
      const day6 = svc.evaluateStatus(new Date(startMs + 5.5 * 24 * 60 * 60 * 1000));
      expect(day6.uiPhase).toBe('trial_warning');
      expect(day6.businessOperationsLocked).toBe(false);

      // Day 8 expired -> locked
      const day8 = svc.evaluateStatus(new Date(startMs + 7.5 * 24 * 60 * 60 * 1000));
      expect(day8.status).toBe('expired');
      expect(day8.uiPhase).toBe('expired');
      expect(day8.businessOperationsLocked).toBe(true);

      // Clock rollback detection (jump back to Day 2 after seeing Day 8)
      const rollback = svc.evaluateStatus(new Date(startMs + 1 * 24 * 60 * 60 * 1000));
      expect(rollback.clockRollbackDetected).toBe(true);
      expect(rollback.businessOperationsLocked).toBe(true);

      // Build valid signed offline license bound to this machine's fingerprint
      const payload: SignedLicensePayload = {
        licenseId: 'LIC-H1-0001',
        productId: 'menova-local',
        cafeIdentifier: 'Roast & Bloom Cafe',
        machineFingerprint: initial.machineFingerprint,
        issuedAt: new Date(startMs).toISOString(),
        expiresAt: null,
        isPerpetual: true
      };
      const canonical = canonicalLicensePayloadString(payload);
      const signature = sign(null, Buffer.from(canonical, 'utf-8'), privateKey).toString('base64');

      // Forged signature rejected
      expect(() =>
        svc.activateLicense(
          JSON.stringify({ payload: { ...payload, cafeIdentifier: 'Tampered Cafe' }, signature })
        )
      ).toThrow(DomainValidationError);

      // Valid signed license unlocks business operations
      const activated = svc.activateLicense(
        Buffer.from(JSON.stringify({ payload, signature }), 'utf-8').toString('base64'),
        new Date(startMs + 8 * 24 * 60 * 60 * 1000)
      );
      expect(activated.status).toBe('active');
      expect(activated.uiPhase).toBe('active');
      expect(activated.isPerpetual).toBe(true);
      expect(activated.signatureVerified).toBe(true);
      expect(activated.businessOperationsLocked).toBe(false);
    } finally {
      ctx.close();
    }
  });
});
