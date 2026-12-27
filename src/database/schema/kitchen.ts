import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';
import { diningTables, orderItems, orders, products, productVariants } from './pos';

export const kitchenTickets = sqliteTable(
  'kitchen_tickets',
  {
    id: text('id').primaryKey(),
    ticketNumber: text('ticket_number').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    orderNumberSnapshot: text('order_number_snapshot').notNull(),
    orderType: text('order_type').notNull(),
    tableId: text('table_id').references(() => diningTables.id, { onDelete: 'restrict' }),
    tableLabelSnapshot: text('table_label_snapshot').notNull().default(''),
    status: text('status').notNull().default('pending'),
    notes: text('notes').notNull().default(''),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    reprintCount: integer('reprint_count').notNull().default(0),
    lastPrintedAt: text('last_printed_at'),
    preparedAt: text('prepared_at'),
    readyAt: text('ready_at'),
    servedAt: text('served_at'),
    cancelledAt: text('cancelled_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('kitchen_tickets_order_type_chk', sql`${table.orderType} IN ('dine_in', 'takeaway')`),
    check(
      'kitchen_tickets_status_chk',
      sql`${table.status} IN ('pending', 'preparing', 'ready', 'served', 'cancelled')`
    ),
    check('kitchen_tickets_reprint_chk', sql`${table.reprintCount} >= 0`),
    uniqueIndex('kitchen_tickets_number_uq').on(table.ticketNumber),
    uniqueIndex('kitchen_tickets_idempotency_uq').on(table.idempotencyKey),
    index('kitchen_tickets_order_idx').on(table.orderId),
    index('kitchen_tickets_status_idx').on(table.status),
    index('kitchen_tickets_created_at_idx').on(table.createdAt)
  ]
);

export const kitchenTicketItems = sqliteTable(
  'kitchen_ticket_items',
  {
    id: text('id').primaryKey(),
    ticketId: text('ticket_id')
      .notNull()
      .references(() => kitchenTickets.id, { onDelete: 'cascade' }),
    orderItemId: text('order_item_id').references(() => orderItems.id, { onDelete: 'set null' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    variantId: text('variant_id').references(() => productVariants.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    variantNameSnapshot: text('variant_name_snapshot').notNull().default(''),
    quantity: integer('quantity').notNull(),
    instructions: text('instructions').notNull().default(''),
    status: text('status').notNull().default('active'),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    cancelledAt: text('cancelled_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('kitchen_ticket_items_qty_chk', sql`${table.quantity} >= 1`),
    check('kitchen_ticket_items_status_chk', sql`${table.status} IN ('active', 'cancelled')`),
    index('kitchen_ticket_items_ticket_idx').on(table.ticketId)
  ]
);

export type KitchenTicketRow = typeof kitchenTickets.$inferSelect;
export type KitchenTicketItemRow = typeof kitchenTicketItems.$inferSelect;
