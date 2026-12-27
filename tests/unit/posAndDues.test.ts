import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { CustomerRepository } from '@/database/repositories/customerRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { TableRepository } from '@/database/repositories/tableRepository';
import { CafeService, DomainValidationError } from '@/services/cafeService';
import { CustomerService } from '@/services/customerService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { TableService } from '@/services/tableService';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Phase 2: Menu, Tables, Orders, Payments & Customer Dues', () => {
  const tempDirs: string[] = [];

  const createWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-p2-'));
    tempDirs.push(dir);
    const ctx = initializeDatabase(join(dir, 'data', 'menova.db'), MIGRATIONS_DIR);
    const logger = new AppLogger(join(dir, 'logs'));
    return {
      ctx,
      cafeService: new CafeService(
        new CafeRepository(ctx.db),
        new SettingsRepository(ctx.db),
        logger
      ),
      menuService: new MenuService(new MenuRepository(ctx.db), logger),
      tableService: new TableService(new TableRepository(ctx.db), logger),
      customerService: new CustomerService(new CustomerRepository(ctx.db), logger),
      orderService: new OrderService(new OrderRepository(ctx.db), logger)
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

  it('creates menu categories/products/variants and preserves archived products in historical orders', () => {
    const { ctx, menuService, orderService } = createWorkspace();
    try {
      const cat = menuService.saveCategory({ name: 'Coffee', sortOrder: 1 });
      const prod = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Espresso',
        pricePaise: 9000,
        variants: [
          { name: 'Single', pricePaise: 9000, isDefault: true },
          { name: 'Double', pricePaise: 14000, isDefault: false }
        ]
      });

      expect(prod.variants).toHaveLength(2);
      const doubleVariant = prod.variants.find((v) => v.name === 'Double')!;

      const order = orderService.saveOrder({
        orderType: 'takeaway',
        items: [{ productId: prod.id, variantId: doubleVariant.id, quantity: 2 }]
      });
      expect(order.totalPaise).toBe(28000);

      orderService.recordPayment({
        orderId: order.id,
        idempotencyKey: 'pay-espresso-1',
        method: 'cash',
        amountPaise: 28000
      });

      // Archive product after billing
      menuService.archiveProduct(prod.id, false);
      expect(menuService.listProducts(false)).toHaveLength(0);
      expect(menuService.listProducts(true)).toHaveLength(1);

      // Historical order keeps product/variant snapshots cleanly
      const fetched = orderService.getOrderById(order.id);
      expect(fetched.items[0]?.productNameSnapshot).toBe('Espresso');
      expect(fetched.items[0]?.variantNameSnapshot).toBe('Double');
      expect(fetched.items[0]?.lineTotalPaise).toBe(28000);
    } finally {
      ctx.close();
    }
  });

  it('handles halls, tables, occupancy, table transfer, table merge, and prevents deleting occupied tables', () => {
    const { ctx, menuService, tableService, orderService } = createWorkspace();
    try {
      const cat = menuService.saveCategory({ name: 'Snacks' });
      const samosa = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Masala Samosa',
        pricePaise: 4000
      });
      const tea = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Masala Chai',
        pricePaise: 3000
      });

      const hall = tableService.saveHall({ name: 'Main Hall' });
      const t1 = tableService.saveTable({ hallId: hall.id, tableNumber: '1', capacity: 4 });
      const t2 = tableService.saveTable({ hallId: hall.id, tableNumber: '2', capacity: 2 });
      const t3 = tableService.saveTable({ hallId: hall.id, tableNumber: '3', capacity: 6 });

      // Start dine-in order on Table 1
      const ord1 = orderService.saveOrder({
        orderType: 'dine_in',
        tableId: t1.id,
        items: [{ productId: samosa.id, quantity: 2 }]
      });
      expect(ord1.totalPaise).toBe(8000);

      let tables = tableService.listTables();
      expect(tables.find((t) => t.id === t1.id)?.status).toBe('occupied');

      // Occupied table cannot be archived
      expect(() => tableService.archiveTable(t1.id)).toThrow(DomainValidationError);

      // Transfer Table 1 -> Table 2
      const transferred = orderService.transferTable(ord1.id, t2.id);
      expect(transferred.tableId).toBe(t2.id);
      tables = tableService.listTables();
      expect(tables.find((t) => t.id === t1.id)?.status).toBe('available');
      expect(tables.find((t) => t.id === t2.id)?.status).toBe('occupied');

      // Start another order on Table 3, then merge Table 3 into Table 2
      const ord3 = orderService.saveOrder({
        orderType: 'dine_in',
        tableId: t3.id,
        items: [{ productId: tea.id, quantity: 3 }]
      });
      const merged = orderService.mergeTables(ord3.id, ord1.id);
      expect(merged.totalPaise).toBe(8000 + 9000);
      expect(merged.items).toHaveLength(2);

      tables = tableService.listTables();
      expect(tables.find((t) => t.id === t3.id)?.status).toBe('available');
      expect(orderService.getOrderById(ord3.id).status).toBe('cancelled');

      // Pay and complete Table 2 order -> Table 2 automatically frees
      orderService.recordPayment({
        orderId: ord1.id,
        idempotencyKey: 'pay-merged-t2',
        method: 'upi',
        amountPaise: 17000,
        referenceNumber: 'UTR-9988'
      });
      tables = tableService.listTables();
      expect(tables.find((t) => t.id === t2.id)?.status).toBe('available');
    } finally {
      ctx.close();
    }
  });

  it('calculates discounts and optional tax in integer paise and enforces payment idempotency', () => {
    const { ctx, cafeService, menuService, orderService } = createWorkspace();
    try {
      cafeService.updateSettingsBatch({
        items: [
          { key: 'tax.enabled', value: 'true', category: 'tax' },
          { key: 'tax.default_rate_bps', value: '500', category: 'tax' } // 5.00%
        ]
      });

      const cat = menuService.saveCategory({ name: 'Bakery' });
      const cake = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Walnut Brownie',
        pricePaise: 10000 // ₹100.00
      });

      // 2 × ₹100 = ₹200.00, 10% discount = ₹20.00, taxable = ₹180.00, 5% tax = ₹9.00, total = ₹189.00
      const order = orderService.saveOrder({
        orderType: 'takeaway',
        discountType: 'percent',
        discountValue: 1000,
        items: [{ productId: cake.id, quantity: 2 }]
      });

      expect(order.subtotalPaise).toBe(20000);
      expect(order.discountPaise).toBe(2000);
      expect(order.taxPaise).toBe(900);
      expect(order.totalPaise).toBe(18900);

      // Split payment: ₹100 Cash + ₹89 UPI
      const pay1 = orderService.recordPayment({
        orderId: order.id,
        idempotencyKey: 'split-key-001',
        method: 'split',
        amountPaise: 18900,
        splitLegs: [
          { tenderMethod: 'cash', amountPaise: 10000 },
          { tenderMethod: 'upi', amountPaise: 8900, referenceNumber: 'UTR-SPLIT-1' }
        ]
      });

      expect(pay1.deduplicated).toBe(false);
      expect(pay1.order.paymentStatus).toBe('paid');

      // Duplicate submission with same idempotencyKey must NOT double charge
      const payDup = orderService.recordPayment({
        orderId: order.id,
        idempotencyKey: 'split-key-001',
        method: 'split',
        amountPaise: 18900,
        splitLegs: [
          { tenderMethod: 'cash', amountPaise: 10000 },
          { tenderMethod: 'upi', amountPaise: 8900 }
        ]
      });
      expect(payDup.deduplicated).toBe(true);
      expect(payDup.order.payments).toHaveLength(1);

      const summary = orderService.getDashboardSummary();
      expect(summary.todayNetSalesPaise).toBe(18900);
      expect(summary.todayCashCollectedPaise).toBe(10000);
      expect(summary.todayUpiCollectedPaise).toBe(8900);
    } finally {
      ctx.close();
    }
  });

  it('tracks partial payments, credit dues, split settlements, and refunds on auditable customer ledger', () => {
    const { ctx, menuService, customerService, orderService } = createWorkspace();
    try {
      const cat = menuService.saveCategory({ name: 'Beverages' });
      const coldCoffee = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Cold Coffee',
        pricePaise: 15000 // ₹150
      });

      const cust = customerService.save({
        name: 'Ananya Verma',
        phone: '+91 98111 22334'
      });

      // Walk-in without customer cannot take partial/credit due
      const walkIn = orderService.saveOrder({
        orderType: 'takeaway',
        items: [{ productId: coldCoffee.id, quantity: 2 }]
      });
      expect(() =>
        orderService.recordPayment({
          orderId: walkIn.id,
          idempotencyKey: 'walkin-partial-fail',
          method: 'cash',
          amountPaise: 10000,
          allowCreditDue: true
        })
      ).toThrow(DomainValidationError);

      // Customer Order #1: ₹300, partial payment ₹100 Cash -> ₹200 due
      const custOrder1 = orderService.saveOrder({
        orderType: 'takeaway',
        customerId: cust.id,
        items: [{ productId: coldCoffee.id, quantity: 2 }]
      });
      const res1 = orderService.recordPayment({
        orderId: custOrder1.id,
        idempotencyKey: 'cust-order-1-partial',
        method: 'cash',
        amountPaise: 10000,
        allowCreditDue: true
      });
      expect(res1.order.paymentStatus).toBe('partial');
      expect(res1.order.duePaise).toBe(20000);

      // Customer Order #2: ₹150 full credit/due -> ₹150 due
      const custOrder2 = orderService.saveOrder({
        orderType: 'takeaway',
        customerId: cust.id,
        items: [{ productId: coldCoffee.id, quantity: 1 }]
      });
      const res2 = orderService.recordPayment({
        orderId: custOrder2.id,
        idempotencyKey: 'cust-order-2-credit',
        method: 'cash',
        amountPaise: 0,
        allowCreditDue: true
      });
      expect(res2.order.paymentStatus).toBe('unpaid');
      expect(res2.order.duePaise).toBe(15000);

      let ledger = customerService.getLedger(cust.id);
      expect(ledger.customer.totalPurchasedPaise).toBe(45000);
      expect(ledger.customer.totalPaidPaise).toBe(10000);
      expect(ledger.customer.outstandingBalancePaise).toBe(35000);

      // Overpayment must fail
      expect(() =>
        customerService.settleDue({
          customerId: cust.id,
          idempotencyKey: 'overpay-fail',
          method: 'cash',
          amountPaise: 40000
        })
      ).toThrow(DomainValidationError);

      // Split due settlement of ₹250 (₹150 Cash + ₹100 UPI) -> FIFO settles Order #1 (₹200) and ₹50 of Order #2
      customerService.settleDue({
        customerId: cust.id,
        idempotencyKey: 'settle-split-250',
        method: 'split',
        amountPaise: 25000,
        splitLegs: [
          { tenderMethod: 'cash', amountPaise: 15000 },
          { tenderMethod: 'upi', amountPaise: 10000, referenceNumber: 'UTR-DUE-1' }
        ]
      });

      ledger = customerService.getLedger(cust.id);
      expect(ledger.customer.outstandingBalancePaise).toBe(10000);
      expect(orderService.getOrderById(custOrder1.id).paymentStatus).toBe('paid');
      expect(orderService.getOrderById(custOrder2.id).duePaise).toBe(10000);

      // Refund Order #1 (₹300 paid total across initial + FIFO settlement)
      const refunded = orderService.refundOrder({
        orderId: custOrder1.id,
        idempotencyKey: 'refund-ord-1',
        method: 'cash',
        amountPaise: 30000,
        reason: 'Customer complaint'
      });
      expect(refunded.order.paymentStatus).toBe('refunded');
      expect(refunded.order.status).toBe('cancelled');

      ledger = customerService.getLedger(cust.id);
      expect(ledger.customer.outstandingBalancePaise).toBe(10000);
    } finally {
      ctx.close();
    }
  });
});
