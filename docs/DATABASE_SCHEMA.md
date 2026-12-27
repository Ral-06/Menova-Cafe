# Database Schema — Menova Local

## Engine & Pragmas

- **Database:** SQLite via `better-sqlite3` (`13.2.0`) + Drizzle ORM (`0.45.4`)
- **Pragmas applied on every connection (`src/database/client.ts`):**
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA synchronous = NORMAL;`
  - `PRAGMA busy_timeout = 5000;`
- **Migrations Table:** `schema_migrations` (managed via Drizzle `migrate()`)

---

## Phase 1 Tables (`0000_0001_phase1_foundation.sql`)

### 1. `cafes`
Stores the single local café identity and regional defaults.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `text` | PK | UUID v4 |
| `name` | `text` | `NOT NULL` | Café display name |
| `tagline` | `text` | `NOT NULL DEFAULT ''` | Optional subtitle |
| `address` | `text` | `NOT NULL DEFAULT ''` | Street address |
| `city` | `text` | `NOT NULL DEFAULT ''` | City |
| `state` | `text` | `NOT NULL DEFAULT ''` | State |
| `postal_code` | `text` | `NOT NULL DEFAULT ''` | PIN / postal code |
| `phone` | `text` | `NOT NULL DEFAULT ''` | Contact phone |
| `email` | `text` | `NOT NULL DEFAULT ''` | Optional email |
| `gstin` | `text` | `NOT NULL DEFAULT ''` | Optional 15-char GSTIN (display only) |
| `logo_data_url` | `text` | nullable | Validated PNG/JPEG/WebP data URL |
| `currency_code` | `text` | `NOT NULL DEFAULT 'INR'`, `CHECK(length=3)` | ISO currency code |
| `currency_symbol` | `text` | `NOT NULL DEFAULT '₹'` | Currency symbol |
| `timezone` | `text` | `NOT NULL DEFAULT 'Asia/Kolkata'` | IANA timezone |
| `receipt_header` | `text` | `NOT NULL DEFAULT ''` | Optional bill header text |
| `receipt_footer` | `text` | `NOT NULL DEFAULT 'Thank you for visiting!'` | Bill footer text |
| `is_initialized` | `integer` | `NOT NULL DEFAULT 0`, `CHECK(IN (0,1))` | `1` once first-launch setup is saved |
| `created_at` | `text` | `NOT NULL` | ISO-8601 timestamp |
| `updated_at` | `text` | `NOT NULL` | ISO-8601 timestamp |

### 2. `settings`
Key-value configuration store categorized by functional area.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `key` | `text` | PK | Dot-namespaced setting key |
| `value` | `text` | `NOT NULL` | Serialized setting value |
| `category` | `text` | `NOT NULL`, `CHECK(IN ('business','pos','receipt','system','backup','tax'))` | Indexed (`settings_category_idx`) |
| `description` | `text` | `NOT NULL DEFAULT ''` | Human-readable purpose |
| `updated_at` | `text` | `NOT NULL` | ISO-8601 timestamp |

### 3. `audit_logs`
Append-only operational audit trail for sensitive configuration, financial, and inventory events.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `text` | PK | UUID v4 |
| `actor_id` | `text` | nullable | Populated when user accounts are added in Phase 7 |
| `actor_name` | `text` | `NOT NULL` | Actor label |
| `action` | `text` | `NOT NULL` | e.g. `CAFE_INITIALIZED`, `SETTINGS_UPDATED` |
| `entity_type` | `text` | `NOT NULL` | Target entity table/domain |
| `entity_id` | `text` | `NOT NULL` | Target record ID |
| `details_json` | `text` | `NOT NULL DEFAULT '{}'` | Structured metadata JSON |
| `created_at` | `text` | `NOT NULL` | ISO-8601 timestamp |

Indexes: `audit_logs_entity_idx (entity_type, entity_id)`, `audit_logs_created_at_idx (created_at)`.

---

## Phase 2 Tables (`0001_0001_phase2_pos_and_dues.sql`)

1. **`categories`** — Menu categories (`id`, `name`, `description`, `sort_order`, `is_active`, `archived_at`, timestamps).
2. **`products`** — Menu products (`id`, `category_id` FK `RESTRICT`, `name`, `description`, `sku`, `price_paise` >= 0, `image_data_url`, `is_available`, `is_active`, `archived_at`, timestamps).
3. **`product_variants`** — Product portion/size variants (`id`, `product_id` FK `CASCADE`, `name`, `price_paise` >= 0, `is_default`, `is_active`, `archived_at`, timestamps).
4. **`halls`** — Dining halls/areas (`id`, `name`, `description`, `sort_order`, `archived_at`, timestamps).
5. **`dining_tables`** — Tables (`id`, `hall_id` FK `RESTRICT`, `table_number`, `name`, `capacity` >= 1, `status` IN `'available' | 'occupied' | 'reserved'`, `reserved_allowed`, `active_order_id`, `archived_at`, timestamps).
6. **`customers`** — Customer directory with cached ledger totals (`total_purchased_paise`, `total_paid_paise`, `outstanding_balance_paise`, unique `phone`).
7. **`orders`** — Bills and orders (`order_number` unique, `bill_number` unique, `order_type` `'dine_in' | 'takeaway'`, `table_id` FK `RESTRICT`, `customer_id` FK `RESTRICT`, `status`, `payment_status`, integer paise totals, `discount_type`, `discount_value`, `tax_rate_bps`, timestamps).
8. **`order_items`** — Line-item price & product name snapshots (`order_id` FK `CASCADE`, `product_id` FK `RESTRICT`, `variant_id` FK `RESTRICT`, `unit_price_paise`, `quantity`, `line_total_paise`).
9. **`payments`** — Idempotent payment & refund records (`idempotency_key` unique, `order_id` FK `RESTRICT`, `customer_id` FK `RESTRICT`, `payment_kind` `'order_payment' | 'due_settlement' | 'refund'`, `method` `'cash' | 'upi' | 'split'`, `amount_paise` > 0).
10. **`payment_allocations`** — Tender leg breakdown (`payment_id` FK `CASCADE`, `tender_method` `'cash' | 'upi'`, `amount_paise` > 0).
11. **`customer_ledger`** — Append-only double-entry ledger (`customer_id` FK `RESTRICT`, `entry_type`, `debit_paise`, `credit_paise`, `balance_after_paise`, `description`).

---

## Phase 3 Tables (`0002_0002_phase3_kitchen_tickets.sql`)

1. **`kitchen_tickets`** — Kitchen Order Tickets (`id`, `ticket_number` unique `KOT-YYYYMMDD-NNNN`, `idempotency_key` unique, `order_id` FK `CASCADE`, `order_number_snapshot`, `order_type`, `table_id` FK `RESTRICT`, `table_label_snapshot`, `status` IN `'pending' | 'preparing' | 'ready' | 'served' | 'cancelled'`, `reprint_count`, lifecycle timestamps).
2. **`kitchen_ticket_items`** — Line items per ticket (`id`, `ticket_id` FK `CASCADE`, `order_item_id` FK `SET NULL`, `product_id` FK `RESTRICT`, `variant_id` FK `RESTRICT`, snapshots, `quantity`, `instructions`, `status` `'active' | 'cancelled'`, cancellation metadata).

---

## Phase 4 Tables (`0003_0003_phase4_inventory_purchases.sql`)

1. **`ingredients`** — Raw materials (`id`, `name`, `sku`, `unit`, `current_stock_milli`, `min_stock_milli`, `cost_per_unit_paise`, `is_active`, `archived_at`).
2. **`recipes`** & **`recipe_items`** — Versioned product/variant-to-ingredient mappings (`version`, `effective_from`, `is_active`, `quantity_milli`).
3. **`stock_movements`** — Append-only stock ledger (`idempotency_key` unique, `movement_type`, `quantity_delta_milli`, `balance_after_milli`, `reference_type`, `reference_id`, `reason`).
4. **`suppliers`** — Vendor directory (`total_purchased_paise`, `total_paid_paise`, `outstanding_balance_paise`, unique `phone`).
5. **`purchases`** & **`purchase_items`** — Draft/confirmed/cancelled purchase bills (`purchase_number` unique, `status`, `payment_status`, integer paise totals).
6. **`supplier_payments`** — Idempotent supplier payments and reversals (`idempotency_key` unique, `payment_kind`, `method`, `amount_paise`).

---

## Phases 5–7 Tables (`0004_0004_phase5_7_ops_auth_licensing.sql`)

1. **`roles`** & **`permissions`** — Seeded `owner` and `cashier` RBAC roles mapped to fine-grained permission keys (`pos.operate`, `orders.cancel`, `orders.refund`, `menu.manage`, `tables.manage`, `kitchen.operate`, `inventory.manage`, `purchases.manage`, `customers.manage`, `expenses.manage`, `reports.view`, `settings.manage`, `backup.manage`, `users.manage`, `licensing.manage`).
2. **`users`** — Local staff accounts (`username` unique, `full_name`, `role_id` FK, `password_hash` scrypt `$salt$derived`, `is_active`, `last_login_at`). Never stores hardcoded default credentials.
3. **`expense_categories`** & **`expenses`** — Operating overhead categories and immutable expense entries (`expense_number` unique `EXP-YYYYMMDD-NNNN`, `amount_paise`, `expense_date`, `payment_method`, `status` IN `'active' | 'cancelled'`, cancellation metadata).
4. **`licenses`** — Single-row trial & signed offline license state (`product_id`, `cafe_identifier`, `status` IN `'trial' | 'active' | 'expired'`, `trial_started_at`, `trial_ends_at`, `last_seen_at`, `issued_at`, `expires_at`, `is_perpetual`, `license_key`, `signature_verified`, `machine_fingerprint`).
