import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: integer('is_active').notNull().default(1),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('categories_is_active_chk', sql`${table.isActive} IN (0, 1)`),
    index('categories_sort_idx').on(table.archivedAt, table.sortOrder, table.name)
  ]
);

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sku: text('sku').notNull().default(''),
    pricePaise: integer('price_paise').notNull(),
    imageDataUrl: text('image_data_url'),
    isAvailable: integer('is_available').notNull().default(1),
    isActive: integer('is_active').notNull().default(1),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('products_price_paise_chk', sql`${table.pricePaise} >= 0`),
    check('products_is_available_chk', sql`${table.isAvailable} IN (0, 1)`),
    check('products_is_active_chk', sql`${table.isActive} IN (0, 1)`),
    index('products_category_idx').on(table.categoryId),
    index('products_active_idx').on(table.archivedAt, table.isActive, table.name)
  ]
);

export const productVariants = sqliteTable(
  'product_variants',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    pricePaise: integer('price_paise').notNull(),
    isDefault: integer('is_default').notNull().default(0),
    isActive: integer('is_active').notNull().default(1),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('product_variants_price_paise_chk', sql`${table.pricePaise} >= 0`),
    check('product_variants_is_default_chk', sql`${table.isDefault} IN (0, 1)`),
    check('product_variants_is_active_chk', sql`${table.isActive} IN (0, 1)`),
    index('product_variants_product_idx').on(table.productId)
  ]
);

export const halls = sqliteTable(
  'halls',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [index('halls_sort_idx').on(table.archivedAt, table.sortOrder, table.name)]
);

export const diningTables = sqliteTable(
  'dining_tables',
  {
    id: text('id').primaryKey(),
    hallId: text('hall_id')
      .notNull()
      .references(() => halls.id, { onDelete: 'restrict' }),
    tableNumber: text('table_number').notNull(),
    name: text('name').notNull().default(''),
    capacity: integer('capacity').notNull().default(4),
    status: text('status').notNull().default('available'),
    reservedAllowed: integer('reserved_allowed').notNull().default(1),
    activeOrderId: text('active_order_id'),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('dining_tables_capacity_chk', sql`${table.capacity} >= 1`),
    check(
      'dining_tables_status_chk',
      sql`${table.status} IN ('available', 'occupied', 'reserved')`
    ),
    check('dining_tables_reserved_chk', sql`${table.reservedAllowed} IN (0, 1)`),
    index('dining_tables_hall_idx').on(table.hallId, table.archivedAt),
    index('dining_tables_status_idx').on(table.status)
  ]
);

export const customers = sqliteTable(
  'customers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull().default(''),
    notes: text('notes').notNull().default(''),
    totalPurchasedPaise: integer('total_purchased_paise').notNull().default(0),
    totalPaidPaise: integer('total_paid_paise').notNull().default(0),
    outstandingBalancePaise: integer('outstanding_balance_paise').notNull().default(0),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('customers_purchased_chk', sql`${table.totalPurchasedPaise} >= 0`),
    check('customers_paid_chk', sql`${table.totalPaidPaise} >= 0`),
    check('customers_outstanding_chk', sql`${table.outstandingBalancePaise} >= 0`),
    uniqueIndex('customers_phone_uq').on(table.phone),
    index('customers_outstanding_idx').on(table.outstandingBalancePaise),
    index('customers_name_idx').on(table.name)
  ]
);

