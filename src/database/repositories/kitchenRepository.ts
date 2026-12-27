import { randomUUID } from 'node:crypto';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  customerLedger,
  customers,
  diningTables,
  kitchenTicketItems,
  kitchenTickets,
  orderItems,
  orders,
  type KitchenTicketItemRow,
  type KitchenTicketRow
} from '../schema';
import type {
  DiscountType,
  KitchenTicket,
  KitchenTicketItem,
  KitchenTicketItemStatus,
  KitchenTicketStatus,
  OrderStatus,
  OrderType,
  PaymentStatus
} from '@/types/models';
import type {
  CancelKitchenTicketInput,
  CancelKitchenTicketItemInput,
  CreateKitchenTicketInput,
  ListKitchenTicketsFilter,
  UpdateKitchenStatusInput
} from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';
import { calculateOrderTotalsInTx, getIstCompactDate, type DbTx } from './orderMath';

const VALID_KOT_TRANSITIONS: Record<KitchenTicketStatus, KitchenTicketStatus[]> = {
  pending: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: [],
  cancelled: []
};

function mapTicketItem(row: KitchenTicketItemRow): KitchenTicketItem {
  return {
    id: row.id,
    ticketId: row.ticketId,
    orderItemId: row.orderItemId ?? null,
    productId: row.productId,
    variantId: row.variantId ?? null,
    productNameSnapshot: row.productNameSnapshot,
    variantNameSnapshot: row.variantNameSnapshot,
    quantity: row.quantity,
    instructions: row.instructions,
    status: row.status as KitchenTicketItemStatus,
    cancellationReason: row.cancellationReason,
    cancelledAt: row.cancelledAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapTicket(row: KitchenTicketRow, items: KitchenTicketItem[]): KitchenTicket {
  return {
    id: row.id,
    ticketNumber: row.ticketNumber,
    idempotencyKey: row.idempotencyKey,
    orderId: row.orderId,
    orderNumberSnapshot: row.orderNumberSnapshot,
    orderType: row.orderType as OrderType,
    tableId: row.tableId ?? null,
    tableLabelSnapshot: row.tableLabelSnapshot,
    status: row.status as KitchenTicketStatus,
    notes: row.notes,
    cancellationReason: row.cancellationReason,
    reprintCount: row.reprintCount,
    lastPrintedAt: row.lastPrintedAt ?? null,
    preparedAt: row.preparedAt ?? null,
    readyAt: row.readyAt ?? null,
    servedAt: row.servedAt ?? null,
    cancelledAt: row.cancelledAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items
  };
}

function generateNextKotNumberInTx(tx: DbTx): string {
  const compact = getIstCompactDate();
  const prefix = `KOT-${compact}-`;
  const rows = tx.select({ ticketNumber: kitchenTickets.ticketNumber }).from(kitchenTickets).all();

  let maxSeq = 0;
  for (const r of rows) {
    if (r.ticketNumber.startsWith(prefix)) {
      const n = Number.parseInt(r.ticketNumber.slice(prefix.length), 10);
      if (Number.isInteger(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getHydratedTicketInTx(tx: DbTx, ticketId: string): KitchenTicket {
  const row = tx.select().from(kitchenTickets).where(eq(kitchenTickets.id, ticketId)).get();
  if (!row) {
    throw new DomainValidationError('Kitchen ticket not found.');
  }
  const items = tx
    .select()
    .from(kitchenTicketItems)
    .where(eq(kitchenTicketItems.ticketId, ticketId))
    .orderBy(asc(kitchenTicketItems.createdAt))
    .all()
    .map(mapTicketItem);

  return mapTicket(row, items);
}

/**
 * Generates a KOT inside an active SQLite transaction ONLY for item quantities
 * not yet sent to the kitchen. Prevents duplicate ticket creation automatically.
 */
export function generateKotForOrderInTx(
  tx: DbTx,
  params: {
    orderId: string;
    idempotencyKey?: string;
    notes?: string;
    actorName?: string;
  }
): { ticket: KitchenTicket | null; deduplicated: boolean } {
  const now = new Date().toISOString();
  const actorName = params.actorName ?? 'Operator';

  if (params.idempotencyKey) {
    const existingByKey = tx
      .select()
      .from(kitchenTickets)
      .where(eq(kitchenTickets.idempotencyKey, params.idempotencyKey))
      .get();
    if (existingByKey) {
      return { ticket: getHydratedTicketInTx(tx, existingByKey.id), deduplicated: true };
    }
  }

  const orderRow = tx.select().from(orders).where(eq(orders.id, params.orderId)).get();
  if (!orderRow) {
    throw new DomainValidationError('Order not found.');
  }
  if (orderRow.status === 'cancelled') {
    throw new DomainValidationError('Cannot create a kitchen ticket for a cancelled order.');
  }
  if (orderRow.status === 'draft') {
    throw new DomainValidationError('Confirm the order before sending a kitchen ticket.');
  }

  const currentOrderItems = tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderRow.id))
    .orderBy(asc(orderItems.createdAt))
    .all();

  if (currentOrderItems.length === 0) {
    return { ticket: null, deduplicated: true };
  }

  // Sum active quantities already sent to kitchen across non-cancelled tickets for this order
  const existingTickets = tx
    .select()
    .from(kitchenTickets)
    .where(eq(kitchenTickets.orderId, orderRow.id))
    .all()
    .filter((t) => t.status !== 'cancelled');

  const sentQtyByKey = new Map<string, number>();
  if (existingTickets.length > 0) {
    const existingTicketIds = existingTickets.map((t) => t.id);
    const existingItems = tx
      .select()
      .from(kitchenTicketItems)
      .where(inArray(kitchenTicketItems.ticketId, existingTicketIds))
      .all()
      .filter((i) => i.status === 'active');

    for (const ki of existingItems) {
      const key = `${ki.productId}::${ki.variantId ?? 'base'}::${ki.instructions}`;
      sentQtyByKey.set(key, (sentQtyByKey.get(key) ?? 0) + ki.quantity);
    }
  }

  const deltaItems: Array<{
    orderItemId: string;
    productId: string;
    variantId: string | null;
    productNameSnapshot: string;
    variantNameSnapshot: string;
    quantity: number;
    instructions: string;
  }> = [];

  for (const oi of currentOrderItems) {
    const key = `${oi.productId}::${oi.variantId ?? 'base'}::${oi.notes}`;
    const alreadySent = sentQtyByKey.get(key) ?? 0;
    const consumed = Math.min(oi.quantity, alreadySent);
    sentQtyByKey.set(key, alreadySent - consumed);
    const delta = oi.quantity - consumed;

    if (delta > 0) {
      deltaItems.push({
        orderItemId: oi.id,
        productId: oi.productId,
        variantId: oi.variantId ?? null,
        productNameSnapshot: oi.productNameSnapshot,
        variantNameSnapshot: oi.variantNameSnapshot,
        quantity: delta,
        instructions: oi.notes
      });
    }
  }

  if (deltaItems.length === 0) {
    // Nothing new to send to kitchen — prevent duplicate KOT
    return { ticket: null, deduplicated: true };
  }

  const ticketId = randomUUID();
  const ticketNumber = generateNextKotNumberInTx(tx);
  const idempotencyKey = params.idempotencyKey ?? `kot:${orderRow.id}:${ticketNumber}:${randomUUID()}`;

  tx.insert(kitchenTickets)
    .values({
      id: ticketId,
      ticketNumber,
      idempotencyKey,
      orderId: orderRow.id,
      orderNumberSnapshot: orderRow.orderNumber,
      orderType: orderRow.orderType,
      tableId: orderRow.tableId ?? null,
      tableLabelSnapshot: orderRow.tableLabel,
      status: 'pending',
      notes: params.notes ?? orderRow.notes ?? '',
      cancellationReason: '',
      reprintCount: 0,
      lastPrintedAt: now,
      preparedAt: null,
      readyAt: null,
      servedAt: null,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now
    })
    .run();

  for (const item of deltaItems) {
    tx.insert(kitchenTicketItems)
      .values({
        id: randomUUID(),
        ticketId,
        orderItemId: item.orderItemId,
        productId: item.productId,
        variantId: item.variantId,
        productNameSnapshot: item.productNameSnapshot,
        variantNameSnapshot: item.variantNameSnapshot,
        quantity: item.quantity,
        instructions: item.instructions,
        status: 'active',
        cancellationReason: '',
        cancelledAt: null,
        createdAt: now,
        updatedAt: now
      })
      .run();
  }

  tx.insert(auditLogs)
    .values({
      id: randomUUID(),
      actorId: null,
      actorName,
      action: 'KOT_CREATED',
      entityType: 'kitchen_ticket',
      entityId: ticketId,
      detailsJson: JSON.stringify({
        ticketNumber,
        orderId: orderRow.id,
        orderNumber: orderRow.orderNumber,
        itemCount: deltaItems.length
      }),
      createdAt: now
    })
    .run();

  return { ticket: getHydratedTicketInTx(tx, ticketId), deduplicated: false };
}

export function syncOrderStatusFromTicketsInTx(
  tx: DbTx,
  orderId: string,
  now: string,
  actorName = 'Kitchen'
): void {
  const orderRow = tx.select().from(orders).where(eq(orders.id, orderId)).get();
  if (!orderRow || ['completed', 'cancelled'].includes(orderRow.status)) {
    return;
  }

  const activeTickets = tx
    .select()
    .from(kitchenTickets)
    .where(eq(kitchenTickets.orderId, orderId))
    .all()
    .filter((t) => t.status !== 'cancelled');

  if (activeTickets.length === 0) {
    return;
  }

  let derivedOrderStatus: OrderStatus | null = null;

  if (activeTickets.every((t) => t.status === 'served')) {
    derivedOrderStatus = 'served';
  } else if (
    activeTickets.every((t) => t.status === 'ready' || t.status === 'served') &&
    activeTickets.some((t) => t.status === 'ready')
  ) {
    derivedOrderStatus = 'ready';
  } else if (activeTickets.some((t) => t.status === 'preparing')) {
    derivedOrderStatus = 'preparing';
  }

  if (!derivedOrderStatus) {
    return;
  }

  const rank: Record<OrderStatus, number> = {
    draft: 0,
    confirmed: 1,
    preparing: 2,
    ready: 3,
    served: 4,
    completed: 5,
    cancelled: 6
  };

  const currentStatus = orderRow.status as OrderStatus;
  if (rank[derivedOrderStatus] > rank[currentStatus]) {
    tx.update(orders)
      .set({
        status: derivedOrderStatus,
        updatedAt: now
      })
      .where(eq(orders.id, orderId))
      .run();

    tx.insert(auditLogs)
      .values({
        id: randomUUID(),
        actorId: null,
        actorName,
        action: 'ORDER_STATUS_SYNCED_FROM_KOT',
        entityType: 'order',
        entityId: orderId,
        detailsJson: JSON.stringify({
          from: currentStatus,
          to: derivedOrderStatus
        }),
        createdAt: now
      })
      .run();
  }
}

export class KitchenRepository {
  constructor(private readonly db: MenovaDb) {}

  private hydrateTickets(rows: KitchenTicketRow[]): KitchenTicket[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const items = this.db
      .select()
      .from(kitchenTicketItems)
      .where(inArray(kitchenTicketItems.ticketId, ids))
      .orderBy(asc(kitchenTicketItems.createdAt))
      .all();

    const byTicket = new Map<string, KitchenTicketItem[]>();
    for (const item of items) {
      const list = byTicket.get(item.ticketId) ?? [];
      list.push(mapTicketItem(item));
      byTicket.set(item.ticketId, list);
    }

    return rows.map((r) => mapTicket(r, byTicket.get(r.id) ?? []));
  }

  listTickets(filter?: ListKitchenTicketsFilter): KitchenTicket[] {
    const limit = filter?.limit ?? 100;
    const statusFilter = filter?.status ?? 'active_queue';

    const rows = this.db
      .select()
      .from(kitchenTickets)
      .orderBy(
        statusFilter === 'active_queue'
          ? asc(kitchenTickets.createdAt)
          : desc(kitchenTickets.createdAt)
      )
      .all();

    const search = (filter?.search ?? '').trim().toLowerCase();

    const filtered = rows
      .filter((t) => {
        if (filter?.tableId && t.tableId !== filter.tableId) return false;
        if (filter?.orderId && t.orderId !== filter.orderId) return false;

        if (statusFilter === 'active_queue') {
          if (!['pending', 'preparing', 'ready'].includes(t.status)) return false;
        } else if (statusFilter === 'history') {
          if (!['served', 'cancelled'].includes(t.status)) return false;
        } else if (statusFilter !== 'all' && t.status !== statusFilter) {
          return false;
        }

        if (search) {
          const hay = `${t.ticketNumber} ${t.orderNumberSnapshot} ${t.tableLabelSnapshot}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .slice(0, limit);

    return this.hydrateTickets(filtered);
  }

  getByOrder(orderId: string): KitchenTicket[] {
    const rows = this.db
      .select()
      .from(kitchenTickets)
      .where(eq(kitchenTickets.orderId, orderId))
      .orderBy(asc(kitchenTickets.createdAt))
      .all();
    return this.hydrateTickets(rows);
  }

  createTicket(
    input: CreateKitchenTicketInput,
    actorName = 'Operator'
  ): { ticket: KitchenTicket | null; deduplicated: boolean } {
    return this.db.transaction((tx) =>
      generateKotForOrderInTx(tx, {
        orderId: input.orderId,
        idempotencyKey: input.idempotencyKey,
        notes: input.notes,
        actorName
      })
    );
  }

  updateStatus(input: UpdateKitchenStatusInput, actorName = 'Kitchen'): KitchenTicket {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const ticket = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.id, input.ticketId))
        .get();
      if (!ticket) {
        throw new DomainValidationError('Kitchen ticket not found.');
      }

      const currentStatus = ticket.status as KitchenTicketStatus;
      if (currentStatus === input.nextStatus) {
        return getHydratedTicketInTx(tx, ticket.id);
      }

      const allowed = VALID_KOT_TRANSITIONS[currentStatus] ?? [];
      if (!allowed.includes(input.nextStatus)) {
        throw new DomainValidationError(
          `Invalid kitchen ticket transition from "${currentStatus}" to "${input.nextStatus}".`
        );
      }
      if (input.nextStatus === 'cancelled') {
        throw new DomainValidationError('Use the ticket cancellation action with a reason.');
      }

      tx.update(kitchenTickets)
        .set({
          status: input.nextStatus,
          preparedAt: input.nextStatus === 'preparing' ? now : ticket.preparedAt,
          readyAt: input.nextStatus === 'ready' ? now : ticket.readyAt,
          servedAt: input.nextStatus === 'served' ? now : ticket.servedAt,
          updatedAt: now
        })
        .where(eq(kitchenTickets.id, ticket.id))
        .run();

      syncOrderStatusFromTicketsInTx(tx, ticket.orderId, now, actorName);

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'KOT_STATUS_UPDATED',
          entityType: 'kitchen_ticket',
          entityId: ticket.id,
          detailsJson: JSON.stringify({
            ticketNumber: ticket.ticketNumber,
            from: currentStatus,
            to: input.nextStatus
          }),
          createdAt: now
        })
        .run();

      return getHydratedTicketInTx(tx, ticket.id);
    });
  }

  cancelTicket(input: CancelKitchenTicketInput): KitchenTicket {
    const now = new Date().toISOString();
    const actorName = input.actorName ?? 'Kitchen';

    return this.db.transaction((tx) => {
      const ticket = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.id, input.ticketId))
        .get();
      if (!ticket) {
        throw new DomainValidationError('Kitchen ticket not found.');
      }
      if (ticket.status === 'cancelled') {
        throw new DomainValidationError('Kitchen ticket is already cancelled.');
      }
      if (ticket.status === 'served') {
        throw new DomainValidationError('Cannot cancel a kitchen ticket that is already served.');
      }

      tx.update(kitchenTickets)
        .set({
          status: 'cancelled',
          cancellationReason: input.reason,
          cancelledAt: now,
          updatedAt: now
        })
        .where(eq(kitchenTickets.id, ticket.id))
        .run();

      tx.update(kitchenTicketItems)
        .set({
          status: 'cancelled',
          cancellationReason: input.reason,
          cancelledAt: now,
          updatedAt: now
        })
        .where(eq(kitchenTicketItems.ticketId, ticket.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'KOT_CANCELLED',
          entityType: 'kitchen_ticket',
          entityId: ticket.id,
          detailsJson: JSON.stringify({
            ticketNumber: ticket.ticketNumber,
            reason: input.reason
          }),
          createdAt: now
        })
        .run();

      return getHydratedTicketInTx(tx, ticket.id);
    });
  }

  cancelTicketItem(
    input: CancelKitchenTicketItemInput
  ): { ticket: KitchenTicket; orderUpdated: boolean } {
    const now = new Date().toISOString();
    const actorName = input.actorName ?? 'Kitchen';

    return this.db.transaction((tx) => {
      const ticket = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.id, input.ticketId))
        .get();
      if (!ticket) {
        throw new DomainValidationError('Kitchen ticket not found.');
      }
      if (ticket.status === 'cancelled' || ticket.status === 'served') {
        throw new DomainValidationError(
          `Cannot cancel items on a ticket that is already ${ticket.status}.`
        );
      }

      const item = tx
        .select()
        .from(kitchenTicketItems)
        .where(eq(kitchenTicketItems.id, input.ticketItemId))
        .get();
      if (!item || item.ticketId !== ticket.id) {
        throw new DomainValidationError('Kitchen ticket item not found.');
      }
      if (item.status === 'cancelled') {
        throw new DomainValidationError('Kitchen ticket item is already cancelled.');
      }

      // Check parent order impact before mutating
      const orderRow = tx.select().from(orders).where(eq(orders.id, ticket.orderId)).get();
      let orderUpdated = false;

      if (orderRow && !['completed', 'cancelled'].includes(orderRow.status)) {
        const currentOrderItems = tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, orderRow.id))
          .all();

        const targetOrderItem =
          (item.orderItemId
            ? currentOrderItems.find((oi) => oi.id === item.orderItemId)
            : undefined) ??
          currentOrderItems.find(
            (oi) =>
              oi.productId === item.productId &&
              (oi.variantId ?? null) === (item.variantId ?? null)
          );

        if (targetOrderItem) {
          const reducedQty = Math.max(0, targetOrderItem.quantity - item.quantity);
          const tentativeSubtotal = currentOrderItems.reduce((sum, oi) => {
            if (oi.id !== targetOrderItem.id) return sum + oi.lineTotalPaise;
            return sum + oi.unitPricePaise * reducedQty;
          }, 0);

          const effectiveDiscountType =
            orderRow.discountType === 'flat' && orderRow.discountValue > tentativeSubtotal
              ? 'flat'
              : (orderRow.discountType as DiscountType);
          const effectiveDiscountValue =
            effectiveDiscountType === 'flat'
              ? Math.min(orderRow.discountValue, tentativeSubtotal)
              : orderRow.discountValue;

          const { discountPaise, taxRateBps, taxPaise, totalPaise } = calculateOrderTotalsInTx(
            tx,
            tentativeSubtotal,
            effectiveDiscountType,
            effectiveDiscountValue
          );

          if (totalPaise < orderRow.paidPaise) {
            throw new DomainValidationError(
              'Cannot cancel this item because payment has already been collected for it. Use Refund / Reversal instead.'
            );
          }

          if (reducedQty === 0) {
            tx.delete(orderItems).where(eq(orderItems.id, targetOrderItem.id)).run();
          } else {
            tx.update(orderItems)
              .set({
                quantity: reducedQty,
                lineTotalPaise: targetOrderItem.unitPricePaise * reducedQty,
                updatedAt: now
              })
              .where(eq(orderItems.id, targetOrderItem.id))
              .run();
          }

          const remainingOrderItems = tx
            .select()
            .from(orderItems)
            .where(eq(orderItems.orderId, orderRow.id))
            .all();

          if (remainingOrderItems.length === 0 && orderRow.paidPaise === 0) {
            // Reverse customer charge if any had been posted
            if (orderRow.customerId) {
              const hasCharge = tx
                .select()
                .from(customerLedger)
                .where(eq(customerLedger.orderId, orderRow.id))
                .all()
                .some((e) => e.entryType === 'order_charge');

              if (hasCharge) {
                const cust = tx
                  .select()
                  .from(customers)
                  .where(eq(customers.id, orderRow.customerId))
                  .get()!;
                const newPurchased = Math.max(0, cust.totalPurchasedPaise - orderRow.totalPaise);
                const newBalance = Math.max(0, cust.outstandingBalancePaise - orderRow.totalPaise);

                tx.update(customers)
                  .set({
                    totalPurchasedPaise: newPurchased,
                    outstandingBalancePaise: newBalance,
                    updatedAt: now
                  })
                  .where(eq(customers.id, cust.id))
                  .run();

                tx.insert(customerLedger)
                  .values({
                    id: randomUUID(),
                    customerId: cust.id,
                    orderId: orderRow.id,
                    paymentId: null,
                    entryType: 'order_reversal',
                    debitPaise: 0,
                    creditPaise: orderRow.totalPaise,
                    balanceAfterPaise: newBalance,
                    description: `Cancelled ${orderRow.orderNumber}: ${input.reason}`,
                    createdAt: now
                  })
                  .run();
              }
            }

            tx.update(orders)
              .set({
                status: 'cancelled',
                subtotalPaise: 0,
                discountPaise: 0,
                taxPaise: 0,
                totalPaise: 0,
                duePaise: 0,
                cancellationReason: `All items cancelled in kitchen: ${input.reason}`,
                cancelledAt: now,
                updatedAt: now
              })
              .where(eq(orders.id, orderRow.id))
              .run();

            if (orderRow.tableId) {
              const tbl = tx
                .select()
                .from(diningTables)
                .where(eq(diningTables.id, orderRow.tableId))
                .get();
              if (tbl && tbl.activeOrderId === orderRow.id) {
                tx.update(diningTables)
                  .set({ status: 'available', activeOrderId: null, updatedAt: now })
                  .where(eq(diningTables.id, tbl.id))
                  .run();
              }
            }
          } else {
            const newDue = totalPaise - orderRow.paidPaise;
            const newPaymentStatus: PaymentStatus =
              newDue === 0 ? 'paid' : orderRow.paidPaise > 0 ? 'partial' : 'unpaid';

            tx.update(orders)
              .set({
                subtotalPaise: tentativeSubtotal,
                discountValue: effectiveDiscountValue,
                discountPaise,
                taxRateBps,
                taxPaise,
                totalPaise,
                duePaise: newDue,
                paymentStatus: newPaymentStatus,
                updatedAt: now
              })
              .where(eq(orders.id, orderRow.id))
              .run();

            if (orderRow.customerId) {
              const orderEntries = tx
                .select()
                .from(customerLedger)
                .where(eq(customerLedger.orderId, orderRow.id))
                .all()
                .filter((e) => e.entryType === 'order_charge' || e.entryType === 'order_reversal');
              if (orderEntries.length > 0) {
                const currentlyPosted = orderEntries.reduce(
                  (sum, e) => sum + e.debitPaise - e.creditPaise,
                  0
                );
                const deltaPaise = totalPaise - currentlyPosted;
                if (deltaPaise !== 0) {
                  const cust = tx
                    .select()
                    .from(customers)
                    .where(eq(customers.id, orderRow.customerId))
                    .get();
                  if (cust) {
                    const newPurchased = Math.max(0, cust.totalPurchasedPaise + deltaPaise);
                    const newBalance = Math.max(0, cust.outstandingBalancePaise + deltaPaise);
                    tx.update(customers)
                      .set({
                        totalPurchasedPaise: newPurchased,
                        outstandingBalancePaise: newBalance,
                        updatedAt: now
                      })
                      .where(eq(customers.id, cust.id))
                      .run();
                    tx.insert(customerLedger)
                      .values({
                        id: randomUUID(),
                        customerId: cust.id,
                        orderId: orderRow.id,
                        paymentId: null,
                        entryType: deltaPaise > 0 ? 'order_charge' : 'order_reversal',
                        debitPaise: deltaPaise > 0 ? deltaPaise : 0,
                        creditPaise: deltaPaise < 0 ? Math.abs(deltaPaise) : 0,
                        balanceAfterPaise: newBalance,
                        description: `KOT item cancelled (${item.productNameSnapshot}) on ${orderRow.orderNumber}`,
                        createdAt: now
                      })
                      .run();
                  }
                }
              }
            }
          }

          orderUpdated = true;
        }
      }

      // Cancel the ticket item
      tx.update(kitchenTicketItems)
        .set({
          status: 'cancelled',
          cancellationReason: input.reason,
          cancelledAt: now,
          updatedAt: now
        })
        .where(eq(kitchenTicketItems.id, item.id))
        .run();

      // If no active items remain on this ticket, cancel the ticket automatically
      const remainingActiveItems = tx
        .select()
        .from(kitchenTicketItems)
        .where(eq(kitchenTicketItems.ticketId, ticket.id))
        .all()
        .filter((i) => i.status === 'active');

      if (remainingActiveItems.length === 0) {
        tx.update(kitchenTickets)
          .set({
            status: 'cancelled',
            cancellationReason: `All items cancelled: ${input.reason}`,
            cancelledAt: now,
            updatedAt: now
          })
          .where(eq(kitchenTickets.id, ticket.id))
          .run();
      } else {
        tx.update(kitchenTickets)
          .set({ updatedAt: now })
          .where(eq(kitchenTickets.id, ticket.id))
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'KOT_ITEM_CANCELLED',
          entityType: 'kitchen_ticket',
          entityId: ticket.id,
          detailsJson: JSON.stringify({
            ticketNumber: ticket.ticketNumber,
            productName: item.productNameSnapshot,
            quantity: item.quantity,
            reason: input.reason,
            orderUpdated
          }),
          createdAt: now
        })
        .run();

      return {
        ticket: getHydratedTicketInTx(tx, ticket.id),
        orderUpdated
      };
    });
  }

  recordReprint(ticketId: string, actorName = 'Kitchen'): KitchenTicket {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const ticket = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.id, ticketId))
        .get();
      if (!ticket) {
        throw new DomainValidationError('Kitchen ticket not found.');
      }

      const nextCount = ticket.reprintCount + 1;
      tx.update(kitchenTickets)
        .set({
          reprintCount: nextCount,
          lastPrintedAt: now,
          updatedAt: now
        })
        .where(eq(kitchenTickets.id, ticket.id))
        .run();

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'KOT_REPRINTED',
          entityType: 'kitchen_ticket',
          entityId: ticket.id,
          detailsJson: JSON.stringify({
            ticketNumber: ticket.ticketNumber,
            reprintCount: nextCount
          }),
          createdAt: now
        })
        .run();

      return getHydratedTicketInTx(tx, ticket.id);
    });
  }
}
