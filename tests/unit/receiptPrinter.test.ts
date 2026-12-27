import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { CustomerRepository } from '@/database/repositories/customerRepository';
import { KitchenRepository } from '@/database/repositories/kitchenRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { CustomerService } from '@/services/customerService';
import { KitchenService } from '@/services/kitchenService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { TableService } from '@/services/tableService';
import { TableRepository } from '@/database/repositories/tableRepository';
import { buildKitchenTicketHtml, buildOrderReceiptHtml } from '@/services/receiptPrinter';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Task 4: 58mm / 80mm Receipt & KOT Formatting Validation', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const d of tempDirs.splice(0)) {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('formats 58mm and 80mm receipts with items, quantities, subtotal, totals, payment method, date, bill/order numbers, long names, large orders & reprints', () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-print-'));
    tempDirs.push(dir);
    const ctx = initializeDatabase(join(dir, 'menova.db'), MIGRATIONS_DIR);

    try {
      const logger = new AppLogger(join(dir, 'logs'));
      const cafeRepo = new CafeRepository(ctx.db);
      const settingsRepo = new SettingsRepository(ctx.db);
      cafeRepo.saveProfile({
        name: 'Thermal Brew Co',
        address: 'MG Road',
        phone: '9876543210',
        gstin: '27AAAAA0000A1Z5',
        currencyCode: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata'
      });

      const menuSvc = new MenuService(new MenuRepository(ctx.db), logger);
      const custSvc = new CustomerService(new CustomerRepository(ctx.db), logger);
      const tableSvc = new TableService(new TableRepository(ctx.db), logger);
      const orderSvc = new OrderService(new OrderRepository(ctx.db), logger);
      const kitchenSvc = new KitchenService(new KitchenRepository(ctx.db), logger);

      const hall = tableSvc.saveHall({ name: 'Main Hall' });
      const table1 = tableSvc.saveTable({
        hallId: hall.id,
        tableNumber: 'T-01',
        name: 'Window',
        capacity: 4
      });

      const cat = menuSvc.saveCategory({ name: 'Bakery & Coffee' });
      const longItem = menuSvc.saveProduct({
        categoryId: cat.id,
        name: 'Single-Origin Ethiopian Pour Over With Caramelized Almond Crisp Topping Extra Shot',
        pricePaise: 32000
      });
      const shortItems = Array.from({ length: 24 }, (_, idx) =>
        menuSvc.saveProduct({
          categoryId: cat.id,
          name: `Cafe Item ${idx + 1}`,
          pricePaise: 5000
        })
      );
      const customer = custSvc.save({ name: 'Riya Sharma', phone: '9811112233' });

      // 1. Split Payment (Cash + UPI) with Discount & 25-item large order on 58mm
      const largeOrder = orderSvc.saveOrder({
        orderType: 'takeaway',
        customerId: customer.id,
        discountType: 'flat',
        discountValue: 5000,
        items: [
          { productId: longItem.id, quantity: 2 },
          ...shortItems.map((p) => ({ productId: p.id, quantity: 1 }))
        ]
      });
      const splitRes = orderSvc.recordPayment({
        orderId: largeOrder.id,
        idempotencyKey: 'print-split-1',
        method: 'split',
        amountPaise: largeOrder.totalPaise,
        referenceNumber: 'UTR998877',
        splitLegs: [
          { tenderMethod: 'cash', amountPaise: 50000 },
          { tenderMethod: 'upi', amountPaise: largeOrder.totalPaise - 50000 }
        ]
      });

      settingsRepo.upsertBatch([
        { key: 'receipt.paper_width_mm', value: '58', category: 'receipt' },
        { key: 'receipt.show_gstin', value: 'true', category: 'receipt' }
      ]);

      const cafe = cafeRepo.getActiveCafe();
      const settings58 = settingsRepo.getAll();
      const out58 = buildOrderReceiptHtml(splitRes.order, cafe, settings58, { isReprint: true });

      expect(out58.config.paperWidthMm).toBe(58);
      expect(out58.html).toContain('size: 58mm auto;');
      expect(out58.html).toContain('width: 52mm;');
      expect(out58.html).toContain('overflow-wrap: anywhere;');
      expect(out58.html).toContain('*** REPRINT ***');
      expect(out58.html).toContain(splitRes.order.billNumber!);
      expect(out58.html).toContain(splitRes.order.orderNumber);
      expect(out58.html).toContain('2x Single-Origin Ethiopian Pour Over');
      expect(out58.html).toContain('Cafe Item 24');
      expect(out58.html).toContain('Subtotal');
      expect(out58.html).toContain('Discount');
      expect(out58.html).toContain('TOTAL');
      expect(out58.html).toContain('Split (Cash INR 500.00 + UPI');
      expect(out58.html).toContain('Ref: UTR998877');

      // 2. Credit/Due Bill on 80mm (Dine-In with Table)
      const dueOrder = orderSvc.saveOrder({
        orderType: 'dine_in',
        tableId: table1.id,
        customerId: customer.id,
        confirmOrder: true,
        items: [{ productId: shortItems[0]!.id, quantity: 3 }]
      });
      settingsRepo.upsertBatch([{ key: 'receipt.paper_width_mm', value: '80', category: 'receipt' }]);
      const out80 = buildOrderReceiptHtml(dueOrder, cafe, settingsRepo.getAll());
      expect(out80.config.paperWidthMm).toBe(80);
      expect(out80.html).toContain('size: 80mm auto;');
      expect(out80.html).toContain('width: 72mm;');
      expect(out80.html).toContain('Method: Credit / Due');
      expect(out80.html).toContain('DUE BALANCE');

      // 3. Kitchen KOT Reprint marker
      const ticket = kitchenSvc.getByOrder(dueOrder.id)[0]!;
      const reprinted = kitchenSvc.recordReprint(ticket.id);
      const kotHtml = buildKitchenTicketHtml(reprinted, cafe, settingsRepo.getAll());
      expect(kotHtml.html).toContain('*** REPRINT #1 ***');
      expect(kotHtml.html).toContain('3x Cafe Item 1');
    } finally {
      ctx.close();
    }
  });
});
