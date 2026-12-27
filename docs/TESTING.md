# Testing Guide — Menova Local

## Test Layers

1. **Unit & SQLite Integration Tests (`Vitest`):**
   - `tests/unit/money.test.ts` — Integer paise parsing & INR formatting.
   - `tests/unit/validation.test.ts` — Zod validation for café profile, GSTIN, logo upload, and settings.
   - `tests/unit/databaseAndService.test.ts` — Real SQLite file initialization, WAL/FK/integrity pragmas, Drizzle migrations (`5` migrations), transactional audit logs, settings invariants, and persistence across closed/reopened DB connections.
   - `tests/unit/posAndDues.test.ts` — Menu archiving with historical order snapshots, table transfers/merges, integer-paise discount & optional tax math, Cash/UPI/Split/Partial payments, idempotency deduplication, customer credit ledger, FIFO due settlements, and refunds.
   - `tests/unit/kitchen.test.ts` — Auto/delta KOT generation, duplicate ticket prevention, strict status transitions, order status syncing, table tracking, item/ticket cancellation, and reprint counter.
   - `tests/unit/inventoryAndPurchases.test.ts` — Opening stock, recipe deduction (`1,000 g -> 980 g`), negative stock guard & owner override, refund restoration, wastage ledger, recipe versioning, draft vs confirmed purchases, weighted average cost, supplier payments, and purchase reversals.
   - `tests/unit/phase5to7.test.ts` — Expense categories & audited expenses/reversals, comprehensive analytics report & CSV + PDFKit (`%PDF-`) file exports, scrypt password hashing & Owner/Cashier RBAC guards, SQLite online backup + integrity verification + safe restore with pre-restore snapshot, and 7-day trial + Ed25519 signature verification + clock-rollback detection.
   - `tests/unit/ui.test.tsx` — React Testing Library UI tests covering all 13 sidebar items, setup workflow, settings save, and implemented Expenses navigation.

2. **End-to-End Electron Tests (`Playwright`):**
   - `tests/e2e/phase1.spec.ts` — Isolated `MENOVA_USER_DATA_DIR`, security sandbox assertions (`require`/`process` undefined in renderer), café setup & settings persistence across restart.
   - `tests/e2e/phase2.spec.ts` — Menu → Tables → Customers → Dine-In Order → Partial Cash Payment → UPI Due Settlement → persistence across restart.
   - `tests/e2e/phase3.spec.ts` — Automatic KOT → duplicate ticket prevention → reprints → kitchen transitions → served order sync → Kitchen History persistence across restart.
   - `tests/e2e/phase4.spec.ts` — Ingredient (`1,000 g`) → Product → Recipe (`20 g`) → Paid Order (`980 g`) → Supplier Purchase (`+500 g -> 1,480 g`) across restart.
   - `tests/e2e/phase5_8.spec.ts` — Expenses → Reports & Analytics → Verified Manual SQLite Backup → Ed25519 License Activation → Owner Setup & Cashier RBAC → Logout/Login Gate → Restart Persistence.

## Running Tests

```bash
# Typecheck
npm run typecheck

# Unit, SQLite integration, and UI tests
npm test

# E2E Electron tests (use xvfb-run on headless Linux)
xvfb-run -a npm run test:e2e
```
