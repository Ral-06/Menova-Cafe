import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';
import { products, productVariants } from './pos';

export const ingredients = sqliteTable(
  'ingredients',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    sku: text('sku').notNull().default(''),
    unit: text('unit').notNull(),
    currentStockMilli: integer('current_stock_milli').notNull().default(0),
    minStockMilli: integer('min_stock_milli').notNull().default(0),
    costPerUnitPaise: integer('cost_per_unit_paise').notNull().default(0),
    isActive: integer('is_active').notNull().default(1),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('ingredients_min_stock_chk', sql`${table.minStockMilli} >= 0`),
    check('ingredients_cost_chk', sql`${table.costPerUnitPaise} >= 0`),
    check('ingredients_is_active_chk', sql`${table.isActive} IN (0, 1)`),
    index('ingredients_active_idx').on(table.archivedAt, table.name)
  ]
);

export const recipes = sqliteTable(
  'recipes',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    variantId: text('variant_id').references(() => productVariants.id, { onDelete: 'restrict' }),
    version: integer('version').notNull().default(1),
    effectiveFrom: text('effective_from').notNull(),
    notes: text('notes').notNull().default(''),
    isActive: integer('is_active').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('recipes_version_chk', sql`${table.version} >= 1`),
    check('recipes_is_active_chk', sql`${table.isActive} IN (0, 1)`),
    index('recipes_product_variant_idx').on(table.productId, table.variantId, table.isActive)
  ]
);

export const recipeItems = sqliteTable(
  'recipe_items',
  {
    id: text('id').primaryKey(),
    recipeId: text('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    ingredientId: text('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'restrict' }),
    quantityMilli: integer('quantity_milli').notNull(),
    unit: text('unit').notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check('recipe_items_qty_chk', sql`${table.quantityMilli} > 0`),
    index('recipe_items_recipe_idx').on(table.recipeId),
    index('recipe_items_ingredient_idx').on(table.ingredientId)
  ]
);

export const stockMovements = sqliteTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull(),
    ingredientId: text('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'restrict' }),
    movementType: text('movement_type').notNull(),
    quantityDeltaMilli: integer('quantity_delta_milli').notNull(),
    balanceAfterMilli: integer('balance_after_milli').notNull(),
    unitCostPaise: integer('unit_cost_paise').notNull().default(0),
    referenceType: text('reference_type').notNull().default(''),
    referenceId: text('reference_id'),
    reason: text('reason').notNull(),
    actorName: text('actor_name').notNull().default('Operator'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check(
      'stock_movements_type_chk',
      sql`${table.movementType} IN ('opening_stock', 'adjustment_in', 'adjustment_out', 'wastage', 'damaged', 'purchase_received', 'purchase_reversal', 'order_deduction', 'order_restoration')`
    ),
    check('stock_movements_cost_chk', sql`${table.unitCostPaise} >= 0`),
    uniqueIndex('stock_movements_idempotency_uq').on(table.idempotencyKey),
    index('stock_movements_ingredient_idx').on(table.ingredientId, table.createdAt),
    index('stock_movements_ref_idx').on(table.referenceType, table.referenceId)
  ]
);

export const suppliers = sqliteTable(
  'suppliers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull().default(''),
    phone: text('phone').notNull(),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    notes: text('notes').notNull().default(''),
    totalPurchasedPaise: integer('total_purchased_paise').notNull().default(0),
    totalPaidPaise: integer('total_paid_paise').notNull().default(0),
    outstandingBalancePaise: integer('outstanding_balance_paise').notNull().default(0),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('suppliers_purchased_chk', sql`${table.totalPurchasedPaise} >= 0`),
    check('suppliers_paid_chk', sql`${table.totalPaidPaise} >= 0`),
    check('suppliers_outstanding_chk', sql`${table.outstandingBalancePaise} >= 0`),
    uniqueIndex('suppliers_phone_uq').on(table.phone),
    index('suppliers_name_idx').on(table.name)
  ]
);

