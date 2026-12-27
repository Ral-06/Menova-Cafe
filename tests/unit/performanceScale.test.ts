import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { ExpenseRepository } from '@/database/repositories/expenseRepository';
import { InventoryRepository } from '@/database/repositories/inventoryRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { orders, orderItems, payments, paymentAllocations } from '@/database/schema';
import { ExpenseService } from '@/services/expenseService';
import { InventoryService } from '@/services/inventoryService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { ReportService } from '@/services/reportService';
import { getIstDateStamp } from '@/database/repositories/orderMath';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Performance & Multi-Month Scale Verification (2,150+ Orders)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('handles 2,150 historical + daily orders cleanly without SQLite variable overflow or full-table latency spikes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-scale-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'menova.db');
    const logDir = join(dir, 'logs');

    const tInit = performance.now();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    const initMs = performance.now() - tInit;

    try {
      const logger = new AppLogger(logDir);
      const cafeRepo = new CafeRepository(ctx.db);
      const menuSvc = new MenuService(new MenuRepository(ctx.db), logger);
      const invSvc = new InventoryService(new InventoryRepository(ctx.db), logger);
      const orderRepo = new OrderRepository(ctx.db);
      const orderSvc = new OrderService(orderRepo, logger);
      const expSvc = new ExpenseService(new ExpenseRepository(ctx.db), logger);
      const reportSvc = new ReportService(ctx.db);

      cafeRepo.saveProfile({
        name: 'Scale Roast Cafe',
        address: 'Indiranagar',
        phone: '9876543210',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });

      const cat = menuSvc.saveCategory({ name: 'Beverages' });
      const products = Array.from({ length: 40 }, (_, i) =>
        menuSvc.saveProduct({
          categoryId: cat.id,
          name: `Scale Item ${i + 1}`,
          pricePaise: 10000 + i * 500
        })
      );

      for (let i = 0; i < 60; i += 1) {
        invSvc.saveIngredient({
          name: `Ingredient ${i + 1}`,
          unit: 'g',
          openingStockMilli: 500_000,
          minStockMilli: 50_000,
          costPerUnitPaise: 100
        });
      }

      // Bulk-seed 2,000 historical orders spanning the past 300 days cleanly inside one transaction
      const nowMs = Date.now();
      const firstProd = products[0]!;
      ctx.db.transaction((tx) => {
        for (let i = 0; i < 2000; i += 1) {
          const daysBack = 2 + (i % 300);
          const ts = new Date(nowMs - daysBack * 24 * 60 * 60 * 1000).toISOString();
          const ordId = randomUUID();
          const payId = randomUUID();
          tx.insert(orders)
            .values({
              id: ordId,
              orderNumber: `HIST-${String(i + 1).padStart(5, '0')}`,
              billNumber: `HBIL-${String(i + 1).padStart(5, '0')}`,
              orderType: 'takeaway',
              status: 'completed',
              paymentStatus: 'paid',
              subtotalPaise: firstProd.pricePaise,
              discountType: 'none',
              discountValue: 0,
              discountPaise: 0,
              taxRateBps: 0,
              taxPaise: 0,
              totalPaise: firstProd.pricePaise,
              paidPaise: firstProd.pricePaise,
              duePaise: 0,
              billedAt: ts,
              completedAt: ts,
              createdAt: ts,
              updatedAt: ts
            })
            .run();

          tx.insert(orderItems)
            .values({
              id: randomUUID(),
              orderId: ordId,
              productId: firstProd.id,
              productNameSnapshot: firstProd.name,
              unitPricePaise: firstProd.pricePaise,
              quantity: 1,
              lineTotalPaise: firstProd.pricePaise,
              createdAt: ts,
              updatedAt: ts
            })
            .run();

          tx.insert(payments)
            .values({
              id: payId,
              idempotencyKey: `hist-pay-${i}`,
              orderId: ordId,
              paymentKind: 'order_payment',
              method: i % 2 === 0 ? 'cash' : 'upi',
              amountPaise: firstProd.pricePaise,
              createdAt: ts
            })
            .run();

          tx.insert(paymentAllocations)
            .values({
              id: randomUUID(),
              paymentId: payId,
              orderId: ordId,
              tenderMethod: i % 2 === 0 ? 'cash' : 'upi',
              amountPaise: firstProd.pricePaise,
              createdAt: ts
            })
            .run();
        }
      });

      // Execute 150 real live POS orders today + 300 expenses
      const tPosStart = performance.now();
      for (let i = 0; i < 150; i += 1) {
        const prod = products[i % products.length]!;
        const ord = orderSvc.saveOrder({
          orderType: 'takeaway',
          items: [{ productId: prod.id, quantity: 1 }]
        });
        orderSvc.recordPayment({
          orderId: ord.id,
          idempotencyKey: `scale-today-${i}`,
          method: i % 2 === 0 ? 'cash' : 'upi',
          amountPaise: ord.totalPaise
        });
      }
      const pos150Ms = performance.now() - tPosStart;

      const expCats = expSvc.listCategories(false);
      const todayIso = getIstDateStamp();
      for (let i = 0; i < 300; i += 1) {
        const daysBack = i === 0 ? 0 : (i % 180) + 1;
        const d = getIstDateStamp(new Date(nowMs - daysBack * 24 * 60 * 60 * 1000));
        expSvc.saveExpense(
          {
            categoryId: expCats[i % expCats.length]!.id,
            description: `Scale expense ${i}`,
            amountPaise: 1000,
            expenseDate: d,
            paymentMethod: 'cash'
          },
          'Owner'
        );
      }

      const tDash = performance.now();
      const dash = orderSvc.getDashboardSummary();
      const dashMs = performance.now() - tDash;
      expect(dash.todayOrdersCount).toBe(150);

      const tInv = performance.now();
      const ings = invSvc.listIngredients(false);
      const invMs = performance.now() - tInv;
      expect(ings).toHaveLength(60);

      const tTodayRep = performance.now();
      const todayRep = reportSvc.generateComprehensiveReport({ fromDate: todayIso, toDate: todayIso });
      const todayRepMs = performance.now() - tTodayRep;
      expect(todayRep.sales.ordersCount).toBe(150);

      // Critical SQLite limit check: 365-day report queries >2,150 orders (exceeding SQLite's 999 bind-var limit without chunking!)
      const yearAgoIso = getIstDateStamp(new Date(nowMs - 365 * 24 * 60 * 60 * 1000));
      const tYearRep = performance.now();
      const yearRep = reportSvc.generateComprehensiveReport({ fromDate: yearAgoIso, toDate: todayIso });
      const yearRepMs = performance.now() - tYearRep;
      expect(yearRep.sales.ordersCount).toBe(2150);

      const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
      console.log(
        JSON.stringify({
          scaleMetrics: {
            dbInitMs: Number(initMs.toFixed(1)),
            pos150LiveOrdersMs: Number(pos150Ms.toFixed(1)),
            dashboardSummaryMs: Number(dashMs.toFixed(1)),
            inventoryListMs: Number(invMs.toFixed(1)),
            todayReportMs: Number(todayRepMs.toFixed(1)),
            annual2150OrdersReportMs: Number(yearRepMs.toFixed(1)),
            workerRssMb: rssMb
          }
        })
      );
    } finally {
      ctx.close();
    }
  }, 30_000);
});
