# Menova Local

**Production-Grade Offline Café Management & POS Software**  
Developed by **H1 Technology**

> **Current Milestone:** Production Candidate — Phases 1–8 Implemented (`v0.1.0`)

Menova Local is an offline-first desktop café management and POS application engineered for independent cafés, restaurants, and small food businesses running on a single Windows 10 or Windows 11 (64-bit) computer (targeting 4 GB RAM minimum, 8 GB RAM recommended).

---

## Key Architecture & Stack

- **Desktop Shell:** Electron `45.7.0`, `electron-vite` `6.0.0`, `electron-builder` `26.18.0`
- **Frontend:** React `19.3.1`, TypeScript `7.0.2`, Tailwind CSS `4.3.5`, Lucide React `1.93.0`, Recharts `3.11.3`
- **Database:** Local SQLite (`better-sqlite3` `13.2.0`) with **Drizzle ORM** `0.45.4` & `drizzle-kit` `0.31.11`
- **Reports & Validation:** PDFKit `0.21.0`, RFC-4180 CSV export, Zod `4.6.7`
- **Testing:** Vitest `5.1.2`, React Testing Library `16.3.3`, Playwright `1.66.0`
- **Node.js Support:** `>= 22.14.0` (Node.js 22 LTS / 24 LTS recommended; verified locally on Node `v26.8.1`)

---

## Implemented Modules (Phases 1–7)

- **Phase 1 Foundation:** Secure Electron shell (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP), Zod-validated IPC (`window.menova`), SQLite WAL + FK + Drizzle migrations (`schema_migrations`), rotating structured file logger, Café Profile & Settings persistence, and System Diagnostics.
- **Phase 2 Core POS & Customer Dues:**
  - **Menu Management:** Categories, products, size/portion variants, integer-paise pricing, availability toggles, and safe archiving (preserving historical orders).
  - **Halls & Dining Tables:** Hall & table management, capacity, availability/occupied/reserved statuses, table order transfer, table order merging, and table closing.
  - **POS & Billing:** Fast item search, category filtering, cart with quantity/notes, flat & percentage discounts, optional tax calculation, Dine-In & Takeaway billing, printable 80mm receipt view, order lifecycle progression, cancellations, and refunds.
  - **Payments & Customer Dues:** Cash, UPI (with optional reference), Split (Cash + UPI allocations), Partial Payments, and Credit/Due billing backed by idempotency keys (`payments.idempotency_key`), FIFO order settlement, and an append-only auditable `customer_ledger`.
- **Phase 3 Kitchen Order Tickets (KOT):**
  - Automatic delta KOT creation on confirmed orders (and added items) with duplicate ticket prevention (`idempotency_key` + sent-quantity diffing).
  - Active Kitchen Queue, Table-wise filtering, Kitchen History, strict status transitions (`pending -> preparing -> ready -> served`), order status syncing (without auto-completing orders), item cancellation with open order recalculation, ticket cancellation, and reprint tracking.
- **Phase 4 Inventory, Recipes, Purchases & Suppliers:**
  - Ingredients with exact integer milli-unit tracking (`1 unit = 1,000 milli-units`), low-stock thresholds, inventory valuation, and immutable `stock_movements` ledger (opening stock, adjustments, wastage, damaged stock).
  - Product & variant Recipes with version history, cost estimation, idempotent automatic stock deduction on completed orders, negative-stock guard (with owner override), and automatic stock restoration on full refunds.
  - Suppliers directory, draft vs confirmed Purchase Bills (drafts never mutate inventory), weighted average cost updates, idempotent supplier payments (Cash/UPI/Bank Transfer), and purchase reversals.