export const purchases = sqliteTable(
  'purchases',
  {
    id: text('id').primaryKey(),
    purchaseNumber: text('purchase_number').notNull(),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    supplierNameSnapshot: text('supplier_name_snapshot').notNull(),
    invoiceNumber: text('invoice_number').notNull().default(''),
    purchaseDate: text('purchase_date').notNull(),
    status: text('status').notNull().default('draft'),
    paymentStatus: text('payment_status').notNull().default('unpaid'),
    totalPaise: integer('total_paise').notNull().default(0),
    paidPaise: integer('paid_paise').notNull().default(0),
    duePaise: integer('due_paise').notNull().default(0),
    notes: text('notes').notNull().default(''),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    confirmedAt: text('confirmed_at'),
    cancelledAt: text('cancelled_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('purchases_status_chk', sql`${table.status} IN ('draft', 'confirmed', 'cancelled')`),
    check(
      'purchases_payment_status_chk',
      sql`${table.paymentStatus} IN ('unpaid', 'partial', 'paid')`
    ),
    check('purchases_total_chk', sql`${table.totalPaise} >= 0`),
    check('purchases_paid_chk', sql`${table.paidPaise} >= 0`),
    check('purchases_due_chk', sql`${table.duePaise} >= 0`),
    uniqueIndex('purchases_number_uq').on(table.purchaseNumber),
    index('purchases_supplier_idx').on(table.supplierId),
    index('purchases_status_idx').on(table.status),
    index('purchases_date_idx').on(table.purchaseDate)
  ]
);

export const purchaseItems = sqliteTable(
  'purchase_items',
  {
    id: text('id').primaryKey(),
    purchaseId: text('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade' }),
    ingredientId: text('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'restrict' }),
    ingredientNameSnapshot: text('ingredient_name_snapshot').notNull(),
    unitSnapshot: text('unit_snapshot').notNull(),
    quantityMilli: integer('quantity_milli').notNull(),
    unitCostPaise: integer('unit_cost_paise').notNull(),
    lineTotalPaise: integer('line_total_paise').notNull(),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check('purchase_items_qty_chk', sql`${table.quantityMilli} > 0`),
    check('purchase_items_unit_cost_chk', sql`${table.unitCostPaise} >= 0`),
    check('purchase_items_line_total_chk', sql`${table.lineTotalPaise} >= 0`),
    index('purchase_items_purchase_idx').on(table.purchaseId),
    index('purchase_items_ingredient_idx').on(table.ingredientId)
  ]
);

export const supplierPayments = sqliteTable(
  'supplier_payments',
  {
    id: text('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull(),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    purchaseId: text('purchase_id').references(() => purchases.id, { onDelete: 'restrict' }),
    paymentKind: text('payment_kind').notNull(),
    method: text('method').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    referenceNumber: text('reference_number').notNull().default(''),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check(
      'supplier_payments_kind_chk',
      sql`${table.paymentKind} IN ('purchase_payment', 'balance_settlement', 'reversal')`
    ),
    check('supplier_payments_method_chk', sql`${table.method} IN ('cash', 'upi', 'bank_transfer')`),
    check('supplier_payments_amount_chk', sql`${table.amountPaise} > 0`),
    uniqueIndex('supplier_payments_idempotency_uq').on(table.idempotencyKey),
    index('supplier_payments_supplier_idx').on(table.supplierId),
    index('supplier_payments_purchase_idx').on(table.purchaseId)
  ]
);

export type IngredientRow = typeof ingredients.$inferSelect;
export type RecipeRow = typeof recipes.$inferSelect;
export type RecipeItemRow = typeof recipeItems.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
export type SupplierRow = typeof suppliers.$inferSelect;
export type PurchaseRow = typeof purchases.$inferSelect;
export type PurchaseItemRow = typeof purchaseItems.$inferSelect;
export type SupplierPaymentRow = typeof supplierPayments.$inferSelect;
