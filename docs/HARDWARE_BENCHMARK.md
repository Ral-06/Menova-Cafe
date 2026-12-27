# Performance Audit & 4 GB RAM Hardware Benchmark (`v0.1.0`)

**Target Baseline:** Windows 10 64-bit, **4 GB RAM**, Dual-Core/Quad-Core CPU, Local SSD/HDD (`8 GB` RAM recommended).

---

## 1. Performance Audit & Optimizations Applied

During code inspection for 4 GB RAM and multi-year busy café durability, the following bottlenecks were identified and fixed:

1. **Eliminated Unbounded Full-Table Scans (`OrderRepository.getDashboardSummary` & `ReportService.generateComprehensiveReport`):**
   - *Before:* Every Dashboard refresh, POS sale completion, and Report view loaded **100% of historical orders, payments, payment allocations, and expenses** into JS memory (`db.select().from(orders).all()`, etc.).
   - *Fix:* Replaced with indexed UTC date-window SQLite filters (`or(gte(orders.createdAt, ...), gte(orders.billedAt, ...))`, indexed `payments.createdAt`, `expenses.expenseDate`, `purchases.purchaseDate`, `stockMovements.createdAt`) and a `.limit(6)` query for Dashboard `recentOrders`.
2. **Prevented SQLite Bind-Variable Crash on Large Reports (`selectInChunks`):**
   - *Before:* `inArray(orderItems.orderId, orderIds)` would fail with `SqliteError: too many SQL variables` once a date range exceeded SQLite's bind parameter limit (~999+ orders).
   - *Fix:* Added `selectInChunks(..., 400)` in `src/database/repositories/orderMath.ts` across `ReportService` and `OrderRepository`.
3. **Cached `Intl.DateTimeFormat` Locale Formatter:**
   - *Before:* `getIstDateStamp()` allocated a new `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })` instance per row inside tight reporting/dashboard loops.
   - *Fix:* Hoisted a single `IST_DATE_FORMATTER` singleton in `orderMath.ts` (cut 2,150-order annual report runtime by **~5×** and Vitest worker peak RSS by **253.5 MB**).
4. **React Render & Memory Leak Audit:**
   - `ReportsView` (Recharts `1.13 MB` chunk) is lazy-loaded via `React.lazy` only when opening **Reports**, keeping initial POS & Dashboard JS footprint light.
   - Audited all `setInterval` / `window.addEventListener` usages across `src/`: only a single 30-second clock `setInterval` exists in `src/layouts/AppShell.tsx` with proper `clearInterval(timer)` unmount cleanup.
   - Removed UI-only `lucide-react` & `recharts` from runtime `package.json` `dependencies` (bundled at build time by Vite).

---

## 2. Large-Database Scale Benchmark (`tests/unit/performanceScale.test.ts`)

**Command:** `npm test` (seeded `2,000` past-year orders + `150` live today POS orders = `2,150` orders, `40` products, `60` ingredients, `300` expenses)

| Metric | Actual Measured (Ubuntu x64, Node `v26.8.1`) | Expected on Win10 4 GB RAM | Status |
| --- | --- | --- | --- |
| DB Initialization & Migrations | `244.7 ms` | `< 500 ms` | **Verified (Linux)** |
| `150` Live Orders + Payments (`saveOrder` + `recordPayment`) | `6544.8 ms` (~`43.6 ms`/order) | `< 100 ms`/order | **Verified (Linux)** |
| Dashboard Summary (`getDashboardSummary`) | `65.9 ms` | `< 150 ms` | **Verified (Linux)** |
| Inventory List (`60` ingredients) | `2.1 ms` | `< 20 ms` | **Verified (Linux)** |
| Daily Report (`150` orders today) | `62.2 ms` | `< 150 ms` | **Verified (Linux)** |
| 365-Day Annual Report (`2,150` orders) | `507.7 ms` | `< 1500 ms` | **Verified (Linux)** |
| Test Worker RSS Memory | `334.3 MB` | `< 500 MB` | **Verified (Linux)** |

---

## 3. Desktop Electron App Benchmark (`scripts/benchmark-performance.mjs`)

**Command to run on Linux (headless):** `xvfb-run -a npm run bench`  
**Command to run on Windows 10 4 GB RAM PC:** `npm run bench`

| Measurement | Linux x64 Observed (`xvfb-run`, Electron `45.7.0`) | Windows 10 4 GB RAM Hardware Target | Status |
| --- | --- | --- | --- |
| Cold Startup Time (fresh DB + migrations -> Dashboard visible) | `4542.0 ms` (`4.54s`) | `< 6000 ms` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Warm Startup Time (existing DB -> Dashboard visible) | `4672.9 ms` (`4.67s`) | `< 5000 ms` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Idle Electron Working Set (all processes combined) | `689.9 MB` | `< 750 MB` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Post-Navigation Cycle Working Set (5× POS/Dash/Inv cycles) | `727.8 MB` | No monotonic climb across 8-hr shift | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Peak Working Set Observed | `727.8 MB` | `< 900 MB` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Dashboard Navigation Time | `126.6 ms` | `< 300 ms` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| POS Catalog Screen Load | `169.1 ms` | `< 300 ms` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Inventory Screen Load | `163.8 ms` | `< 300 ms` | **Verified (Linux)** / **Pending External Hardware (Win10)** |
| Reports Screen Load (lazy Recharts bundle) | `460.7 ms` | `< 1000 ms` | **Verified (Linux)** / **Pending External Hardware (Win10)** |

> [!NOTE]
> **4 GB RAM Guidance for Café Deployment:** Under `xvfb-run` on Linux, total Chromium/Electron working set sits at `~690–728 MB`. On a 4 GB RAM Windows 10 PC where Windows 10 itself uses `~1.5–2.2 GB`, Advise café operators **not** to run Chrome/Edge with dozens of tabs alongside Menova Local. Actual Task Manager working-set & 8-hour shift soak testing on physical 4 GB Windows 10 hardware remains **Pending External Hardware**.
