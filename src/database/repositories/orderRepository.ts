import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import type { MenovaDb } from '../client';
import {
  auditLogs,
  customerLedger,
  customers,
  diningTables,
  expenses,
  halls,
  ingredients,
  kitchenTicketItems,
  kitchenTickets,
  orderItems,
  orders,
  paymentAllocations,
  payments,
  products,
  productVariants,
  recipeItems,
  recipes,
  settings,
  type OrderItemRow,
  type OrderRow,
  type PaymentAllocationRow
} from '../schema';
import type {
  DashboardPosSummary,
  DiscountType,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentRecord,
  PaymentStatus,
  TenderMethod
} from '@/types/models';
import type {
  CancelOrderInput,
  ListOrdersFilter,
  RecordOrderPaymentInput,
  RefundOrderInput,
  SaveOrderInput
} from '@/types/ipc';
import { DomainValidationError } from '@/services/cafeService';
import { calculateCostFromMilliPaise } from '@/utils/quantity';
import { mapPaymentRow } from './customerRepository';
import { getIstCompactDate, getIstDateStamp, selectInChunks } from './orderMath';
import {
  deductRecipeStockForOrderInTx,
  mapIngredientRow,
  restoreRecipeStockForOrderInTx
} from './inventoryRepository';
import { generateKotForOrderInTx } from './kitchenRepository';

const VALID_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ['confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'],
  confirmed: ['preparing', 'ready', 'served', 'completed', 'cancelled'],
  preparing: ['ready', 'served', 'completed', 'cancelled'],
  ready: ['served', 'completed', 'cancelled'],
  served: ['completed', 'cancelled'],
  completed: [],
  cancelled: []
};

function mapOrderItem(row: OrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.orderId,
    productId: row.productId,
    variantId: row.variantId ?? null,
    productNameSnapshot: row.productNameSnapshot,
    variantNameSnapshot: row.variantNameSnapshot,
    unitPricePaise: row.unitPricePaise,
    quantity: row.quantity,
    lineTotalPaise: row.lineTotalPaise,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function mapOrder(row: OrderRow, items: OrderItem[], paymentList: PaymentRecord[]): Order {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    billNumber: row.billNumber ?? null,
    orderType: row.orderType as OrderType,
    tableId: row.tableId ?? null,
    tableLabel: row.tableLabel,
    customerId: row.customerId ?? null,
    customerName: row.customerName,
    status: row.status as OrderStatus,
    paymentStatus: row.paymentStatus as PaymentStatus,
    subtotalPaise: row.subtotalPaise,
    discountType: row.discountType as DiscountType,
    discountValue: row.discountValue,
    discountPaise: row.discountPaise,
    taxRateBps: row.taxRateBps,
    taxPaise: row.taxPaise,
    totalPaise: row.totalPaise,
    paidPaise: row.paidPaise,
    duePaise: row.duePaise,
    notes: row.notes,
    cancellationReason: row.cancellationReason,
    billedAt: row.billedAt ?? null,
    completedAt: row.completedAt ?? null,
    cancelledAt: row.cancelledAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items,
    payments: paymentList
  };
}

export class OrderRepository {
  constructor(private readonly db: MenovaDb) {}

  private hydrateOrders(orderRows: OrderRow[]): Order[] {
    if (orderRows.length === 0) {
      return [];
    }

    const orderIds = orderRows.map((o) => o.id);
    const itemRows = selectInChunks(orderIds, (chunk) =>
      this.db
        .select()
        .from(orderItems)
        .where(inArray(orderItems.orderId, chunk))
        .orderBy(asc(orderItems.createdAt))
        .all()
    );

    const paymentRows = selectInChunks(orderIds, (chunk) =>
      this.db
        .select()
        .from(payments)
        .where(inArray(payments.orderId, chunk))
        .orderBy(desc(payments.createdAt))
        .all()
    );

    const paymentIds = paymentRows.map((p) => p.id);
    const allocRows: PaymentAllocationRow[] = selectInChunks(paymentIds, (chunk) =>
      this.db
        .select()
        .from(paymentAllocations)
        .where(inArray(paymentAllocations.paymentId, chunk))
        .all()
    );

    const allocsByPay = new Map<string, PaymentAllocationRow[]>();
    for (const a of allocRows) {
      const list = allocsByPay.get(a.paymentId) ?? [];
      list.push(a);
      allocsByPay.set(a.paymentId, list);
    }

    const itemsByOrder = new Map<string, OrderItem[]>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(mapOrderItem(item));
      itemsByOrder.set(item.orderId, list);
    }

    const paymentsByOrder = new Map<string, PaymentRecord[]>();
    for (const p of paymentRows) {
      if (!p.orderId) continue;
      const list = paymentsByOrder.get(p.orderId) ?? [];
      list.push(mapPaymentRow(p, allocsByPay.get(p.id) ?? []));
      paymentsByOrder.set(p.orderId, list);
    }

