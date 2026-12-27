# Final Security, Automated Verification & Release Readiness Report (`v0.1.0`)

**Product:** Menova Local (H1 Technology)  
**Latest Validation Date:** `2026-12-20`  
**Host Environment:** Ubuntu Linux x64, Node.js `v26.8.1`, Electron `45.7.0`, `xvfb-run`

> [!IMPORTANT]
> **Strict Honesty Summary:** All automated software, cryptographic licensing, scale, receipt-template, Electron E2E, and vendor-manager checks **PASSED on Linux x64** (`37/37` Vitest tests, `6/6` Playwright specs, `2/2` Vendor Manager tests). However, Menova Local is **Pending Windows Execution & Hardware Verification** until the standalone `.exe` installer is built via [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml) (or a Windows build PC) and tested on physical Windows 10 (`4 GB RAM`) + USB thermal printer hardware.

---

## 1. Automated Verification Results (`Verified on Linux x64`)

| Layer / Check | Command Executed | Actual Result |
| --- | --- | --- |
| **Vendor Manager Tool** | `cd menova-vendor && npm test` | **Passed** (`2/2` Node tests in `85.9ms`): customer CRUD, 30d/365d/perpetual & HW-reissue signing, search, CSV export, and cross-verification against customer `DEFAULT_PUBLIC_KEY_PEM`. |
| **TypeScript Compilation** | `cd menova && npm run typecheck` | **Passed** (`0` errors on `tsconfig.node.json` & `tsconfig.web.json`). |
| **Unit, Integration, Scale & Security Suite** | `cd menova && npm test` | **Passed** (`13/13` files, `37/37` tests in `23.17s`). |
| **Electron E2E Persistence Suite** | `cd menova && xvfb-run -a npm run test:e2e` | **Passed** (`6/6` Playwright Electron specs in `1.5m`). |
| **Desktop Packaging (`asar` + Checksum)** | `npm run pack` & `node scripts/generate-checksum.mjs` | **Passed** — clean `release/linux-unpacked/`; `@electron/asar` scan found `0` private keys or vendor files in `app.asar`. |
| **Electron Perf Benchmark (`xvfb-run`)** | `xvfb-run -a npm run bench` (ran prior to final doc/UI-test additions on identical main/renderer code) | **Passed (Linux)** — Cold startup `4542 ms`, Warm startup `4672.9 ms`, Idle RSS `689.9 MB`, Peak RSS `727.8 MB` (note: re-verified scale DB timings of `43.1 ms` Dashboard & `346.1 ms` 2,150-order annual report inside latest Vitest run). |

---

## 2. Security & Licensing Controls Verified

1. **Key Custody Isolation:** External Ed25519 production private key generated outside repo at `/home/aayush/.menova-vendor/keys/menova-prod-private.pem` (`0600`). Only the SPKI public key is compiled into [licenseService.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/src/services/licenseService.ts).
2. **Strict `machineFingerprint` Enforcement:**
   - [machineFingerprint.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/src/database/machineFingerprint.ts) binds licenses to Windows `MachineGuid` (invariant across Windows updates, PC renames, and app reinstalls) or normalized host fallback on Linux.
   - Tested & verified rejection of: wrong-machine activation tokens, copied `menova.db` moved to another terminal (`evaluateStatus`), forged/tampered JSON payloads, direct SQLite row edits, expired licenses, and clock rollbacks (`> 5 min` tolerance).
3. **Post-Expiry Safe Access:**
   - Verified via IPC guards ([registerHandlers.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/electron/ipc/registerHandlers.ts)) and RTL UI tests ([ui.test.tsx](file:///home/aayush/.gemini/antigravity/scratch/menova/tests/unit/ui.test.tsx)): expired workspaces block POS/billing/menu/table/KOT/inventory/purchase/expense writes while keeping **License Activation**, **Orders History**, **Reports & CSV/PDF Exports**, and **Backup & Restore** available.
4. **Electron & SQLite Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, Zod IPC validation, scrypt password hashing, Owner/Cashier RBAC enforced in main process, and online SQLite backups with `integrity_check` + safety snapshot restore.

---

## 3. Actual Windows Hardware Verification (`Pending Execution / External Hardware`)

The following items have **NOT** yet been executed on physical Windows hardware because this environment is Ubuntu Linux without Wine/physical Windows/USB thermal printers:

| Check | Current State | Verification Path |
| --- | --- | --- |
| Windows x64 NSIS `.exe` Packaging (`npm run dist:win`) | **Blocked on Ubuntu (`spawn wine ENOENT`)** | Run [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml) on `windows-latest` or run `npm run dist:win` on Windows PC. |
| Offline Pendrive Install, Restart, Upgrade & Uninstall Retention | **Pending Windows Execution** | Run [verify-windows-install.ps1](file:///home/aayush/.gemini/antigravity/scratch/menova/scripts/verify-windows-install.ps1) `-RunUpgradeCheck` + manual 12-step check from [WINDOWS_DEPLOYMENT.md](file:///home/aayush/.gemini/antigravity/scratch/menova/docs/WINDOWS_DEPLOYMENT.md). |
| Packaged `better-sqlite3` (`win32-x64.node`) Runtime Load on Win10/11 | **Pending Windows Execution** | Verified N-API binary exists unpacked; runtime execution verified on Linux, pending on Windows. |
| Windows `MachineGuid` Stability Across OS Update & Reinstall | **Pending Windows Execution** | Registry read logic implemented; requires physical Windows PC verification. |
| 4 GB RAM Windows 10 Startup & Memory Benchmark | **Pending External Hardware** | Run `npm run bench` on a physical 4 GB RAM Windows 10 PC. |
| Physical 58mm & 80mm USB Thermal Printer Output | **Pending External Hardware** | Complete physical checklist in [PRINTER_TESTING.md](file:///home/aayush/.gemini/antigravity/scratch/menova/docs/PRINTER_TESTING.md). |

---

## 4. Remaining Blockers Before First Paying Customer Handover

1. **Generate & Download Windows NSIS Installer (`.exe` + `.sha256`):** Trigger [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml) (or build on a Windows 10/11 host with Node `22.x`).
2. **Smoke-Test on Clean Windows 10 (`4 GB RAM`) PC:** Confirm pendrive installation, SmartScreen bypass (or configure paid code-signing certificate), first-launch SQLite DB creation, `MachineGuid` stability across reinstall, `npm run bench`, and backup/restore before visiting the café.
3. **Physical Printer Check (When Café Acquires Printer):** Run the 7-point check in [PRINTER_TESTING.md](file:///home/aayush/.gemini/antigravity/scratch/menova/docs/PRINTER_TESTING.md) once a USB 58mm/80mm printer is connected.
