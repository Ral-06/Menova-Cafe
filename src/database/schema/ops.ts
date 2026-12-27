import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';

export const roles = sqliteTable(
  'roles',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('roles_name_chk', sql`${table.name} IN ('owner', 'cashier')`),
    uniqueIndex('roles_name_uq').on(table.name)
  ]
);

export const permissions = sqliteTable(
  'permissions',
  {
    id: text('id').primaryKey(),
    roleId: text('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionKey: text('permission_key').notNull(),
    allowed: integer('allowed').notNull().default(1),
    createdAt: text('created_at').notNull()
  },
  (table) => [
    check('permissions_allowed_chk', sql`${table.allowed} IN (0, 1)`),
    uniqueIndex('permissions_role_key_uq').on(table.roleId, table.permissionKey),
    index('permissions_role_idx').on(table.roleId)
  ]
);

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull(),
    fullName: text('full_name').notNull(),
    roleId: text('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    passwordHash: text('password_hash').notNull(),
    isActive: integer('is_active').notNull().default(1),
    lastLoginAt: text('last_login_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('users_is_active_chk', sql`${table.isActive} IN (0, 1)`),
    uniqueIndex('users_username_uq').on(table.username),
    index('users_role_idx').on(table.roleId)
  ]
);

export const expenseCategories = sqliteTable(
  'expense_categories',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    isActive: integer('is_active').notNull().default(1),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('expense_categories_active_chk', sql`${table.isActive} IN (0, 1)`),
    index('expense_categories_name_idx').on(table.archivedAt, table.name)
  ]
);

export const expenses = sqliteTable(
  'expenses',
  {
    id: text('id').primaryKey(),
    expenseNumber: text('expense_number').notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => expenseCategories.id, { onDelete: 'restrict' }),
    categoryNameSnapshot: text('category_name_snapshot').notNull(),
    description: text('description').notNull(),
    amountPaise: integer('amount_paise').notNull(),
    expenseDate: text('expense_date').notNull(),
    paymentMethod: text('payment_method').notNull(),
    referenceNumber: text('reference_number').notNull().default(''),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('active'),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    cancelledAt: text('cancelled_at'),
    createdBy: text('created_by').notNull().default('Operator'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('expenses_amount_chk', sql`${table.amountPaise} > 0`),
    check('expenses_method_chk', sql`${table.paymentMethod} IN ('cash', 'upi', 'bank_transfer')`),
    check('expenses_status_chk', sql`${table.status} IN ('active', 'cancelled')`),
    uniqueIndex('expenses_number_uq').on(table.expenseNumber),
    index('expenses_category_idx').on(table.categoryId),
    index('expenses_date_idx').on(table.expenseDate),
    index('expenses_status_idx').on(table.status)
  ]
);

export const licenses = sqliteTable(
  'licenses',
  {
    id: text('id').primaryKey(),
    productId: text('product_id').notNull().default('menova-local'),
    cafeIdentifier: text('cafe_identifier').notNull().default(''),
    licenseKey: text('license_key'),
    status: text('status').notNull().default('trial'),
    trialStartedAt: text('trial_started_at').notNull(),
    trialEndsAt: text('trial_ends_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    issuedAt: text('issued_at'),
    expiresAt: text('expires_at'),
    isPerpetual: integer('is_perpetual').notNull().default(0),
    signatureVerified: integer('signature_verified').notNull().default(0),
    machineFingerprint: text('machine_fingerprint').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull()
  },
  (table) => [
    check('licenses_status_chk', sql`${table.status} IN ('trial', 'active', 'expired')`),
    check('licenses_perpetual_chk', sql`${table.isPerpetual} IN (0, 1)`),
    check('licenses_verified_chk', sql`${table.signatureVerified} IN (0, 1)`)
  ]
);

export type RoleRow = typeof roles.$inferSelect;
export type PermissionRow = typeof permissions.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type ExpenseCategoryRow = typeof expenseCategories.$inferSelect;
export type ExpenseRow = typeof expenses.$inferSelect;
export type LicenseRow = typeof licenses.$inferSelect;