    return orderRows.map((row) =>
      mapOrder(row, itemsByOrder.get(row.id) ?? [], paymentsByOrder.get(row.id) ?? [])
    );
  }

  private getHydratedOrderInTx(tx: Parameters<Parameters<MenovaDb['transaction']>[0]>[0], orderId: string): Order {
    const row = tx.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!row) {
      throw new DomainValidationError('Order not found.');
    }

    const items = tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.createdAt))
      .all()
      .map(mapOrderItem);

    const payRows = tx
      .select()
      .from(payments)
      .where(eq(payments.orderId, orderId))
      .orderBy(desc(payments.createdAt))
      .all();

    const payList = payRows.map((p) => {
      const allocs = tx
        .select()
        .from(paymentAllocations)
        .where(eq(paymentAllocations.paymentId, p.id))
        .all();
      return mapPaymentRow(p, allocs);
    });

    return mapOrder(row, items, payList);
  }

  private generateNextOrderNumber(
    tx: Parameters<Parameters<MenovaDb['transaction']>[0]>[0],
    prefix: 'ORD' | 'INV'
  ): string {
    const compact = getIstCompactDate();
    const pattern = `${prefix}-${compact}-`;
    const existing = tx
      .select({
        orderNumber: orders.orderNumber,
        billNumber: orders.billNumber
      })
      .from(orders)
      .all();

    let maxSeq = 0;
    for (const row of existing) {
      const val = prefix === 'ORD' ? row.orderNumber : row.billNumber;
      if (val && val.startsWith(pattern)) {
        const suffix = Number.parseInt(val.slice(pattern.length), 10);
        if (Number.isInteger(suffix) && suffix > maxSeq) {
          maxSeq = suffix;
        }
      }
    }

    return `${pattern}${String(maxSeq + 1).padStart(4, '0')}`;
  }

  private calculateTotals(
    tx: Parameters<Parameters<MenovaDb['transaction']>[0]>[0],
    subtotalPaise: number,
    discountType: DiscountType,
    discountValue: number
  ): { discountPaise: number; taxRateBps: number; taxPaise: number; totalPaise: number } {
    let discountPaise = 0;
    if (discountType === 'flat') {
      if (discountValue > subtotalPaise) {
        throw new DomainValidationError('Flat discount cannot exceed order subtotal.');
      }
      discountPaise = discountValue;
    } else if (discountType === 'percent') {
      if (discountValue > 10000) {
        throw new DomainValidationError('Percentage discount cannot exceed 100%.');
      }
      discountPaise = Math.round((subtotalPaise * discountValue) / 10000);
    }

    const taxablePaise = Math.max(0, subtotalPaise - discountPaise);

    const taxEnabledRow = tx
      .select()
      .from(settings)
      .where(eq(settings.key, 'tax.enabled'))
      .get();
    const taxRateRow = tx
      .select()
      .from(settings)
      .where(eq(settings.key, 'tax.default_rate_bps'))
      .get();

    const taxEnabled = taxEnabledRow?.value === 'true';
    const parsedBps = Number.parseInt(taxRateRow?.value ?? '0', 10);
    const taxRateBps = taxEnabled && Number.isInteger(parsedBps) && parsedBps > 0 ? parsedBps : 0;
    const taxPaise = taxRateBps > 0 ? Math.round((taxablePaise * taxRateBps) / 10000) : 0;
    const totalPaise = taxablePaise + taxPaise;

    return { discountPaise, taxRateBps, taxPaise, totalPaise };
  }

  private ensureCustomerOrderChargeInTx(
    tx: Parameters<Parameters<MenovaDb['transaction']>[0]>[0],
    orderRow: OrderRow,
    now: string
  ): void {
    if (!orderRow.customerId) {
      return;
    }

    const orderLedgerRows = tx
      .select()
      .from(customerLedger)
      .where(eq(customerLedger.orderId, orderRow.id))
      .all();

    const hasCharge = orderLedgerRows.some((e) => e.entryType === 'order_charge');
    if (hasCharge) {
      this.reconcileCustomerOrderChargeDeltaInTx(
        tx,
        orderRow.customerId,
        orderRow.id,
        orderRow.billNumber ?? orderRow.orderNumber,
        orderRow.totalPaise,
        now
      );
      return;
    }

    const cust = tx
      .select()
      .from(customers)
      .where(eq(customers.id, orderRow.customerId))
      .get();
    if (!cust) {
      throw new DomainValidationError('Linked customer record not found.');
    }

    const newPurchased = cust.totalPurchasedPaise + orderRow.totalPaise;
    const newBalance = cust.outstandingBalancePaise + orderRow.totalPaise;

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
        entryType: 'order_charge',
        debitPaise: orderRow.totalPaise,
        creditPaise: 0,
        balanceAfterPaise: newBalance,
        description: `Order ${orderRow.billNumber ?? orderRow.orderNumber}`,
        createdAt: now
      })
      .run();
  }

  private reconcileCustomerOrderChargeDeltaInTx(
    tx: Parameters<Parameters<MenovaDb['transaction']>[0]>[0],
    customerId: string,
    orderId: string,
    billLabel: string,
    targetTotalPaise: number,
    now: string
  ): void {
    const orderEntries = tx
      .select()
      .from(customerLedger)
      .where(eq(customerLedger.orderId, orderId))
      .all()
      .filter((e) => e.entryType === 'order_charge' || e.entryType === 'order_reversal');

    if (orderEntries.length === 0) return;

    const currentlyPosted = orderEntries.reduce(
      (sum, e) => sum + e.debitPaise - e.creditPaise,
      0
    );
    const deltaPaise = targetTotalPaise - currentlyPosted;
    if (deltaPaise === 0) return;

    const cust = tx.select().from(customers).where(eq(customers.id, customerId)).get();
    if (!cust) {
      throw new DomainValidationError('Linked customer record not found.');
    }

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
        orderId,
        paymentId: null,
        entryType: deltaPaise > 0 ? 'order_charge' : 'order_reversal',
        debitPaise: deltaPaise > 0 ? deltaPaise : 0,
        creditPaise: deltaPaise < 0 ? Math.abs(deltaPaise) : 0,
        balanceAfterPaise: newBalance,
        description:
          deltaPaise > 0
            ? `Order adjustment (+items) for ${billLabel}`
            : `Order adjustment (-items/discount) for ${billLabel}`,
        createdAt: now
      })
      .run();
  }

  listOrders(filter?: ListOrdersFilter): Order[] {
    const limit = filter?.limit ?? 100;
    const rows = this.db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .all();

    const search = (filter?.search ?? '').trim().toLowerCase();
    const filtered = rows
      .filter((o) => {
        if (filter?.status && filter.status !== 'all' && o.status !== filter.status) {
          return false;
        }
        if (
          filter?.paymentStatus &&
          filter.paymentStatus !== 'all' &&
          o.paymentStatus !== filter.paymentStatus
        ) {
          return false;
        }
        if (search) {
          const hay = `${o.orderNumber} ${o.billNumber ?? ''} ${o.customerName} ${o.tableLabel}`.toLowerCase();
          if (!hay.includes(search)) {
            return false;
          }
        }
        return true;
      })
      .slice(0, limit);

    return this.hydrateOrders(filtered);
  }

  getOrderById(orderId: string): Order {
    const row = this.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!row) {
      throw new DomainValidationError('Order not found.');
    }
    return this.hydrateOrders([row])[0]!;
  }

  saveOrder(input: SaveOrderInput, actorName = 'Operator'): Order {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      if (input.orderType === 'dine_in' && !input.tableId) {
        throw new DomainValidationError('Please select a dining table for Dine-In orders.');
      }
      if (input.orderType === 'takeaway' && input.tableId) {
        throw new DomainValidationError('Takeaway orders cannot be assigned to a dining table.');
      }

      let existingOrder: OrderRow | undefined;
      if (input.orderId) {
        existingOrder = tx.select().from(orders).where(eq(orders.id, input.orderId)).get();
        if (!existingOrder) {
          throw new DomainValidationError('Order not found.');
        }
        if (['completed', 'cancelled'].includes(existingOrder.status)) {
          throw new DomainValidationError(
            `Cannot modify an order that is already ${existingOrder.status}.`
          );
        }
      }

      // Resolve customer snapshot if provided
      let customerName = '';
      if (input.customerId) {
        const cust = tx
          .select()
          .from(customers)
          .where(eq(customers.id, input.customerId))
          .get();
        if (!cust || cust.archivedAt !== null) {
          throw new DomainValidationError('Selected customer does not exist or is archived.');
        }
        customerName = cust.name;
      }

      if (existingOrder && existingOrder.paidPaise > 0) {
        if ((existingOrder.customerId ?? null) !== (input.customerId ?? null)) {
          throw new DomainValidationError(
            'Cannot change the customer after a payment has been recorded on this order.'
          );
        }
      }

      // Resolve table
      let tableLabel = '';
      if (input.orderType === 'dine_in' && input.tableId) {
        const table = tx
          .select()
          .from(diningTables)
          .where(eq(diningTables.id, input.tableId))
          .get();
        if (!table || table.archivedAt !== null) {
          throw new DomainValidationError('Selected dining table does not exist or is archived.');
        }
        if (table.activeOrderId && table.activeOrderId !== existingOrder?.id) {
          throw new DomainValidationError(
            `Table ${table.tableNumber} is already occupied by another order.`
          );
        }
        const hall = tx.select().from(halls).where(eq(halls.id, table.hallId)).get();
        tableLabel = hall
          ? `${hall.name} · T${table.tableNumber}${table.name ? ` (${table.name})` : ''}`
          : `T${table.tableNumber}`;
      }

      // Resolve items from authoritative DB prices
      const resolvedItems: Array<{
        productId: string;
        variantId: string | null;
        productNameSnapshot: string;
        variantNameSnapshot: string;
        unitPricePaise: number;
        quantity: number;
        lineTotalPaise: number;
        notes: string;
      }> = [];

      let subtotalPaise = 0;
      for (const item of input.items) {
        const prod = tx.select().from(products).where(eq(products.id, item.productId)).get();
        if (!prod || prod.archivedAt !== null || prod.isActive === 0) {
          throw new DomainValidationError('One of the selected menu items is no longer active.');
        }
        if (prod.isAvailable === 0) {
          throw new DomainValidationError(`"${prod.name}" is currently marked unavailable.`);
        }

        let unitPricePaise = prod.pricePaise;
        let variantNameSnapshot = '';
        let resolvedVariantId: string | null = null;

        if (item.variantId) {
          const variant = tx
            .select()
            .from(productVariants)
            .where(eq(productVariants.id, item.variantId))
            .get();
          if (
            !variant ||
            variant.productId !== prod.id ||
            variant.archivedAt !== null ||
            variant.isActive === 0
          ) {
            throw new DomainValidationError(
              `Selected variant for "${prod.name}" is no longer active.`
            );
          }
          unitPricePaise = variant.pricePaise;
          variantNameSnapshot = variant.name;
          resolvedVariantId = variant.id;
        }

        const lineTotalPaise = unitPricePaise * item.quantity;
        subtotalPaise += lineTotalPaise;
        resolvedItems.push({
          productId: prod.id,
          variantId: resolvedVariantId,
          productNameSnapshot: prod.name,
          variantNameSnapshot,
          unitPricePaise,
          quantity: item.quantity,
          lineTotalPaise,
          notes: item.notes ?? ''
        });
      }

      const discountType: DiscountType = input.discountType ?? 'none';
      const discountValue = discountType === 'none' ? 0 : (input.discountValue ?? 0);
      const { discountPaise, taxRateBps, taxPaise, totalPaise } = this.calculateTotals(
        tx,
        subtotalPaise,
        discountType,
        discountValue
      );

      const alreadyPaid = existingOrder?.paidPaise ?? 0;
      if (totalPaise < alreadyPaid) {
        throw new DomainValidationError(
          'Order total cannot be reduced below the amount already paid.'
        );
      }

      const duePaise = totalPaise - alreadyPaid;
      const paymentStatus: PaymentStatus =
        duePaise === 0 ? 'paid' : alreadyPaid > 0 ? 'partial' : 'unpaid';

      const orderId = existingOrder?.id ?? randomUUID();
      const nextStatus: OrderStatus = existingOrder
        ? existingOrder.status === 'draft' && input.confirmOrder
          ? 'confirmed'
          : (existingOrder.status as OrderStatus)
        : input.confirmOrder
          ? 'confirmed'
          : 'draft';

      const billNumber =
        existingOrder?.billNumber ??
        (nextStatus !== 'draft' ? this.generateNextOrderNumber(tx, 'INV') : null);
      const billedAt = existingOrder?.billedAt ?? (nextStatus !== 'draft' ? now : null);

      if (existingOrder) {
        // If table changed on an existing dine-in order, release old table
        if (existingOrder.tableId && existingOrder.tableId !== (input.tableId ?? null)) {
          tx.update(diningTables)
            .set({ status: 'available', activeOrderId: null, updatedAt: now })
            .where(eq(diningTables.id, existingOrder.tableId))
            .run();
        }

        tx.update(orders)
          .set({
            billNumber,
            orderType: input.orderType,
            tableId: input.orderType === 'dine_in' ? (input.tableId ?? null) : null,
            tableLabel,
            customerId: input.customerId ?? null,
            customerName,
            status: nextStatus,
            paymentStatus,
            subtotalPaise,
            discountType,
            discountValue,
            discountPaise,
            taxRateBps,
            taxPaise,
            totalPaise,
            duePaise,
            notes: input.notes ?? '',
            billedAt,
            updatedAt: now
          })
          .where(eq(orders.id, orderId))
          .run();

        tx.delete(orderItems).where(eq(orderItems.orderId, orderId)).run();

        if (existingOrder.customerId) {
          this.reconcileCustomerOrderChargeDeltaInTx(
            tx,
            existingOrder.customerId,
            orderId,
            billNumber ?? existingOrder.orderNumber,
            totalPaise,
            now
          );
        }
      } else {
        const orderNumber = this.generateNextOrderNumber(tx, 'ORD');
        tx.insert(orders)
          .values({
            id: orderId,
            orderNumber,
            billNumber,
            orderType: input.orderType,
            tableId: input.orderType === 'dine_in' ? (input.tableId ?? null) : null,
            tableLabel,
            customerId: input.customerId ?? null,
            customerName,
            status: nextStatus,
            paymentStatus,
            subtotalPaise,
            discountType,
            discountValue,
            discountPaise,
            taxRateBps,
            taxPaise,
            totalPaise,
            paidPaise: 0,
            duePaise,
            notes: input.notes ?? '',
            cancellationReason: '',
            billedAt,
            completedAt: null,
            cancelledAt: null,
            createdAt: now,
            updatedAt: now
          })
          .run();
      }

      for (const item of resolvedItems) {
        tx.insert(orderItems)
          .values({
            id: randomUUID(),
            orderId,
            productId: item.productId,
            variantId: item.variantId,
            productNameSnapshot: item.productNameSnapshot,
            variantNameSnapshot: item.variantNameSnapshot,
            unitPricePaise: item.unitPricePaise,
            quantity: item.quantity,
            lineTotalPaise: item.lineTotalPaise,
            notes: item.notes,
            createdAt: now,
            updatedAt: now
          })
          .run();
      }

      // Mark table occupied for dine-in order
      if (input.orderType === 'dine_in' && input.tableId) {
        tx.update(diningTables)
          .set({
            status: 'occupied',
            activeOrderId: orderId,
            updatedAt: now
          })
          .where(eq(diningTables.id, input.tableId))
          .run();
      }

      // Auto-generate KOT for confirmed orders (only for unsent item deltas; prevents duplicates)
      if (nextStatus !== 'draft') {
        generateKotForOrderInTx(tx, { orderId, actorName });
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: existingOrder ? 'ORDER_UPDATED' : 'ORDER_CREATED',
          entityType: 'order',
          entityId: orderId,
          detailsJson: JSON.stringify({
            orderType: input.orderType,
            totalPaise,
            itemCount: resolvedItems.length
          }),
          createdAt: now
        })
        .run();

      return this.getHydratedOrderInTx(tx, orderId);
    });
  }

  recordOrderPayment(
    input: RecordOrderPaymentInput,
    actorName = 'Operator'
  ): { order: Order; payment: PaymentRecord | null; deduplicated: boolean } {
    const now = new Date().toISOString();

    return this.db.transaction((tx) => {
      // Idempotency check prevents duplicate payments on double-click or retry
      const existingPay = tx
        .select()
        .from(payments)
        .where(eq(payments.idempotencyKey, input.idempotencyKey))
        .get();

      if (existingPay) {
        if (existingPay.orderId && existingPay.orderId !== input.orderId) {
          throw new DomainValidationError(
            'Payment idempotency key has already been used for a different order.'
          );
        }
        const order = this.getHydratedOrderInTx(tx, input.orderId);
        const allocs = tx
          .select()
          .from(paymentAllocations)
          .where(eq(paymentAllocations.paymentId, existingPay.id))
          .all();
        return {
          order,
          payment: mapPaymentRow(existingPay, allocs),
          deduplicated: true
        };
      }

      const orderRow = tx.select().from(orders).where(eq(orders.id, input.orderId)).get();
      if (!orderRow) {
        throw new DomainValidationError('Order not found.');
      }
      if (orderRow.status === 'cancelled') {
        throw new DomainValidationError('Cannot record payment on a cancelled order.');
      }
      if (orderRow.paymentStatus === 'refunded') {
        throw new DomainValidationError('Cannot record payment on a refunded order.');
      }
      if (orderRow.duePaise <= 0) {
        throw new DomainValidationError('This order is already fully paid.');
      }
      if (input.amountPaise > orderRow.duePaise) {
        throw new DomainValidationError(
          'Payment amount exceeds the remaining due balance on this order.'
        );
      }

      const remainingAfter = orderRow.duePaise - input.amountPaise;

      if (input.amountPaise === 0 && !input.allowCreditDue) {
        throw new DomainValidationError(
          'Payment amount must be greater than ₹0.00 unless billing on customer credit/due.'
        );
      }
      if (remainingAfter > 0 && !orderRow.customerId) {
        throw new DomainValidationError(
          'Partial payment or credit/due billing requires selecting a customer record.'
        );
      }

      // Validate split allocations when paying > 0
      let legs: Array<{ tenderMethod: TenderMethod; amountPaise: number; referenceNumber: string }> = [];
      if (input.amountPaise > 0) {
        legs =
          input.method === 'split'
            ? (input.splitLegs ?? []).map((l) => ({
                tenderMethod: l.tenderMethod,
                amountPaise: l.amountPaise,
                referenceNumber: l.referenceNumber ?? ''
              }))
            : [
                {
                  tenderMethod: input.method as TenderMethod,
                  amountPaise: input.amountPaise,
                  referenceNumber: input.referenceNumber ?? ''
                }
              ];

        if (legs.length === 0) {
          throw new DomainValidationError('Split payment requires at least one tender leg.');
        }
        const sumLegs = legs.reduce((s, l) => s + l.amountPaise, 0);
        if (sumLegs !== input.amountPaise) {
          throw new DomainValidationError(
            'Split payment breakdown must equal the total collected amount.'
          );
        }
      }

      const billNumber = orderRow.billNumber ?? this.generateNextOrderNumber(tx, 'INV');
      const billedAt = orderRow.billedAt ?? now;
      const workingOrderRow: OrderRow = {
        ...orderRow,
        billNumber,
        billedAt
      };

      // Post customer charge to ledger once if customer-linked
      if (workingOrderRow.customerId) {
        this.ensureCustomerOrderChargeInTx(tx, workingOrderRow, now);
      }

      let createdPayment: PaymentRecord | null = null;

      if (input.amountPaise > 0) {
        const paymentId = randomUUID();
        tx.insert(payments)
          .values({
            id: paymentId,
            idempotencyKey: input.idempotencyKey,
            orderId: workingOrderRow.id,
            customerId: workingOrderRow.customerId ?? null,
            paymentKind: 'order_payment',
            method: input.method,
            amountPaise: input.amountPaise,
            referenceNumber: input.referenceNumber ?? '',
            notes: input.notes ?? '',
            createdAt: now
          })
          .run();

        for (const leg of legs) {
          tx.insert(paymentAllocations)
            .values({
              id: randomUUID(),
              paymentId,
              orderId: workingOrderRow.id,
              tenderMethod: leg.tenderMethod,
              amountPaise: leg.amountPaise,
              referenceNumber: leg.referenceNumber,
              createdAt: now
            })
            .run();
        }

        if (workingOrderRow.customerId) {
          const cust = tx
            .select()
            .from(customers)
            .where(eq(customers.id, workingOrderRow.customerId))
            .get()!;
          const newTotalPaid = cust.totalPaidPaise + input.amountPaise;
          const newBalance = cust.outstandingBalancePaise - input.amountPaise;

          tx.update(customers)
            .set({
              totalPaidPaise: newTotalPaid,
              outstandingBalancePaise: newBalance,
              updatedAt: now
            })
            .where(eq(customers.id, cust.id))
            .run();

          tx.insert(customerLedger)
            .values({
              id: randomUUID(),
              customerId: cust.id,
              orderId: workingOrderRow.id,
              paymentId,
              entryType: 'payment_received',
              debitPaise: 0,
              creditPaise: input.amountPaise,
              balanceAfterPaise: newBalance,
              description: `Payment for ${billNumber} (${input.method.toUpperCase()})`,
              createdAt: now
            })
            .run();
        }

        const savedPay = tx.select().from(payments).where(eq(payments.id, paymentId)).get()!;
        const savedAllocs = tx
          .select()
          .from(paymentAllocations)
          .where(eq(paymentAllocations.paymentId, paymentId))
          .all();
        createdPayment = mapPaymentRow(savedPay, savedAllocs);
      }

      const newPaid = workingOrderRow.paidPaise + input.amountPaise;
      const newDue = workingOrderRow.duePaise - input.amountPaise;
      const newPaymentStatus: PaymentStatus =
        newDue === 0 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

      const shouldComplete =
        (newDue === 0 || input.allowCreditDue === true) && input.markCompletedIfPaid !== false;

      const nextStatus: OrderStatus = shouldComplete
        ? 'completed'
        : workingOrderRow.status === 'draft'
          ? 'confirmed'
          : (workingOrderRow.status as OrderStatus);

      tx.update(orders)
        .set({
          billNumber,
          billedAt,
          status: nextStatus,
          paymentStatus: newPaymentStatus,
          paidPaise: newPaid,
          duePaise: newDue,
          completedAt: nextStatus === 'completed' ? now : workingOrderRow.completedAt,
          updatedAt: now
        })
        .where(eq(orders.id, workingOrderRow.id))
        .run();

      // Release dining table and deduct recipe inventory if completed
      if (nextStatus === 'completed') {
        deductRecipeStockForOrderInTx(tx, workingOrderRow.id, now, actorName);
      }

      if (nextStatus === 'completed' && workingOrderRow.tableId) {
        const tbl = tx
          .select()
          .from(diningTables)
          .where(eq(diningTables.id, workingOrderRow.tableId))
          .get();
        if (tbl && tbl.activeOrderId === workingOrderRow.id) {
          tx.update(diningTables)
            .set({ status: 'available', activeOrderId: null, updatedAt: now })
            .where(eq(diningTables.id, tbl.id))
            .run();
        }
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: input.amountPaise > 0 ? 'ORDER_PAYMENT_RECORDED' : 'ORDER_CREDIT_BILLED',
          entityType: 'order',
          entityId: workingOrderRow.id,
          detailsJson: JSON.stringify({
            billNumber,
            amountPaise: input.amountPaise,
            method: input.method,
            duePaise: newDue,
            status: nextStatus
          }),
          createdAt: now
        })
        .run();

      return {
        order: this.getHydratedOrderInTx(tx, workingOrderRow.id),
        payment: createdPayment,
        deduplicated: false
      };
    });
  }

  updateOrderStatus(orderId: string, nextStatus: OrderStatus, actorName = 'Operator'): Order {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const orderRow = tx.select().from(orders).where(eq(orders.id, orderId)).get();
      if (!orderRow) {
        throw new DomainValidationError('Order not found.');
      }

      const currentStatus = orderRow.status as OrderStatus;
      if (currentStatus === nextStatus) {
        return this.getHydratedOrderInTx(tx, orderId);
      }

      const allowed = VALID_STATUS_TRANSITIONS[currentStatus] ?? [];
      if (!allowed.includes(nextStatus)) {
        throw new DomainValidationError(
          `Invalid order transition from "${currentStatus}" to "${nextStatus}".`
        );
      }

      if (nextStatus === 'cancelled') {
        throw new DomainValidationError('Use the cancellation workflow with a reason.');
      }

      if (nextStatus === 'completed' && orderRow.duePaise > 0 && !orderRow.customerId) {
        throw new DomainValidationError(
          'Cannot mark an unpaid walk-in order completed. Collect payment or assign a customer for dues.'
        );
      }

      const billNumber =
        orderRow.billNumber ??
        (nextStatus !== 'draft' ? this.generateNextOrderNumber(tx, 'INV') : null);
      const billedAt = orderRow.billedAt ?? (nextStatus !== 'draft' ? now : null);

      const workingRow: OrderRow = { ...orderRow, billNumber, billedAt };
      if (nextStatus === 'completed' && workingRow.customerId) {
        this.ensureCustomerOrderChargeInTx(tx, workingRow, now);
      }

      tx.update(orders)
        .set({
          billNumber,
          billedAt,
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? now : orderRow.completedAt,
          updatedAt: now
        })
        .where(eq(orders.id, orderId))
        .run();

      if (nextStatus === 'completed') {
        deductRecipeStockForOrderInTx(tx, orderId, now, actorName);
      }

      if (nextStatus === 'completed' && orderRow.tableId) {
        const tbl = tx
          .select()
          .from(diningTables)
          .where(eq(diningTables.id, orderRow.tableId))
          .get();
        if (tbl && tbl.activeOrderId === orderId) {
          tx.update(diningTables)
            .set({ status: 'available', activeOrderId: null, updatedAt: now })
            .where(eq(diningTables.id, tbl.id))
            .run();
        }
      }

      // Auto-generate KOT when a draft order transitions to an active status
      if (currentStatus === 'draft' && nextStatus !== 'draft') {
        generateKotForOrderInTx(tx, { orderId, actorName });
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'ORDER_STATUS_UPDATED',
          entityType: 'order',
          entityId: orderId,
          detailsJson: JSON.stringify({ from: currentStatus, to: nextStatus }),
          createdAt: now
        })
        .run();

      return this.getHydratedOrderInTx(tx, orderId);
    });
  }

  transferTable(orderId: string, targetTableId: string, actorName = 'Operator'): Order {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const orderRow = tx.select().from(orders).where(eq(orders.id, orderId)).get();
      if (!orderRow) {
        throw new DomainValidationError('Order not found.');
      }
      if (orderRow.orderType !== 'dine_in') {
        throw new DomainValidationError('Only dine-in orders can be transferred to a table.');
      }
      if (['completed', 'cancelled'].includes(orderRow.status)) {
        throw new DomainValidationError('Cannot transfer a completed or cancelled order.');
      }
      if (orderRow.tableId === targetTableId) {
        throw new DomainValidationError('Order is already on that table.');
      }

      const targetTable = tx
        .select()
        .from(diningTables)
        .where(eq(diningTables.id, targetTableId))
        .get();
      if (!targetTable || targetTable.archivedAt !== null) {
        throw new DomainValidationError('Target dining table not found or archived.');
      }
      if (targetTable.status === 'occupied' || targetTable.activeOrderId !== null) {
        throw new DomainValidationError(
          `Target table ${targetTable.tableNumber} is currently occupied. Use Merge Orders instead.`
        );
      }

      const targetHall = tx.select().from(halls).where(eq(halls.id, targetTable.hallId)).get();
      const targetLabel = targetHall
        ? `${targetHall.name} · T${targetTable.tableNumber}${
            targetTable.name ? ` (${targetTable.name})` : ''
          }`
        : `T${targetTable.tableNumber}`;

      if (orderRow.tableId) {
        tx.update(diningTables)
          .set({ status: 'available', activeOrderId: null, updatedAt: now })
          .where(eq(diningTables.id, orderRow.tableId))
          .run();
      }

      tx.update(diningTables)
        .set({ status: 'occupied', activeOrderId: orderRow.id, updatedAt: now })
        .where(eq(diningTables.id, targetTable.id))
        .run();

      tx.update(orders)
        .set({
          tableId: targetTable.id,
          tableLabel: targetLabel,
          updatedAt: now
        })
        .where(eq(orders.id, orderRow.id))
        .run();

      // Keep open kitchen tickets synced with the new table
      const openTickets = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.orderId, orderRow.id))
        .all()
        .filter((t) => !['served', 'cancelled'].includes(t.status));
      for (const t of openTickets) {
        tx.update(kitchenTickets)
          .set({
            tableId: targetTable.id,
            tableLabelSnapshot: targetLabel,
            updatedAt: now
          })
          .where(eq(kitchenTickets.id, t.id))
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'TABLE_ORDER_TRANSFERRED',
          entityType: 'order',
          entityId: orderRow.id,
          detailsJson: JSON.stringify({
            fromTableId: orderRow.tableId,
            toTableId: targetTable.id,
            targetLabel
          }),
          createdAt: now
        })
        .run();

      return this.getHydratedOrderInTx(tx, orderRow.id);
    });
  }

  mergeTables(sourceOrderId: string, targetOrderId: string, actorName = 'Operator'): Order {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      if (sourceOrderId === targetOrderId) {
        throw new DomainValidationError('Cannot merge an order into itself.');
      }

      const sourceOrder = tx.select().from(orders).where(eq(orders.id, sourceOrderId)).get();
      const targetOrder = tx.select().from(orders).where(eq(orders.id, targetOrderId)).get();

      if (!sourceOrder || !targetOrder) {
        throw new DomainValidationError('Source or target order not found.');
      }
      if (
        ['completed', 'cancelled'].includes(sourceOrder.status) ||
        ['completed', 'cancelled'].includes(targetOrder.status)
      ) {
        throw new DomainValidationError('Only active open orders can be merged.');
      }
      if (sourceOrder.paidPaise > 0) {
        throw new DomainValidationError(
          'Cannot merge an order that already has recorded payments.'
        );
      }

      // Check source order doesn't already have customer ledger charge
      const sourceHasCharge = tx
        .select()
        .from(customerLedger)
        .where(eq(customerLedger.orderId, sourceOrder.id))
        .all()
        .some((e) => e.entryType === 'order_charge');
      if (sourceHasCharge) {
        throw new DomainValidationError(
          'Cannot merge an order already posted to a customer ledger.'
        );
      }

      // Move source items into target order
      tx.update(orderItems)
        .set({ orderId: targetOrder.id, updatedAt: now })
        .where(eq(orderItems.orderId, sourceOrder.id))
        .run();

      const allTargetItems = tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, targetOrder.id))
        .all();

      const subtotalPaise = allTargetItems.reduce((sum, i) => sum + i.lineTotalPaise, 0);
      const { discountPaise, taxRateBps, taxPaise, totalPaise } = this.calculateTotals(
        tx,
        subtotalPaise,
        targetOrder.discountType as DiscountType,
        targetOrder.discountValue
      );

      const duePaise = totalPaise - targetOrder.paidPaise;
      const paymentStatus: PaymentStatus =
        duePaise === 0 ? 'paid' : targetOrder.paidPaise > 0 ? 'partial' : 'unpaid';

      tx.update(orders)
        .set({
          subtotalPaise,
          discountPaise,
          taxRateBps,
          taxPaise,
          totalPaise,
          duePaise,
          paymentStatus,
          updatedAt: now
        })
        .where(eq(orders.id, targetOrder.id))
        .run();

      // Cancel source order and free source table
      tx.update(orders)
        .set({
          status: 'cancelled',
          subtotalPaise: 0,
          discountPaise: 0,
          taxPaise: 0,
          totalPaise: 0,
          duePaise: 0,
          cancellationReason: `Merged into ${targetOrder.orderNumber}`,
          cancelledAt: now,
          updatedAt: now
        })
        .where(eq(orders.id, sourceOrder.id))
        .run();

      if (sourceOrder.tableId) {
        tx.update(diningTables)
          .set({ status: 'available', activeOrderId: null, updatedAt: now })
          .where(eq(diningTables.id, sourceOrder.tableId))
          .run();
      }

      // Reassign non-cancelled KOTs from source order to target order so kitchen queue stays accurate
      const sourceTickets = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.orderId, sourceOrder.id))
        .all()
        .filter((t) => t.status !== 'cancelled');
      for (const st of sourceTickets) {
        tx.update(kitchenTickets)
          .set({
            orderId: targetOrder.id,
            orderNumberSnapshot: targetOrder.orderNumber,
            tableId: targetOrder.tableId ?? null,
            tableLabelSnapshot: targetOrder.tableLabel,
            updatedAt: now
          })
          .where(eq(kitchenTickets.id, st.id))
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'TABLE_ORDERS_MERGED',
          entityType: 'order',
          entityId: targetOrder.id,
          detailsJson: JSON.stringify({
            sourceOrderId: sourceOrder.id,
            sourceOrderNumber: sourceOrder.orderNumber,
            targetOrderNumber: targetOrder.orderNumber,
            newTotalPaise: totalPaise
          }),
          createdAt: now
        })
        .run();

      return this.getHydratedOrderInTx(tx, targetOrder.id);
    });
  }

  cancelOrder(input: CancelOrderInput): Order {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const orderRow = tx.select().from(orders).where(eq(orders.id, input.orderId)).get();
      if (!orderRow) {
        throw new DomainValidationError('Order not found.');
      }
      if (orderRow.status === 'cancelled') {
        throw new DomainValidationError('Order is already cancelled.');
      }
      if (orderRow.status === 'completed') {
        throw new DomainValidationError(
          'Completed orders cannot be cancelled directly; use Refund / Reversal instead.'
        );
      }
      if (orderRow.paidPaise > 0) {
        throw new DomainValidationError(
          'This order has collected payments. Use the Refund workflow to reverse payments safely.'
        );
      }

      // Reverse customer charge if one had already been posted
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
              description: `Cancelled ${orderRow.billNumber ?? orderRow.orderNumber}: ${input.reason}`,
              createdAt: now
            })
            .run();
        }
      }

      tx.update(orders)
        .set({
          status: 'cancelled',
          duePaise: 0,
          cancellationReason: input.reason,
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

      // Cancel open kitchen tickets associated with this cancelled order
      const openTickets = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.orderId, orderRow.id))
        .all()
        .filter((t) => !['served', 'cancelled'].includes(t.status));
      for (const kt of openTickets) {
        tx.update(kitchenTickets)
          .set({
            status: 'cancelled',
            cancellationReason: `Order cancelled: ${input.reason}`,
            cancelledAt: now,
            updatedAt: now
          })
          .where(eq(kitchenTickets.id, kt.id))
          .run();
        tx.update(kitchenTicketItems)
          .set({
            status: 'cancelled',
            cancellationReason: `Order cancelled: ${input.reason}`,
            cancelledAt: now,
            updatedAt: now
          })
          .where(eq(kitchenTicketItems.ticketId, kt.id))
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName: input.actorName ?? 'Operator',
          action: 'ORDER_CANCELLED',
          entityType: 'order',
          entityId: orderRow.id,
          detailsJson: JSON.stringify({
            orderNumber: orderRow.orderNumber,
            reason: input.reason
          }),
          createdAt: now
        })
        .run();

      return this.getHydratedOrderInTx(tx, orderRow.id);
    });
  }

  refundOrder(
    input: RefundOrderInput,
    actorName = 'Operator'
  ): { order: Order; payment: PaymentRecord } {
    const now = new Date().toISOString();
    return this.db.transaction((tx) => {
      const existingPay = tx
        .select()
        .from(payments)
        .where(eq(payments.idempotencyKey, input.idempotencyKey))
        .get();
      if (existingPay) {
        if (existingPay.orderId && existingPay.orderId !== input.orderId) {
          throw new DomainValidationError(
            'Refund idempotency key has already been used for a different order.'
          );
        }
        const order = this.getHydratedOrderInTx(tx, input.orderId);
        const allocs = tx
          .select()
          .from(paymentAllocations)
          .where(eq(paymentAllocations.paymentId, existingPay.id))
          .all();
        return {
          order,
          payment: mapPaymentRow(existingPay, allocs)
        };
      }

      const orderRow = tx.select().from(orders).where(eq(orders.id, input.orderId)).get();
      if (!orderRow) {
        throw new DomainValidationError('Order not found.');
      }
      if (orderRow.paymentStatus === 'refunded') {
        throw new DomainValidationError('Order has already been refunded.');
      }
      if (orderRow.paidPaise <= 0) {
        throw new DomainValidationError('Cannot refund an order with ₹0.00 paid.');
      }
      if (input.amountPaise !== orderRow.paidPaise) {
        throw new DomainValidationError(
          `Refund must match the collected paid amount (${orderRow.paidPaise} paise) for full bill reversal.`
        );
      }

      const refundPaymentId = randomUUID();
      tx.insert(payments)
        .values({
          id: refundPaymentId,
          idempotencyKey: input.idempotencyKey,
          orderId: orderRow.id,
          customerId: orderRow.customerId ?? null,
          paymentKind: 'refund',
          method: input.method,
          amountPaise: input.amountPaise,
          referenceNumber: input.referenceNumber ?? '',
          notes: input.reason,
          createdAt: now
        })
        .run();

      tx.insert(paymentAllocations)
        .values({
          id: randomUUID(),
          paymentId: refundPaymentId,
          orderId: orderRow.id,
          tenderMethod: input.method,
          amountPaise: input.amountPaise,
          referenceNumber: input.referenceNumber ?? '',
          createdAt: now
        })
        .run();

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

          // Double-entry balance preservation:
          // 1) Refund cash/UPI out to customer (debit input.amountPaise)
          // 2) Reverse full order charge (credit orderRow.totalPaise)
          const balanceAfterRefund = cust.outstandingBalancePaise + input.amountPaise;
          tx.insert(customerLedger)
            .values({
              id: randomUUID(),
              customerId: cust.id,
              orderId: orderRow.id,
              paymentId: refundPaymentId,
              entryType: 'refund_credit',
              debitPaise: input.amountPaise,
              creditPaise: 0,
              balanceAfterPaise: balanceAfterRefund,
              description: `Refund (${input.method.toUpperCase()}) for ${orderRow.billNumber ?? orderRow.orderNumber}: ${input.reason}`,
              createdAt: now
            })
            .run();

          const finalBalance = Math.max(0, balanceAfterRefund - orderRow.totalPaise);
          tx.insert(customerLedger)
            .values({
              id: randomUUID(),
              customerId: cust.id,
              orderId: orderRow.id,
              paymentId: refundPaymentId,
              entryType: 'order_reversal',
              debitPaise: 0,
              creditPaise: orderRow.totalPaise,
              balanceAfterPaise: finalBalance,
              description: `Bill reversal for ${orderRow.billNumber ?? orderRow.orderNumber}`,
              createdAt: now
            })
            .run();

          tx.update(customers)
            .set({
              totalPurchasedPaise: Math.max(0, cust.totalPurchasedPaise - orderRow.totalPaise),
              totalPaidPaise: Math.max(0, cust.totalPaidPaise - input.amountPaise),
              outstandingBalancePaise: finalBalance,
              updatedAt: now
            })
            .where(eq(customers.id, cust.id))
            .run();
        }
      }

      tx.update(orders)
        .set({
          status: 'cancelled',
          paymentStatus: 'refunded',
          paidPaise: 0,
          duePaise: 0,
          cancellationReason: `Refunded: ${input.reason}`,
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

      // Restore deducted recipe stock (if any) when refunding a completed order
      restoreRecipeStockForOrderInTx(tx, orderRow.id, input.reason, now, actorName);

      // Cancel any open (unserved) kitchen tickets on refunded orders
      const openRefundTickets = tx
        .select()
        .from(kitchenTickets)
        .where(eq(kitchenTickets.orderId, orderRow.id))
        .all()
        .filter((t) => !['served', 'cancelled'].includes(t.status));
      for (const kt of openRefundTickets) {
        tx.update(kitchenTickets)
          .set({
            status: 'cancelled',
            cancellationReason: `Order refunded: ${input.reason}`,
            cancelledAt: now,
            updatedAt: now
          })
          .where(eq(kitchenTickets.id, kt.id))
          .run();
        tx.update(kitchenTicketItems)
          .set({
            status: 'cancelled',
            cancellationReason: `Order refunded: ${input.reason}`,
            cancelledAt: now,
            updatedAt: now
          })
          .where(eq(kitchenTicketItems.ticketId, kt.id))
          .run();
      }

      tx.insert(auditLogs)
        .values({
          id: randomUUID(),
          actorId: null,
          actorName,
          action: 'ORDER_REFUNDED',
          entityType: 'order',
          entityId: orderRow.id,
          detailsJson: JSON.stringify({
            orderNumber: orderRow.orderNumber,
            refundAmountPaise: input.amountPaise,
            method: input.method,
            reason: input.reason
          }),
          createdAt: now
        })
        .run();

      const savedPay = tx.select().from(payments).where(eq(payments.id, refundPaymentId)).get()!;
      const savedAllocs = tx
        .select()
        .from(paymentAllocations)
        .where(eq(paymentAllocations.paymentId, refundPaymentId))
        .all();

      return {
        order: this.getHydratedOrderInTx(tx, orderRow.id),
        payment: mapPaymentRow(savedPay, savedAllocs)
      };
    });
  }

  getDashboardSummary(): DashboardPosSummary {
    const nowMs = Date.now();
    const todayIst = getIstDateStamp(new Date(nowMs));
    const sevenDaysAgoIst = getIstDateStamp(new Date(nowMs - 6 * 24 * 60 * 60 * 1000));
    const windowStartIso = new Date(nowMs - 8 * 24 * 60 * 60 * 1000).toISOString();

    const recentWindowOrders = this.db
      .select()
      .from(orders)
      .where(or(gte(orders.createdAt, windowStartIso), gte(orders.billedAt, windowStartIso)))
      .orderBy(desc(orders.createdAt))
      .all();
    const todayOrders = recentWindowOrders.filter((o) => {
      if (o.status === 'cancelled' || o.paymentStatus === 'refunded') return false;
      if (o.status === 'draft') return false;
      const istDate = getIstDateStamp(new Date(o.billedAt ?? o.createdAt));
      return istDate === todayIst;
    });

    const todayGrossSalesPaise = todayOrders.reduce((sum, o) => sum + o.subtotalPaise, 0);
    const todayNetSalesPaise = todayOrders.reduce((sum, o) => sum + o.totalPaise, 0);
    const todayOrdersCount = todayOrders.length;
    const todayAverageOrderPaise =
      todayOrdersCount > 0 ? Math.round(todayNetSalesPaise / todayOrdersCount) : 0;

    // Collections by tender method today (scoped to recent window instead of full table scan)
    const windowPayments = this.db
      .select()
      .from(payments)
      .where(gte(payments.createdAt, windowStartIso))
      .all();
    const paymentKindMap = new Map(windowPayments.map((p) => [p.id, p]));
    const windowPaymentIds = windowPayments.map((p) => p.id);
    const windowAllocations = selectInChunks(windowPaymentIds, (chunk) =>
      this.db.select().from(paymentAllocations).where(inArray(paymentAllocations.paymentId, chunk)).all()
    );

    let todayCashCollectedPaise = 0;
    let todayUpiCollectedPaise = 0;
    for (const alloc of windowAllocations) {
      const parent = paymentKindMap.get(alloc.paymentId);
      if (!parent) continue;
      if (getIstDateStamp(new Date(parent.createdAt)) !== todayIst) continue;
      const sign = parent.paymentKind === 'refund' ? -1 : 1;
      if (alloc.tenderMethod === 'cash') {
        todayCashCollectedPaise += sign * alloc.amountPaise;
      } else if (alloc.tenderMethod === 'upi') {
        todayUpiCollectedPaise += sign * alloc.amountPaise;
      }
    }

    const activeCustomers = this.db
      .select()
      .from(customers)
      .where(isNull(customers.archivedAt))
      .all();
    const totalOutstandingDuesPaise = activeCustomers.reduce(
      (sum, c) => sum + c.outstandingBalancePaise,
      0
    );

    const activeTables = this.db
      .select()
      .from(diningTables)
      .where(isNull(diningTables.archivedAt))
      .all();
    const occupiedTablesCount = activeTables.filter((t) => t.status === 'occupied').length;

    const activeIngredients = this.db
      .select()
      .from(ingredients)
      .where(isNull(ingredients.archivedAt))
      .all()
      .filter((i) => i.isActive === 1)
      .map(mapIngredientRow);
    const outOfStockIngredients = activeIngredients.filter((i) => i.currentStockMilli <= 0);
    const lowStockIngredients = activeIngredients.filter((i) => i.isLowStock);

    const recentActiveExpenses = this.db
      .select()
      .from(expenses)
      .where(and(eq(expenses.status, 'active'), gte(expenses.expenseDate, sevenDaysAgoIst)))
      .all();

    const todayExpensesPaise = recentActiveExpenses
      .filter((e) => e.expenseDate === todayIst)
      .reduce((sum, e) => sum + e.amountPaise, 0);

    // Top-selling items today & estimated gross profit when recipe/ingredient cost data exists
    let todayEstimatedGrossProfitPaise: number | null = null;
    const topSellingMap = new Map<
      string,
      { productId: string; productName: string; quantitySold: number; revenuePaise: number }
    >();

    if (todayOrders.length > 0) {
      const activeRecipes = this.db
        .select()
        .from(recipes)
        .where(eq(recipes.isActive, 1))
        .all();
      const allRecItems = this.db.select().from(recipeItems).all();
      const recItemsByRecipeId = new Map<string, typeof allRecItems>();
      for (const ri of allRecItems) {
        const list = recItemsByRecipeId.get(ri.recipeId) ?? [];
        list.push(ri);
        recItemsByRecipeId.set(ri.recipeId, list);
      }
      const ingCostMap = new Map(
        this.db.select().from(ingredients).all().map((i) => [i.id, i.costPerUnitPaise])
      );

      const todayOrderIds = todayOrders.map((o) => o.id);
      const todayItems = selectInChunks(todayOrderIds, (chunk) =>
        this.db.select().from(orderItems).where(inArray(orderItems.orderId, chunk)).all()
      );

      for (const oi of todayItems) {
        const entry = topSellingMap.get(oi.productId) ?? {
          productId: oi.productId,
          productName: oi.productNameSnapshot,
          quantitySold: 0,
          revenuePaise: 0
        };
        entry.quantitySold += oi.quantity;
        entry.revenuePaise += oi.lineTotalPaise;
        topSellingMap.set(oi.productId, entry);
      }

      if (activeRecipes.length > 0) {
        let totalCogsPaise = 0;
        let hasCostData = false;
        for (const oi of todayItems) {
          const rec =
            (oi.variantId
              ? activeRecipes.find((r) => r.productId === oi.productId && r.variantId === oi.variantId)
              : undefined) ??
            activeRecipes.find((r) => r.productId === oi.productId && r.variantId === null);
          if (!rec) continue;

          const items = recItemsByRecipeId.get(rec.id) ?? [];
          for (const ri of items) {
            const unitCost = ingCostMap.get(ri.ingredientId) ?? 0;
            if (unitCost > 0) hasCostData = true;
            totalCogsPaise += calculateCostFromMilliPaise(ri.quantityMilli * oi.quantity, unitCost);
          }
        }
        if (hasCostData) {
          todayEstimatedGrossProfitPaise = todayNetSalesPaise - totalCogsPaise;
        }
      }
    }

    // Last 7 days daily sales & expenses summary (derived strictly from SQLite records)
    const recentDays: string[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      recentDays.push(getIstDateStamp(new Date(nowMs - offset * 24 * 60 * 60 * 1000)));
    }
    const daySet = new Set(recentDays);
    const recentTrendMap = new Map(
      recentDays.map((d) => [
        d,
        { date: d, ordersCount: 0, grossSalesPaise: 0, netSalesPaise: 0, expensesPaise: 0 }
      ])
    );

    for (const o of recentWindowOrders) {
      if (o.status === 'draft' || o.status === 'cancelled' || o.paymentStatus === 'refunded') {
        continue;
      }
      const d = getIstDateStamp(new Date(o.billedAt ?? o.createdAt));
      if (!daySet.has(d)) continue;
      const pt = recentTrendMap.get(d)!;
      pt.ordersCount += 1;
      pt.grossSalesPaise += o.subtotalPaise;
      pt.netSalesPaise += o.totalPaise;
    }
    for (const e of recentActiveExpenses) {
      if (!daySet.has(e.expenseDate)) continue;
      const pt = recentTrendMap.get(e.expenseDate)!;
      pt.expensesPaise += e.amountPaise;
    }

    const latestSixOrders = this.db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(6)
      .all();

    return {
      todayDateIst: todayIst,
      todayGrossSalesPaise,
      todayNetSalesPaise,
      todayOrdersCount,
      todayAverageOrderPaise,
      todayCashCollectedPaise,
      todayUpiCollectedPaise,
      totalOutstandingDuesPaise,
      occupiedTablesCount,
      totalActiveTablesCount: activeTables.length,
      lowStockIngredientsCount: lowStockIngredients.length,
      lowStockIngredients,
      outOfStockIngredientsCount: outOfStockIngredients.length,
      outOfStockIngredients,
      todayExpensesPaise,
      todayEstimatedGrossProfitPaise,
      topSellingItems: [...topSellingMap.values()]
        .sort((a, b) => b.quantitySold - a.quantitySold || b.revenuePaise - a.revenuePaise)
        .slice(0, 5),
      recentDailySales: recentDays.map((d) => recentTrendMap.get(d)!),
      recentOrders: this.hydrateOrders(latestSixOrders)
    };
  }
}
