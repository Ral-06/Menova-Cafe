import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase, wipeBusinessData } from '@/database/client';
import { AuditLogRepository } from '@/database/repositories/auditLogRepository';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import * as schema from '@/database/schema';
import { AuthService } from '@/services/authService';
import { CafeService, DomainValidationError } from '@/services/cafeService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { SystemService } from '@/services/systemService';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Database, Migrations, Services & Persistence', () => {
  const tempDirs: string[] = [];

  const createTempWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-test-'));
    tempDirs.push(dir);
    return {
      dir,
      dbPath: join(dir, 'data', 'menova.db'),
      logDir: join(dir, 'logs')
    };
  };

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('initializes SQLite with WAL mode, foreign keys ON, migrations, and default seed data', () => {
    const { dbPath, logDir } = createTempWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const sys = new SystemService(ctx, logger, '0.1.0');
      const health = sys.getHealth();

      expect(health.walMode).toBe(true);
      expect(health.foreignKeysEnabled).toBe(true);
      expect(health.integrityOk).toBe(true);
      expect(health.migrationsApplied).toBe(5);

      const cafe = new CafeRepository(ctx.db).getActiveCafe();
      expect(cafe.isInitialized).toBe(false);
      expect(cafe.currencyCode).toBe('INR');
      expect(cafe.currencySymbol).toBe('₹');
      expect(cafe.timezone).toBe('Asia/Kolkata');

      const settings = new SettingsRepository(ctx.db).getAll();
      expect(settings.length).toBeGreaterThanOrEqual(10);
      expect(settings.find((s) => s.key === 'business.allow_negative_stock')?.value).toBe('false');
    } finally {
      ctx.close();
    }
  });

  it('persists café profile, settings, and audit logs across closed/reopened database connections', () => {
    const { dbPath, logDir } = createTempWorkspace();

    // First session: initialize and write
    const ctx1 = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const service = new CafeService(
        new CafeRepository(ctx1.db),
        new SettingsRepository(ctx1.db),
        logger
      );

      const savedCafe = service.saveProfile({
        name: 'Deccan Brews',
        tagline: 'Filter Coffee & Snacks',
        address: '101 FC Road',
        city: 'Pune',
        state: 'Maharashtra',
        postalCode: '411004',
        phone: '+91 98220 11223',
        email: 'ops@deccanbrews.in',
        receiptFooter: 'Visit again soon!'
      });

      expect(savedCafe.isInitialized).toBe(true);
      expect(savedCafe.name).toBe('Deccan Brews');

      service.updateSettingsBatch({
        items: [
          { key: 'business.date_format', value: 'YYYY-MM-DD', category: 'business' },
          { key: 'receipt.paper_width_mm', value: '58', category: 'receipt' }
        ]
      });
    } finally {
      ctx1.close();
    }

    // Second session: reopen same SQLite file and verify persistence
    const ctx2 = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const cafe = new CafeRepository(ctx2.db).getActiveCafe();
      expect(cafe.isInitialized).toBe(true);
      expect(cafe.name).toBe('Deccan Brews');
      expect(cafe.city).toBe('Pune');
      expect(cafe.receiptFooter).toBe('Visit again soon!');

      const settings = new SettingsRepository(ctx2.db).getAll();
      expect(settings.find((s) => s.key === 'business.date_format')?.value).toBe('YYYY-MM-DD');
      expect(settings.find((s) => s.key === 'receipt.paper_width_mm')?.value).toBe('58');

      const audits = new AuditLogRepository(ctx2.db).getRecent(10);
      expect(audits.some((a) => a.action === 'CAFE_INITIALIZED')).toBe(true);
      expect(audits.some((a) => a.action === 'SETTINGS_UPDATED')).toBe(true);
    } finally {
      ctx2.close();
    }
  });

  it('wipes business and setup data atomically while preserving the license and defaults', () => {
    const { dbPath, logDir } = createTempWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const cafeService = new CafeService(
        new CafeRepository(ctx.db),
        new SettingsRepository(ctx.db),
        logger
      );
      const menuService = new MenuService(new MenuRepository(ctx.db), logger);
      const orderService = new OrderService(new OrderRepository(ctx.db), logger);
      const authService = new AuthService(ctx.db, logger);
      const licenseBefore = ctx.db.select().from(schema.licenses).all();

      cafeService.saveProfile({
        name: 'Wipe Test Café',
        address: '100 Test Road',
        phone: '123456'
      });
      cafeService.updateSettingsBatch({
        items: [{ key: 'business.date_format', value: 'YYYY-MM-DD', category: 'business' }]
      });
      authService.setupOwner({
        username: 'wipeowner',
        fullName: 'Wipe Owner',
        password: 'valid-password'
      });
      const category = menuService.saveCategory({ name: 'Wipe Test Category' });
      const product = menuService.saveProduct({
        categoryId: category.id,
        name: 'Wipe Test Product',
        pricePaise: 100
      });
      orderService.saveOrder({
        orderType: 'takeaway',
        items: [{ productId: product.id, quantity: 1 }]
      });

      wipeBusinessData(ctx.db);

      expect(new CafeRepository(ctx.db).getActiveCafe().isInitialized).toBe(false);
      expect(new CafeRepository(ctx.db).getActiveCafe().name).toBe('');
      expect(
        new SettingsRepository(ctx.db)
          .getAll()
          .find((setting) => setting.key === 'business.date_format')?.value
      ).toBe('DD/MM/YYYY');
      expect(authService.getSessionState().hasUsers).toBe(false);
      expect(ctx.db.select().from(schema.categories).all()).toHaveLength(0);
      expect(ctx.db.select().from(schema.products).all()).toHaveLength(0);
      expect(ctx.db.select().from(schema.orders).all()).toHaveLength(0);
      expect(ctx.db.select().from(schema.orderItems).all()).toHaveLength(0);
      expect(ctx.db.select().from(schema.auditLogs).all()).toHaveLength(0);
      expect(ctx.db.select().from(schema.expenseCategories).all()).toHaveLength(6);
      expect(ctx.db.select().from(schema.roles).all()).toHaveLength(2);
      expect(ctx.db.select().from(schema.permissions).all().length).toBeGreaterThan(0);
      expect(ctx.db.select().from(schema.licenses).all()).toEqual(licenseBefore);
      expect(ctx.sqlite.pragma('foreign_key_check')).toHaveLength(0);
    } finally {
      ctx.close();
    }
  });

  it('enforces domain setting rules and records structured logs', () => {
    const { dbPath, logDir } = createTempWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const service = new CafeService(
        new CafeRepository(ctx.db),
        new SettingsRepository(ctx.db),
        logger
      );

      expect(() =>
        service.updateSettingsBatch({
          items: [{ key: 'receipt.paper_width_mm', value: '120', category: 'receipt' }]
        })
      ).toThrow(DomainValidationError);

      expect(() =>
        service.updateSettingsBatch({
          items: [{ key: 'tax.default_rate_bps', value: '9000', category: 'tax' }]
        })
      ).toThrow(DomainValidationError);

      logger.error('TestScope', 'Sample error entry', { code: 'E_SAMPLE' });
      const logs = logger.getRecent(10);
      expect(logs.some((l) => l.scope === 'TestScope' && l.level === 'error')).toBe(true);
    } finally {
      ctx.close();
    }
  });
});