- **Phase 5–7 Finance, Reports, Auth, Backup & Licensing:**
  - **Expenses & Categories:** Overhead categories, active/cancelled expense register, audit-logged edits, and safe cancellations with required reversal reason.
  - **Customers Order History & Auditable Dues:** Full customer order history, payment history, double-entry ledger, and FIFO due settlements.
  - **Reports & Analytics:** Lazy-loaded `Recharts` daily revenue/collection/overhead charts, traceable tables for sales/products/categories/expenses/inventory/wastage/dues/purchases, estimated COGS & gross/operating profit, CSV exports, PDFKit report export, and print support.
  - **Authentication & RBAC:** Initial Owner setup (no hardcoded passwords), scrypt password hashing with timing-safe verification, Owner & Cashier roles enforced on every IPC handler, password change, and clean sign-in gate.
  - **Backup & Safe Restore:** SQLite online `backup()` snapshots, `PRAGMA integrity_check(1)`, automatic daily backup + rotation, USB/external drive folder selection, and mandatory pre-restore safety snapshot before restoring.
  - **Offline Licensing:** 7-day trial (Days 1–4 normal, Day 5 reminder, Days 6–7 warning, Day 8+ business lock), bundled Ed25519 public key only, clock-rollback detection, and offline admin issuance script (`scripts/issue-license.mjs`).

---

## Project Structure

```text
menova/
  electron/
    main/               # Electron app lifecycle, security headers, DB & IPC bootstrap
    preload/            # Context-isolated window.menova bridge
    ipc/                # Zod-validated IPC handlers & sender origin checks
  src/
    app/                # React root & error forwarding
    components/         # Reusable UI primitives & upcoming phase screens
    layouts/            # Desktop AppShell (sidebar, header, IST clock)
    modules/
      dashboard/        # Phase 1 operational readiness & café identity view
      settings/         # Café profile, business/tax, receipt preview, diagnostics & logs
      pos/ billing/ tables/ kitchen/ menu/ inventory/ recipes/
      purchases/ suppliers/ customers/ expenses/ reports/ analytics/ licensing/
    services/           # Isolated business services & structured logger
    database/
      schema/           # Drizzle SQLite table definitions
      migrations/       # Version-controlled SQL migrations
      repositories/     # Transactional SQLite repositories
    types/              # Shared domain models & typed IPC contracts
    utils/              # Integer-paise money helpers, Zod schemas, constants
  tests/
    unit/               # Unit & SQLite integration & RTL UI tests
    e2e/                # Playwright Electron persistence & security E2E tests
  scripts/              # Icon generation & offline Ed25519 license issuance CLI
  docs/                 # Architecture, schema, installation, testing & ops docs
  build/                # Application icons (PNG/ICO) for installers
```

---

## Commands

```bash
# Install dependencies
npm install

# Run in development mode
npm run dev

# Typecheck main, preload, and renderer TypeScript projects
npm run typecheck

# Build production bundles (out/main, out/preload, out/renderer)
npm run build

# Run unit, database integration, and UI tests
npm test

# Run Playwright Electron end-to-end tests (requires X display or xvfb-run on Linux)
npm run test:e2e

# Generate Drizzle SQL migrations after schema edits
npm run db:generate

# Package unpacked desktop directory
npm run pack

# Build Windows x64 NSIS installer (requires Windows or Wine/Makensis toolchain)
npm run dist:win
```

---

## Environment Variables

| Variable | Purpose | Default |
|---|---|---|
| `MENOVA_USER_DATA_DIR` | Overrides Electron `userData` directory (used for isolated E2E tests). | OS standard `app.getPath('userData')` |
| `MENOVA_TEST_PUBLIC_KEY_PEM` | Overrides Ed25519 public key ONLY when `MENOVA_USER_DATA_DIR` is set (for automated E2E licensing tests). | Unset (`DEFAULT_PUBLIC_KEY_PEM`) |
| `ELECTRON_RENDERER_URL` | Set automatically by `electron-vite dev` for HMR renderer loading. | Unset in production |

---

## OS Support & Known Verification Boundaries

- **Windows 10 End of Support:** Standard Microsoft support for Windows 10 ended on **October 14, 2025**. While Menova Local targets Windows 10 and Windows 11 64-bit, H1 Technology recommends migrating capable hardware to Windows 11 64-bit or enrolling in supported security updates, enabling BitLocker disk encryption, and maintaining regular offline USB backups.
- **Menova Online Boundary:** Online ordering, QR digital menus, and cloud sync (`Menova Online`) are intentionally excluded from this local desktop release while UUID primary keys and timestamps prepare the schema cleanly for future sync.
- **Windows NSIS Installer & Hardware Target:** Generating the final Windows NSIS `.exe` installer via `npm run dist:win` requires building on a native Windows 64-bit host (or Linux with `wine`/`makensis`). Installation, upgrade migration, and 4 GB RAM target performance require physical or VM Windows verification before live café deployment.
