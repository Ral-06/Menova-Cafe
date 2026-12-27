import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/database/client';
import { KitchenRepository } from '@/database/repositories/kitchenRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { TableRepository } from '@/database/repositories/tableRepository';
import { DomainValidationError } from '@/services/cafeService';
import { KitchenService } from '@/services/kitchenService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { TableService } from '@/services/tableService';

const MIGRATIONS_DIR = resolve(process.cwd(), 'src/database/migrations');

describe('Phase 3: Kitchen Order Tickets (KOT), Status Transitions & Duplicate Prevention', () => {
  const tempDirs: string[] = [];

  const createWorkspace = () => {
    const dir = mkdtempSync(join(tmpdir(), 'menova-p3-'));
    tempDirs.push(dir);
    const ctx = initializeDatabase(join(dir, 'data', 'menova.db'), MIGRATIONS_DIR);
    const logger = new AppLogger(join(dir, 'logs'));
    return {
      ctx,
      menuService: new MenuService(new MenuRepository(ctx.db), logger),
      tableService: new TableService(new TableRepository(ctx.db), logger),
      orderService: new OrderService(new OrderRepository(ctx.db), logger),
      kitchenService: new KitchenService(new KitchenRepository(ctx.db), logger)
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

  it('auto-creates KOT on confirmed order without completing the order and prevents duplicate tickets', () => {
    const { ctx, menuService, tableService, orderService, kitchenService } = createWorkspace();
    try {
      const cat = menuService.saveCategory({ name: 'Coffee' });
      const latte = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Caffe Latte',
        pricePaise: 14000
      });
      const bun = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Cinnamon Bun',
        pricePaise: 9000
      });

      const hall = tableService.saveHall({ name: 'Main' });
      const t1 = tableService.saveTable({ hallId: hall.id, tableNumber: '1', capacity: 4 });

      const order = orderService.saveOrder({
        orderType: 'dine_in',
        tableId: t1.id,
        confirmOrder: true,
        items: [{ productId: latte.id, quantity: 2, notes: 'Oat milk' }]
      });

      // Rule: creating a KOT must NOT mark the order completed
      expect(order.status).toBe('confirmed');

      let tickets = kitchenService.getByOrder(order.id);
      expect(tickets).toHaveLength(1);
      expect(tickets[0]?.status).toBe('pending');
      expect(tickets[0]?.items[0]?.quantity).toBe(2);
      expect(tickets[0]?.items[0]?.instructions).toBe('Oat milk');

      // Re-saving order without item changes must NOT create a duplicate KOT
      orderService.saveOrder({
        orderId: order.id,
        orderType: 'dine_in',
        tableId: t1.id,
        notes: 'VIP table',
        confirmOrder: true,
        items: [{ productId: latte.id, quantity: 2, notes: 'Oat milk' }]
      });
      tickets = kitchenService.getByOrder(order.id);
      expect(tickets).toHaveLength(1);

      // Explicit manual createTicket without new items must also deduplicate
      const dupAttempt = kitchenService.createTicket({
        orderId: order.id,
        idempotencyKey: 'manual-dup-1'
      });
      expect(dupAttempt.deduplicated).toBe(true);
      expect(dupAttempt.ticket).toBeNull();
      expect(kitchenService.getByOrder(order.id)).toHaveLength(1);

      // Adding 1 more Latte + 1 Cinnamon Bun generates a delta KOT ONLY for the new quantities
      orderService.saveOrder({
        orderId: order.id,
        orderType: 'dine_in',
        tableId: t1.id,
        confirmOrder: true,
        items: [
          { productId: latte.id, quantity: 3, notes: 'Oat milk' },
          { productId: bun.id, quantity: 1, notes: '' }
        ]
      });

      tickets = kitchenService.getByOrder(order.id);
      expect(tickets).toHaveLength(2);
      expect(tickets[1]?.items).toHaveLength(2);
      expect(tickets[1]?.items.find((i) => i.productId === latte.id)?.quantity).toBe(1);
      expect(tickets[1]?.items.find((i) => i.productId === bun.id)?.quantity).toBe(1);

      // Duplicate idempotencyKey test on manual createTicket
      const draftOrder = orderService.saveOrder({
        orderType: 'takeaway',
        confirmOrder: false,
        items: [{ productId: bun.id, quantity: 1 }]
      });
      expect(kitchenService.getByOrder(draftOrder.id)).toHaveLength(0);
      orderService.updateStatus(draftOrder.id, 'confirmed');
      expect(kitchenService.getByOrder(draftOrder.id)).toHaveLength(1);

      const firstKotId = tickets[0]!.idempotencyKey;
      const replay = kitchenService.createTicket({
        orderId: order.id,
        idempotencyKey: firstKotId
      });
      expect(replay.deduplicated).toBe(true);
      expect(replay.ticket?.id).toBe(tickets[0]!.id);
    } finally {
      ctx.close();
    }
  });

  it('enforces valid KOT status transitions, syncs order status, and updates table tracking across transfers/merges', () => {
    const { ctx, menuService, tableService, orderService, kitchenService } = createWorkspace();
    try {
      const cat = menuService.saveCategory({ name: 'Tea' });
      const chai = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Assam Chai',
        pricePaise: 5000
      });

      const hall = tableService.saveHall({ name: 'Patio' });
      const t1 = tableService.saveTable({ hallId: hall.id, tableNumber: 'P1', capacity: 2 });
      const t2 = tableService.saveTable({ hallId: hall.id, tableNumber: 'P2', capacity: 4 });

      const order = orderService.saveOrder({
        orderType: 'dine_in',
        tableId: t1.id,
        confirmOrder: true,
        items: [{ productId: chai.id, quantity: 2 }]
      });

      const kot = kitchenService.getByOrder(order.id)[0]!;

      // Invalid transition: pending -> ready (must go through preparing)
      expect(() =>
        kitchenService.updateStatus({ ticketId: kot.id, nextStatus: 'ready' })
      ).toThrow(DomainValidationError);

      // Valid: pending -> preparing syncs order to 'preparing'
      const prep = kitchenService.updateStatus({ ticketId: kot.id, nextStatus: 'preparing' });
      expect(prep.status).toBe('preparing');
      expect(orderService.getOrderById(order.id).status).toBe('preparing');

      // Invalid backwards transition: preparing -> pending
      expect(() =>
        kitchenService.updateStatus({ ticketId: kot.id, nextStatus: 'pending' })
      ).toThrow(DomainValidationError);

      // Transfer table while preparing -> KOT table updates cleanly
      orderService.transferTable(order.id, t2.id);
      const t2Tickets = kitchenService.listTickets({ status: 'active_queue', tableId: t2.id });
      expect(t2Tickets).toHaveLength(1);
      expect(t2Tickets[0]?.tableLabelSnapshot).toContain('TP2');

      // Valid: preparing -> ready -> served syncs order to 'ready' -> 'served' (never auto-completes)
      kitchenService.updateStatus({ ticketId: kot.id, nextStatus: 'ready' });
      expect(orderService.getOrderById(order.id).status).toBe('ready');

      const served = kitchenService.updateStatus({ ticketId: kot.id, nextStatus: 'served' });
      expect(served.status).toBe('served');
      expect(orderService.getOrderById(order.id).status).toBe('served');

      // Served ticket cannot be cancelled
      expect(() =>
        kitchenService.cancelTicket({ ticketId: kot.id, reason: 'Too late' })
      ).toThrow(DomainValidationError);

      // Appears in history queue
      const history = kitchenService.listTickets({ status: 'history' });
      expect(history.some((t) => t.id === kot.id)).toBe(true);
    } finally {
      ctx.close();
    }
  });

  it('supports KOT item cancellation, order recalculation, ticket cancellation, and reprint tracking', () => {
    const { ctx, menuService, tableService, orderService, kitchenService } = createWorkspace();
    try {
      const cat = menuService.saveCategory({ name: 'Bakery' });
      const muffin = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Blueberry Muffin',
        pricePaise: 12000
      });
      const espresso = menuService.saveProduct({
        categoryId: cat.id,
        name: 'Espresso',
        pricePaise: 8000
      });

      const hall = tableService.saveHall({ name: 'Inside' });
      const t1 = tableService.saveTable({ hallId: hall.id, tableNumber: 'A1', capacity: 4 });

      const order = orderService.saveOrder({
        orderType: 'dine_in',
        tableId: t1.id,
        confirmOrder: true,
        items: [
          { productId: muffin.id, quantity: 1 },
          { productId: espresso.id, quantity: 1 }
        ]
      });
      expect(order.totalPaise).toBe(20000);

      const kot = kitchenService.getByOrder(order.id)[0]!;
      const muffinTicketItem = kot.items.find((i) => i.productId === muffin.id)!;
      const espressoTicketItem = kot.items.find((i) => i.productId === espresso.id)!;

      // Reprint increments reprintCount
      const reprinted = kitchenService.recordReprint(kot.id);
      expect(reprinted.reprintCount).toBe(1);

      // Cancel muffin item in kitchen -> order recalculates to ₹80.00
      const itemCancelRes = kitchenService.cancelTicketItem({
        ticketId: kot.id,
        ticketItemId: muffinTicketItem.id,
        reason: 'Sold out'
      });
      expect(itemCancelRes.orderUpdated).toBe(true);
      expect(itemCancelRes.ticket.status).toBe('pending');
      expect(orderService.getOrderById(order.id).totalPaise).toBe(8000);

      // Cancel last remaining item (espresso) -> ticket cancels AND unpaid order cancels & frees table
      const lastCancelRes = kitchenService.cancelTicketItem({
        ticketId: kot.id,
        ticketItemId: espressoTicketItem.id,
        reason: 'Guest left'
      });
      expect(lastCancelRes.ticket.status).toBe('cancelled');
      expect(orderService.getOrderById(order.id).status).toBe('cancelled');
      expect(tableService.listTables().find((t) => t.id === t1.id)?.status).toBe('available');
    } finally {
      ctx.close();
    }
  });
});