export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey(),
    orderNumber: text('order_number').notNull(),
    billNumber: text('bill_number'),
    orderType: text('order_type').notNull(),
    tableId: text('table_id').references(() => diningTables.id, { onDelete: 'restrict' }),
    tableLabel: text('table_label').notNull().default(''),
    customerId: text('customer_id').references(() => customers.id, { onDelete: 'restrict' }),
    customerName: text('customer_name').notNull().default(''),
    status: text('status').notNull().default('draft'),
    paymentStatus: text('payment_status').notNull().default('unpaid'),
    subtotalPaise: integer('subtotal_paise').notNull().default(0),
    discountType: text('discount_type').notNull().default('none'),
    discountValue: integer('discount_value').notNull().default(0),
    discountPaise: integer('discount_paise').notNull().default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull().default(0),
    paidPaise: integer('paid_paise').notNull().default(0),
    duePaise: integer('due_paise').notNull().default(0),
    notes: text('notes').notNull().default(''),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    billedAt: text('billed_at'),
    completedAt: text('completed_at'),
    cancelledAt: text('cancelled_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('orders_type_chk', sql`${table.orderType} IN ('dine_in', 'takeaway')`),
    check(
      'orders_status_chk',
      sql`${table.status} IN ('draft', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled')`
    ),
    check(
      'orders_payment_status_chk',
      sql`${table.paymentStatus} IN ('unpaid', 'partial', 'paid', 'refunded')`
    ),
    check('orders_discount_type_chk', sql`${table.discountType} IN ('none', 'flat', 'percent')`),
    check('orders_subtotal_chk', sql`${table.subtotalPaise} >= 0`),
    check('orders_discount_val_chk', sql`${table.discountValue} >= 0`),
    check('orders_discount_paise_chk', sql`${table.discountPaise} >= 0`),
    check('orders_tax_bps_chk', sql`${table.taxRateBps} >= 0`),
    check('orders_tax_paise_chk', sql`${table.taxPaise} >= 0`),
    check('orders_total_chk', sql`${table.totalPaise} >= 0`),
    check('orders_paid_chk', sql`${table.paidPaise} >= 0`),
    check('orders_due_chk', sql`${table.duePaise} >= 0`),
    uniqueIndex('orders_order_number_uq').on(table.orderNumber),
    uniqueIndex('orders_bill_number_uq').on(table.billNumber),
    index('orders_status_idx').on(table.status),
    index('orders_payment_status_idx').on(table.paymentStatus),
    index('orders_table_idx').on(table.tableId),
    index('orders_customer_idx').on(table.customerId),
    index('orders_created_at_idx').on(table.createdAt)
  ]
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    variantId: text('variant_id').references(() => productVariants.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    variantNameSnapshot: text('variant_name_snapshot').notNull().default(''),
    unitPricePaise: integer('unit_price_paise').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotalPaise: integer('line_total_paise').notNull(),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('order_items_unit_price_chk', sql`${table.unitPricePaise} >= 0`),
    check('order_items_quantity_chk', sql`${table.quantity} >= 1`),
    check('order_items_line_total_chk', sql`${table.lineTotalPaise} >= 0`),
    index('order_items_order_idx').on(table.orderId)
  ]
);

export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull(),
    orderId: text('order_id').references(() => orders.id, { onDelete: 'restrict' }),
    customerId: text('customer_id').references(() => customers.id, { onDelete: 'restrict' }),
    paymentKind: text('payment_kind').notNull(),
    method: text('method').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    referenceNumber: text('reference_number').notNull().default(''),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check(
      'payments_kind_chk',
      sql`${table.paymentKind} IN ('order_payment', 'due_settlement', 'refund')`
    ),
    check('payments_method_chk', sql`${table.method} IN ('cash', 'upi', 'split')`),
    check('payments_amount_chk', sql`${table.amountPaise} > 0`),
    uniqueIndex('payments_idempotency_uq').on(table.idempotencyKey),
    index('payments_order_idx').on(table.orderId),
    index('payments_customer_idx').on(table.customerId),
    index('payments_created_at_idx').on(table.createdAt)
  ]
);

export const paymentAllocations = sqliteTable(
  'payment_allocations',
  {
    id: text('id').primaryKey(),
    paymentId: text('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'cascade' }),
    orderId: text('order_id').references(() => orders.id, { onDelete: 'restrict' }),
    tenderMethod: text('tender_method').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    referenceNumber: text('reference_number').notNull().default(''),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check('payment_allocations_tender_chk', sql`${table.tenderMethod} IN ('cash', 'upi')`),
    check('payment_allocations_amount_chk', sql`${table.amountPaise} > 0`),
    index('payment_allocations_payment_idx').on(table.paymentId),
    index('payment_allocations_order_idx').on(table.orderId)
  ]
);

export const customerLedger = sqliteTable(
  'customer_ledger',
  {
    id: text('id').primaryKey(),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    orderId: text('order_id').references(() => orders.id, { onDelete: 'restrict' }),
    paymentId: text('payment_id').references(() => payments.id, { onDelete: 'restrict' }),
    entryType: text('entry_type').notNull(),
    debitPaise: integer('debit_paise').notNull().default(0),
    creditPaise: integer('credit_paise').notNull().default(0),
    balanceAfterPaise: integer('balance_after_paise').notNull(),
    description: text('description').notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check(
      'customer_ledger_type_chk',
      sql`${table.entryType} IN ('order_charge', 'payment_received', 'due_settlement', 'refund_credit', 'order_reversal')`
    ),
    check('customer_ledger_debit_chk', sql`${table.debitPaise} >= 0`),
    check('customer_ledger_credit_chk', sql`${table.creditPaise} >= 0`),
    check('customer_ledger_balance_chk', sql`${table.balanceAfterPaise} >= 0`),
    index('customer_ledger_customer_idx').on(table.customerId, table.createdAt)
  ]
);

export type CategoryRow = typeof categories.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type ProductVariantRow = typeof productVariants.$inferSelect;
export type HallRow = typeof halls.$inferSelect;
export type DiningTableRow = typeof diningTables.$inferSelect;
export type CustomerRow = typeof customers.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
export type PaymentAllocationRow = typeof paymentAllocations.$inferSelect;
export type CustomerLedgerRow = typeof customerLedger.$inferSelect;
