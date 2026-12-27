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
import { PurchaseRepository } from '@/database/repositories/purchaseRepository';
import { TableRepository } from '@/database/repositories/tableRepository';
import { orders, payments } from '@/database/schema';
import { BackupService } from '@/services/backupService';
import { DomainValidationError } from '@/services/cafeService';
import { CustomerService } from '@/services/customerService';
import { ExpenseService } from '@/services/expenseService';
import { InventoryService } from '@/services/inventoryService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { PurchaseService } from '@/services/purchaseService';
import { ReportService } from '@/services/reportService';
import { TableService } from '@/services/tableService';
import { eq } from 'drizzle-orm';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

function istDateOffset(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata'
  });
}

describe('Real-World Café Simulation: 30 Menu Items, 55 Orders, Stock Boundaries, Dues & Cross-Checked Reports', () => {
  const tempDirs: string[] = [];

  const createWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-sim-'));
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

  it('simulates a complete café operation with 30 menu items, 55 orders, exact stock boundaries, dues, expenses, reports, and backup/restore', async () => {
    const { dir, dbPath, backupDir, logDir } = createWorkspace();
    let ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    const logger = new AppLogger(logDir);

    const cafeRepo = new CafeRepository(ctx.db);
    cafeRepo.saveProfile({
      name: 'Roast & Saffron Café',
      address: '12 Residency Road',
      city: 'Bengaluru',
      phone: '+91 98450 11223',
      currencyCode: 'INR',
      currencySymbol: '₹',
      timezone: 'Asia/Kolkata'
    });

    const menuSvc = new MenuService(new MenuRepository(ctx.db), logger);
    const tableSvc = new TableService(new TableRepository(ctx.db), logger);
    const custSvc = new CustomerService(new CustomerRepository(ctx.db), logger);
    const orderRepo = new OrderRepository(ctx.db);
    const orderSvc = new OrderService(orderRepo, logger);
    const invSvc = new InventoryService(new InventoryRepository(ctx.db), logger);
    const purSvc = new PurchaseService(new PurchaseRepository(ctx.db), logger);
    const expSvc = new ExpenseService(new ExpenseRepository(ctx.db), logger);
    const reportSvc = new ReportService(ctx.db);
    const backupSvc = new BackupService(ctx, backupDir, logger, () => {
      ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
      return ctx;
    });

    try {
      // 1. Halls & Tables
      const mainHall = tableSvc.saveHall({ name: 'Main Hall' });
      const tables = [1, 2, 3, 4].map((n) =>
        tableSvc.saveTable({ hallId: mainHall.id, tableNumber: String(n), capacity: 4 })
      );

      // 2. Create 30 Menu Items across 4 Categories
      const catHot = menuSvc.saveCategory({ name: 'Hot Beverages', sortOrder: 1 });
      const catCold = menuSvc.saveCategory({ name: 'Cold Beverages', sortOrder: 2 });
      const catFood = menuSvc.saveCategory({ name: 'Bakery & Food', sortOrder: 3 });
      const catSnacks = menuSvc.saveCategory({ name: 'Snacks & Extras', sortOrder: 4 });

      const menuCatalogSpec: Array<[string, string, number]> = [
        [catHot.id, 'Espresso', 9000],
        [catHot.id, 'Americano', 11000],
        [catHot.id, 'Cappuccino', 15000],
        [catHot.id, 'Cafe Latte', 16000],
        [catHot.id, 'Flat White', 16000],
        [catHot.id, 'Mocha', 18000],
        [catHot.id, 'Filter Coffee', 7000],
        [catHot.id, 'Masala Chai', 5000],
        [catCold.id, 'Iced Americano', 13000],
        [catCold.id, 'Iced Latte', 17000],
        [catCold.id, 'Cold Coffee', 18000],
        [catCold.id, 'Classic Frappe', 21000],
        [catCold.id, 'Lemon Iced Tea', 12000],
        [catCold.id, 'Peach Iced Tea', 13000],
        [catCold.id, 'Belgian Chocolate Shake', 22000],
        [catFood.id, 'Butter Croissant', 14000],
        [catFood.id, 'Chocolate Muffin', 13000],
        [catFood.id, 'Grilled Veg Sandwich', 18000],
        [catFood.id, 'Paneer Tikka Sandwich', 22000],
        [catFood.id, 'Pesto Cheese Panini', 24000],
        [catFood.id, 'Classic Margherita Slice', 19000],
        [catFood.id, 'Alfredo Pasta', 29000],
        [catFood.id, 'Arrabbiata Pasta', 28000],
        [catFood.id, 'Brownie Fudge', 16000],
        [catSnacks.id, 'Salted Fries', 11000],
        [catSnacks.id, 'Peri Peri Fries', 13000],
        [catSnacks.id, 'Garlic Bread', 14000],
        [catSnacks.id, 'Cheese Nachos', 19000],
        [catSnacks.id, 'Banana Walnut Cake', 15000],
        [catSnacks.id, 'Bottled Water', 4000]
      ];
      expect(menuCatalogSpec).toHaveLength(30);
      const menuProducts = menuCatalogSpec.map(([categoryId, name, pricePaise]) =>
        menuSvc.saveProduct({ categoryId, name, pricePaise })
      );

      // 3. Ingredients covering exact boundary conditions: above min, at min, below min, zero stock
      const beans = invSvc.saveIngredient({
        name: 'Arabica Beans',
        unit: 'g',
        openingStockMilli: 2_000_000, // 2000g
        minStockMilli: 300_000,
        costPerUnitPaise: 150 // ₹1.50/g
      });
      const milk = invSvc.saveIngredient({
        name: 'Whole Milk',
        unit: 'ml',
        openingStockMilli: 20_000_000, // 20000ml
        minStockMilli: 1_000_000,
        costPerUnitPaise: 8 // ₹0.08/ml
      });
      const cocoa = invSvc.saveIngredient({
        name: 'Cocoa Powder',
        unit: 'g',
        openingStockMilli: 100_000, // 100g -> will hit exact minStock (100g)
        minStockMilli: 100_000,
        costPerUnitPaise: 120
      });
      const matcha = invSvc.saveIngredient({
        name: 'Matcha Tin',
        unit: 'g',
        openingStockMilli: 40_000, // already below minStock (50g)
        minStockMilli: 50_000,
        costPerUnitPaise: 500
      });
      const truffleOil = invSvc.saveIngredient({
        name: 'Truffle Drizzle',
        unit: 'ml',
        openingStockMilli: 0, // zero stock -> out of stock
        minStockMilli: 20_000,
        costPerUnitPaise: 400
      });

      // Recipes: Espresso (20g beans -> ₹30 COGS), Cappuccino (20g beans + 150ml milk -> ₹42 COGS), Paneer Sandwich + Truffle Drizzle test
      invSvc.saveRecipe({
        productId: menuProducts[0]!.id, // Espresso ₹90
        items: [{ ingredientId: beans.id, quantityMilli: 20_000 }]
      });
      invSvc.saveRecipe({
        productId: menuProducts[2]!.id, // Cappuccino ₹150
        items: [
          { ingredientId: beans.id, quantityMilli: 20_000 },
          { ingredientId: milk.id, quantityMilli: 150_000 }
        ]
      });
      invSvc.saveRecipe({
        productId: menuProducts[20]!.id, // Margherita Slice requires Truffle Drizzle (out of stock!)
        items: [{ ingredientId: truffleOil.id, quantityMilli: 10_000 }]
      });

      // Out-of-stock guard check: completing an order with 0-stock recipe fails cleanly
      const oosOrder = orderSvc.saveOrder({
        orderType: 'takeaway',
        confirmOrder: true,
        items: [{ productId: menuProducts[20]!.id, quantity: 1 }]
      });
      expect(() =>
        orderSvc.recordPayment({
          orderId: oosOrder.id,
          idempotencyKey: 'sim-oos-fail',
          method: 'cash',
          amountPaise: 19000
        })
      ).toThrow(/Insufficient stock/i);
      orderSvc.cancelOrder({ orderId: oosOrder.id, reason: 'Ingredient out of stock' });

      // Purchase from Supplier (+500g beans) & wastage on milk (-100ml)
      const supplier = purSvc.saveSupplier({ name: 'Coorg Roasters', phone: '9800112233' });
      const pur = purSvc.savePurchase({
        supplierId: supplier.id,
        purchaseDate: istDateOffset(0),
        items: [{ ingredientId: beans.id, quantityMilli: 500_000, unitCostPaise: 150 }]
      });
      purSvc.confirmPurchase(pur.id); // Beans now 2500g
      invSvc.adjustStock({
        ingredientId: milk.id,
        idempotencyKey: 'sim-waste-milk-1',
        movementType: 'wastage',
        quantityMilli: 100_000,
        reason: 'Morning milk spill'
      });

      // 4. Customers (Cash/UPI/Monthly Dues)
      const monthlyCust = custSvc.save({ name: 'Arjun Monthly', phone: '9911000001' });
      const partialCust = custSvc.save({ name: 'Meera Partial', phone: '9911000002' });
      const regularCust = custSvc.save({ name: 'Kabir Regular', phone: '9911000003' });

      // 5. Create 55 Orders across Today & Previous Days (testing date isolation!)
      // 5 historical orders from 2 days ago (must NOT appear in Today's Dashboard, MUST appear in Weekly/Monthly Reports)
      const twoDaysAgoIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      let histNetSales = 0;
      let histCash = 0;
      for (let i = 0; i < 5; i += 1) {
        const ord = orderSvc.saveOrder({
          orderType: 'takeaway',
          items: [{ productId: menuProducts[7]!.id, quantity: 2 }] // Masala Chai ₹50 * 2 = ₹100
        });
        const payRes = orderSvc.recordPayment({
          orderId: ord.id,
          idempotencyKey: `hist-pay-${i}`,
          method: 'cash',
          amountPaise: ord.totalPaise
        });
        // Backdate created_at/billed_at and payment created_at to 2 days ago in test DB
        ctx.db
          .update(orders)
          .set({ createdAt: twoDaysAgoIso, billedAt: twoDaysAgoIso, completedAt: twoDaysAgoIso })
          .where(eq(orders.id, ord.id))
          .run();
        if (payRes.payment) {
          ctx.db
            .update(payments)
            .set({ createdAt: twoDaysAgoIso })
            .where(eq(payments.id, payRes.payment.id))
            .run();
        }
        histNetSales += ord.totalPaise;
        histCash += ord.totalPaise;
      }

      // 50 Today Orders:
      // - 25 Espresso / Cappuccino / Fries Cash & UPI paid orders
      // - 10 Split (Cash + UPI) orders
      // - 5 Credit/Due + Partial orders for monthlyCust & partialCust
      // - 5 Dine-in Orders across tables
      // - 3 Cancelled orders (must be excluded from sales & AOV!)
      // - 2 Refunded orders (must be excluded from revenue & restore recipe stock!)
      let expectedTodayGross = 0;
      let expectedTodayDiscounts = 0;
      let expectedTodayNet = 0;
      let expectedTodayCount = 0;
      let expectedTodayCash = 0;
      let expectedTodayUpi = 0;
      let expectedTodayRefunds = 0;
      let expectedEspressoQty = 0;
      let expectedCappuccinoQty = 0;

      for (let i = 0; i < 40; i += 1) {
        const isEspresso = i % 2 === 0;
        const prod = isEspresso ? menuProducts[0]! : menuProducts[2]!;
        const qty = (i % 3) + 1;
        const useDiscount = i % 5 === 0;

        // First save with qty 1, then edit order to final qty before payment (tests cart modification!)
        const draft = orderSvc.saveOrder({
          orderType: i % 8 === 0 ? 'dine_in' : 'takeaway',
          tableId: i % 8 === 0 ? tables[i % 4]!.id : null,
          customerId: i % 10 === 0 ? regularCust.id : null,
          items: [{ productId: prod.id, quantity: 1 }]
        });
        const ord = orderSvc.saveOrder({
          orderId: draft.id,
          orderType: i % 8 === 0 ? 'dine_in' : 'takeaway',
          tableId: i % 8 === 0 ? tables[i % 4]!.id : null,
          customerId: i % 10 === 0 ? regularCust.id : null,
          discountType: useDiscount ? 'flat' : 'none',
          discountValue: useDiscount ? 1000 : 0, // ₹10 flat discount
          items: [{ productId: prod.id, quantity: qty }]
        });

        const payIdemp = `today-pay-${i}`;
        if (i < 10) {
          // Split Cash + UPI
          const cashPart = Math.floor(ord.totalPaise / 2);
          const upiPart = ord.totalPaise - cashPart;
          orderSvc.recordPayment({
            orderId: ord.id,
            idempotencyKey: payIdemp,
            method: 'split',
            amountPaise: ord.totalPaise,
            splitLegs: [
              { tenderMethod: 'cash', amountPaise: cashPart },
              { tenderMethod: 'upi', amountPaise: upiPart, referenceNumber: `UTR-SIM-${i}` }
            ]
          });
          // Replay exact idempotencyKey -> must deduplicate without double billing!
          const dup = orderSvc.recordPayment({
            orderId: ord.id,
            idempotencyKey: payIdemp,
            method: 'cash',
            amountPaise: ord.totalPaise
          });
          expect(dup.deduplicated).toBe(true);

          expectedTodayCash += cashPart;
          expectedTodayUpi += upiPart;
        } else if (i % 2 === 0) {
          orderSvc.recordPayment({
            orderId: ord.id,
            idempotencyKey: payIdemp,
            method: 'cash',
            amountPaise: ord.totalPaise
          });
          expectedTodayCash += ord.totalPaise;
        } else {
          orderSvc.recordPayment({
            orderId: ord.id,
            idempotencyKey: payIdemp,
            method: 'upi',
            amountPaise: ord.totalPaise,
            referenceNumber: `UPI-${i}`
          });
          expectedTodayUpi += ord.totalPaise;
        }

        expectedTodayGross += ord.subtotalPaise;
        expectedTodayDiscounts += ord.discountPaise;
        expectedTodayNet += ord.totalPaise;
        expectedTodayCount += 1;
        if (isEspresso) expectedEspressoQty += qty;
        else expectedCappuccinoQty += qty;
      }

      // 5 Credit / Partial Orders for monthlyCust & partialCust
      for (let i = 0; i < 5; i += 1) {
        const cust = i < 3 ? monthlyCust : partialCust;
        const ord = orderSvc.saveOrder({
          orderType: 'takeaway',
          customerId: cust.id,
          items: [{ productId: menuProducts[18]!.id, quantity: 1 }] // Paneer Sandwich ₹220
        });
        const paid = i === 0 ? 10000 : 0; // ₹100 partial on first, full due ₹220 on rest
        orderSvc.recordPayment({
          orderId: ord.id,
          idempotencyKey: `credit-ord-${i}`,
          method: 'cash',
          amountPaise: paid,
          allowCreditDue: true
        });
        expectedTodayGross += ord.subtotalPaise;
        expectedTodayNet += ord.totalPaise;
        expectedTodayCount += 1;
        expectedTodayCash += paid;
      }

      // Settle ₹300 of Arjun Monthly's ₹560 dues via UPI (leaves ₹260 Arjun + ₹440 Meera = ₹700 dues)
      custSvc.settleDue({
        customerId: monthlyCust.id,
        idempotencyKey: 'arjun-upi-settle-1',
        method: 'upi',
        amountPaise: 30000,
        referenceNumber: 'UTR-MONTH-1'
      });
      expectedTodayUpi += 30000;

      // 3 Cancelled Orders (excluded from sales & frees table)
      for (let i = 0; i < 3; i += 1) {
        const ord = orderSvc.saveOrder({
          orderType: 'dine_in',
          tableId: tables[0]!.id,
          confirmOrder: true,
          items: [{ productId: menuProducts[21]!.id, quantity: 1 }]
        });
        orderSvc.cancelOrder({ orderId: ord.id, reason: 'Guest left before prep' });
      }
      expect(tableSvc.listTables(false)[0]!.status).toBe('available');

      // 2 Refunded Orders (Espresso ₹90 each): deducts stock on pay, then restores stock on refund!
      const beansBeforeRefundOrders = invSvc
        .listIngredients(false)
        .find((i) => i.id === beans.id)!.currentStockMilli;
      for (let i = 0; i < 2; i += 1) {
        const ord = orderSvc.saveOrder({
          orderType: 'takeaway',
          items: [{ productId: menuProducts[0]!.id, quantity: 1 }]
        });
        orderSvc.recordPayment({
          orderId: ord.id,
          idempotencyKey: `refund-ord-pay-${i}`,
          method: 'cash',
          amountPaise: ord.totalPaise
        });
        expectedTodayCash += ord.totalPaise;
        orderSvc.refundOrder({
          orderId: ord.id,
          idempotencyKey: `refund-ord-rev-${i}`,
          method: 'cash',
          amountPaise: ord.totalPaise,
          reason: 'Customer changed mind'
        });
        expectedTodayCash -= ord.totalPaise;
        expectedTodayRefunds += ord.totalPaise;
      }
      const beansAfterRefundOrders = invSvc
        .listIngredients(false)
        .find((i) => i.id === beans.id)!.currentStockMilli;
      expect(beansAfterRefundOrders).toBe(beansBeforeRefundOrders);

      // 6. Expenses across 6 categories (including one backdated 2 days ago!)
      const expCats = expSvc.listCategories(false);
      const todayIso = istDateOffset(0);
      const expAmountsToday = [50000, 120000, 250000, 40000, 15000, 10000];
      expAmountsToday.forEach((amt, idx) => {
        expSvc.saveExpense(
          {
            categoryId: expCats[idx % expCats.length]!.id,
            description: `Operating expense #${idx + 1}`,
            amountPaise: amt,
            expenseDate: todayIso,
            paymentMethod: idx % 2 === 0 ? 'cash' : 'upi'
          },
          'Owner'
        );
      });
      const expectedTodayExpenses = expAmountsToday.reduce((a, b) => a + b, 0);
      // Historical expense from 2 days ago
      expSvc.saveExpense(
        {
          categoryId: expCats[0]!.id,
          description: 'Old Electricity Bill',
          amountPaise: 95000,
          expenseDate: istDateOffset(2),
          paymentMethod: 'bank_transfer'
        },
        'Owner'
      );

      // 7. Cross-Check Dashboard vs Exact Expected Calculations (strictly Today only!)
      const dash = orderSvc.getDashboardSummary();
      expect(dash.todayOrdersCount).toBe(expectedTodayCount); // 45 non-cancelled/non-refunded today orders (excluding 5 from 2 days ago, 3 cancelled, 2 refunded, 1 OOS)
      expect(dash.todayGrossSalesPaise).toBe(expectedTodayGross);
      expect(dash.todayNetSalesPaise).toBe(expectedTodayNet);
      expect(dash.todayAverageOrderPaise).toBe(Math.round(expectedTodayNet / expectedTodayCount));
      expect(dash.todayCashCollectedPaise).toBe(expectedTodayCash);
      expect(dash.todayUpiCollectedPaise).toBe(expectedTodayUpi);
      expect(dash.totalOutstandingDuesPaise).toBe(70000); // ₹700 remaining across Arjun & Meera
      expect(dash.todayExpensesPaise).toBe(expectedTodayExpenses); // excludes 95000 from 2 days ago!
      expect(dash.outOfStockIngredientsCount).toBe(1); // Truffle Drizzle (0 ml)
      expect(dash.lowStockIngredientsCount).toBe(3); // Cocoa (exact min 100g), Matcha (40g < 50g), Truffle (0)
      expect(dash.topSellingItems.length).toBeGreaterThanOrEqual(2);

      // Verify Exact Stock Math: Beans = 2000g opening + 500g purchase - 20g * (Espresso + Cappuccino qty)
      const finalBeans = invSvc.listIngredients(false).find((i) => i.id === beans.id)!;
      const expectedBeansRemaining =
        2_500_000 - (expectedEspressoQty + expectedCappuccinoQty) * 20_000;
      expect(finalBeans.currentStockMilli).toBe(expectedBeansRemaining);

      // 8. Cross-Check Reports (Daily vs 7-Day vs Exports)
      const todayReport = reportSvc.generateComprehensiveReport({
        fromDate: todayIso,
        toDate: todayIso
      });
      expect(todayReport.sales.ordersCount).toBe(expectedTodayCount);
      expect(todayReport.sales.grossSalesPaise).toBe(expectedTodayGross);
      expect(todayReport.sales.discountsPaise).toBe(expectedTodayDiscounts);
      expect(todayReport.sales.netSalesPaise).toBe(expectedTodayNet);
      expect(todayReport.collections.refundsPaise).toBe(expectedTodayRefunds);
      expect(todayReport.expenses.totalExpensesPaise).toBe(expectedTodayExpenses);

      const weekReport = reportSvc.generateComprehensiveReport({
        fromDate: istDateOffset(6),
        toDate: todayIso
      });
      expect(weekReport.sales.ordersCount).toBe(expectedTodayCount + 5);
      expect(weekReport.sales.netSalesPaise).toBe(expectedTodayNet + histNetSales);
      // Reports track gross tender receipts separately from refunds and netCollectedPaise
      expect(weekReport.collections.cashCollectedPaise).toBe(
        expectedTodayCash + expectedTodayRefunds + histCash
      );
      expect(weekReport.collections.refundsPaise).toBe(expectedTodayRefunds);
      expect(weekReport.collections.netCollectedPaise).toBe(
        expectedTodayCash + expectedTodayUpi + histCash
      );
      expect(weekReport.expenses.totalExpensesPaise).toBe(expectedTodayExpenses + 95000);

      const csvPath = join(dir, 'sim-products.csv');
      reportSvc.exportCsvToFile({ fromDate: todayIso, toDate: todayIso }, 'products', csvPath);
      expect(readFileSync(csvPath, 'utf8')).toContain('Espresso');

      const pdfPath = join(dir, 'sim-report.pdf');
      await reportSvc.exportPdfToFile(
        { fromDate: istDateOffset(6), toDate: todayIso },
        cafeRepo.getActiveCafe(),
        pdfPath
      );
      expect(existsSync(pdfPath)).toBe(true);
      expect(readFileSync(pdfPath).subarray(0, 5).toString('ascii')).toBe('%PDF-');

      // 9. Database Foreign-Key & Integrity Verification + Backup/Restore Verification
      expect(String(ctx.sqlite.pragma('integrity_check(1)', { simple: true })).toLowerCase()).toBe(
        'ok'
      );
      expect(ctx.sqlite.pragma('foreign_key_check')).toEqual([]);

      const backup = await backupSvc.createBackup('manual');
      expect(backup.integrityOk && backup.foreignKeysOk && backup.schemaCompatible).toBe(true);

      // Mutate cafe name, restore backup, verify original name & all 50+ orders remain intact
      cafeRepo.saveProfile({
        name: 'Corrupted Post Backup Name',
        address: 'Temp',
        phone: '9000000000',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });
      await backupSvc.restoreBackup(backup.filePath);
      expect(new CafeRepository(ctx.db).getActiveCafe().name).toBe('Roast & Saffron Café');
      expect(new OrderRepository(ctx.db).getDashboardSummary().todayNetSalesPaise).toBe(
        expectedTodayNet
      );
    } finally {
      ctx.close();
    }
  }, 30_000);

  it('never labels sales revenue as profit in reports when no orders have tracked recipe costs', () => {
    const { dbPath, logDir } = createWorkspace();
    const ctx = initializeDatabase(dbPath, MIGRATIONS_DIR);
    try {
      const logger = new AppLogger(logDir);
      const menuSvc = new MenuService(new MenuRepository(ctx.db), logger);
      const orderSvc = new OrderService(new OrderRepository(ctx.db), logger);
      const reportSvc = new ReportService(ctx.db);

      const cat = menuSvc.saveCategory({ name: 'Bakery' });
      const cake = menuSvc.saveProduct({ categoryId: cat.id, name: 'Plum Cake', pricePaise: 15000 });
      const ord = orderSvc.saveOrder({
        orderType: 'takeaway',
        items: [{ productId: cake.id, quantity: 2 }]
      });
      orderSvc.recordPayment({
        orderId: ord.id,
        idempotencyKey: 'uncosted-pay-1',
        method: 'cash',
        amountPaise: 30000
      });

      const todayIso = istDateOffset(0);
      const rep = reportSvc.generateComprehensiveReport({ fromDate: todayIso, toDate: todayIso });
      expect(rep.sales.netSalesPaise).toBe(30000);
      expect(rep.profitability.ordersWithRecipeCostCount).toBe(0);
      expect(rep.profitability.estimatedGrossProfitPaise).toBeNull();
      expect(rep.profitability.estimatedNetOperatingProfitPaise).toBeNull();
    } finally {
      ctx.close();
    }
  }, 30_000);
});
