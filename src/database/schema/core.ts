import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const cafes = sqliteTable(
  'cafes',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    tagline: text('tagline').notNull().default(''),
    address: text('address').notNull().default(''),
    city: text('city').notNull().default(''),
    state: text('state').notNull().default(''),
    postalCode: text('postal_code').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    logoDataUrl: text('logo_data_url'),
    currencyCode: text('currency_code').notNull().default('INR'),
    currencySymbol: text('currency_symbol').notNull().default('₹'),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    receiptHeader: text('receipt_header').notNull().default(''),
    receiptFooter: text('receipt_footer').notNull().default('Thank you for visiting!'),
    isInitialized: integer('is_initialized').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('cafes_is_initialized_chk', sql`${table.isInitialized} IN (0, 1)`),
    check('cafes_currency_code_chk', sql`length(${table.currencyCode}) = 3`)
  ]
);

export const settings = sqliteTable(
  'settings',
  {
    key: text('key').primaryKey(),
    value: text('value').notNull(),
    category: text('category').notNull(),
    description: text('description').notNull().default(''),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check(
      'settings_category_chk',
      sql`${table.category} IN ('business', 'pos', 'receipt', 'system', 'backup', 'tax')`
    ),
    index('settings_category_idx').on(table.category)
  ]
);

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id'),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    index('audit_logs_entity_idx').on(table.entityType, table.entityId),
    index('audit_logs_created_at_idx').on(table.createdAt)
  ]
);

export type CafeRow = typeof cafes.$inferSelect;
export type NewCafeRow = typeof cafes.$inferInsert;
export type SettingRow = typeof settings.$inferSelect;
export type NewSettingRow = typeof settings.$inferInsert;
export type AuditLogRow = typeof auditLogs.$inferSelect;
export type NewAuditLogRow = typeof auditLogs.$inferInsert;
