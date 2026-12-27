# Commercial Deployment Checklist — Menova Local (`v0.1.0`)

**Vendor:** H1 Technology  
**Customer Build:** `Menova Local` (`v0.1.0`)  
**Vendor Tool:** `/home/aayush/.gemini/antigravity/scratch/menova-vendor` (Internal Only)

---

## Gate 1 — Production Licensing & Key Isolation (`Software Verified`)
- [x] **Verified:** Fresh Ed25519 production keypair generated and private key stored strictly outside repo & release at `/home/aayush/.menova-vendor/keys/menova-prod-private.pem` (`chmod 600`).
- [x] **Verified:** Only production public key `MCowBQYDK2VwAyEALG8GeDYlb4ZrVrO9xTAv/Mgab/Cj3/XfThA3YB7Uv9w=` embedded in `DEFAULT_PUBLIC_KEY_PEM` ([licenseService.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/src/services/licenseService.ts)).
- [x] **Verified:** Strict `machineFingerprint` binding added to signed payload schema, canonical signer, `activateLicense()`, and subsequent-launch `evaluateStatus()` (using stable Windows `MachineGuid` when on `win32`).
- [x] **Verified:** Tampered keys, expired keys, copied/cross-machine keys, direct SQLite DB row edits, and clock rollbacks all lock business transactions cleanly.
- [x] **Verified:** Post-expiry mode blocks transactional tabs/IPC writes while preserving **License Activation**, **Historical Orders**, **Reports & CSV/PDF Exports**, and **Database Backup & Restore** ([ui.test.tsx](file:///home/aayush/.gemini/antigravity/scratch/menova/tests/unit/ui.test.tsx)).
- [x] **Verified:** Separate offline **Menova Vendor Manager** built & tested (`2/2` tests passed, including live cross-signature verification against customer `DEFAULT_PUBLIC_KEY_PEM`).

## Gate 2 — Automated Software & Scale Suite (`Software Verified on Linux x64`)
- [x] **Verified:** `npm run typecheck` passed (`0` errors).
- [x] **Verified:** `npm test` passed (`13/13` Vitest files, `37/37` tests in `23.17s`), covering full 55-order café simulation, 2,150-order scale benchmark, 58mm/80mm receipt formatting, machine-bound licensing, auth/RBAC, backups, and expired-license read/export UI.
- [x] **Verified:** `xvfb-run -a npm run test:e2e` passed (`6/6` Playwright Electron E2E specs in `1.5m`).
- [x] **Verified:** `npm run pack` passed; `@electron/asar` confirmed zero private keys or vendor files in `app.asar`; `scripts/generate-checksum.mjs` verified.

## Gate 3 — Windows Distribution Build (`Blocked on Ubuntu Host / Ready for Windows CI`)
- [ ] **Blocked on Linux / Pending Windows Execution:** Run [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml) on `windows-latest` (or run `npm run dist:win` + `node scripts/generate-checksum.mjs` on a Windows 10/11 PC) to produce `Menova Local-0.1.0-win-x64.exe` and `.sha256` (Ubuntu host lacks `wine`).
- [ ] **Pending Windows Execution:** Confirm `Menova Local-0.1.0-win-x64.exe` + `.sha256` install offline from pendrive on Windows 10/11 without Node/Git/Python.
- [ ] **Pending Windows Execution:** Run `scripts/verify-windows-install.ps1 -RunUpgradeCheck` cleanly to prove `better-sqlite3` (`win32-x64.node`) loading, persistence across restart/upgrade, and uninstall data retention.

## Gate 4 — Physical Hardware Sign-Off (`Pending External Hardware`)
- [ ] **Pending External Hardware:** Run `npm run bench` & daily POS workload on a physical **Windows 10 64-bit PC with 4 GB RAM** (confirm startup, RAM headroom, and stability).
- [ ] **Pending External Hardware:** Print physical test slips on real **58mm and 80mm USB thermal printers** (bills, long names, 25+ items, split payments, reprints, KOTs, unplugged-printer error).
- [ ] **Optional Pre-Scale Commercial Improvement:** Configure Windows Authenticode/EV code signing certificate to eliminate SmartScreen warnings on customer PCs.
