# Business Rules — Menova Local

## Phase 1 Active Rules

1. **Money Representation:** All monetary values use integer **paise** (`1 INR = 100 paise`). Floating-point arithmetic is prohibited in financial calculations (`src/utils/money.ts`).
2. **Regional Defaults:** Currency defaults to `INR (₹)` and timezone defaults to `Asia/Kolkata`.
3. **Configuration Auditing:** Every update to `cafes` or `settings` executes inside a SQLite transaction alongside an append-only `audit_logs` entry.
4. **Negative Stock Policy:** `business.allow_negative_stock` defaults to `'false'` (owner-controlled override only).
5. **Optional Tax Policy:** `tax.enabled` defaults to `'false'`. Enabling optional tax display does not constitute automated statutory GST compliance or return filing.

## Phase 2 Active Rules (Orders, Billing, Tables & Customer Dues)

1. **Authoritative Pricing:** Order item unit prices are always resolved from `products` / `product_variants` in SQLite on save (`order_items` stores immutable `product_name_snapshot`, `variant_name_snapshot`, and `unit_price_paise`).
2. **Idempotent Payments:** Every order payment, due settlement, and refund requires an `idempotency_key` enforced by a unique index (`payments_idempotency_uq`). Duplicate submissions return the existing payment record without double-charging.
3. **Credit & Partial Payment Guard:** Partial payments or unpaid credit bills require an attached `customer_id`. Walk-in orders without a customer must be paid in full.
4. **Double-Entry Customer Ledger:** Customer outstanding balances equal `SUM(debit_paise - credit_paise)` in `customer_ledger`. Due settlements allocate FIFO across the customer's oldest unpaid/partial orders inside one SQLite transaction.
5. **Order Lifecycle & Table Consistency:** Order transitions follow `draft -> confirmed -> preparing -> ready -> served -> completed` (or `cancelled`). Dine-in orders lock their assigned table (`occupied`) until completed, cancelled, transferred, or merged. Historical tables are archived (`archived_at`), never deleted.
6. **Cancellations & Refunds:** Orders with `paid_paise > 0` cannot be directly cancelled; operators must use the Refund & Reversal workflow, which records a `refund` payment and balances `customer_ledger` via `refund_credit` + `order_reversal`.

## Phase 3 Active Rules (Kitchen Order Tickets)

1. **Automatic & Delta KOT Generation:** Confirming an order automatically generates a `pending` KOT. Adding more items or increasing item quantities on an open order generates a delta KOT only for unsent quantities. Re-saving without item changes never creates duplicate tickets.
2. **Valid KOT Transitions:** Kitchen tickets follow `pending -> preparing -> ready -> served` (or `cancelled` before `served`). Backwards or skipped transitions are rejected.
3. **Order Synchronization:** KOT prep states advance linked open orders (`confirmed -> preparing -> ready -> served`), while **never** marking an order `completed` solely because a KOT was created or served.
4. **Item Cancellation Safety:** Cancelling an item on an active KOT updates/removes the corresponding `order_item` and recalculates open order totals, or rejects if collected payments exceed the reduced total (requiring Refund/Reversal instead).
5. **Table Tracking & Reprints:** Table transfers and order merges update open KOT table references atomically. Reprinting increments `reprint_count` and logs `KOT_REPRINTED` in `audit_logs`.

## Phase 4 Active Rules (Inventory, Recipes & Purchases)

1. **Exact Integer Milli-Unit Quantities:** Ingredient stock and recipe quantities use integer milli-units (`1 unit = 1,000 milli-units`) via `src/utils/quantity.ts`.
2. **Stock Movement Ledger:** Ingredient stock is never overwritten silently. Every stock change appends an idempotent row to `stock_movements`.
3. **Order Stock Deduction & Restoration Policy:**
   - Recipe stock is deducted **once** when an order reaches `'completed'` (via `order-deduct:<orderId>:<ingredientId>`).
   - If `business.allow_negative_stock` is `'false'` (default), insufficient stock rejects order completion cleanly and rolls back the transaction.
   - Refunding a completed order restores previously deducted quantities via `order-restore:<orderId>:<ingredientId>`.
4. **Draft vs Confirmed Purchases:** Creating or editing a `draft` purchase never updates inventory or supplier balances. Confirming a purchase adds stock (`purchase_received`), updates weighted average unit cost, and increments supplier payables.
5. **Purchase Reversals:** Reversing a confirmed purchase deducts the received quantities (`purchase_reversal`, respecting the negative-stock policy) and reverses supplier totals and payments.

## Phases 5–7 Active Rules (Expenses, Reports, Auth, Backup & Licensing)

1. **Expenses Audit & Safe Reversals:** Expenses are never physically deleted. Edits log updated values in `audit_logs`, and cancellations require a reason (`status = 'cancelled'`) while excluding cancelled rows from net expense totals.
2. **Traceable Reports & Estimated Profit:** Comprehensive daily/weekly/monthly/custom reports compute every figure directly from SQLite tables (`orders`, `payments`, `payment_allocations`, `customers`, `purchases`, `expenses`, `stock_movements`). Estimated gross profit subtracts recorded recipe COGS from net sales; estimated operating profit subtracts active expenses.
3. **Authentication & RBAC Enforcement:** No default passwords exist. Once an Owner account is configured (`users` non-empty), login is mandatory and every IPC channel checks the user's database role permissions (`owner` vs `cashier`).
4. **Backup & Safe Restore:** Live SQLite databases are snapshotted via SQLite's online `backup()` API and verified with `PRAGMA integrity_check(1)`. Database restoration creates a mandatory pre-restore snapshot first.
5. **Offline Licensing:** Runs a 7-day trial upon initialization (Day 5 reminder, Days 6–7 warning, Day 8+ lock) and validates offline signed license keys with a bundled Ed25519 public key only plus monotonic clock-rollback detection.
