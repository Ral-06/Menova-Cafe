# Windows Release Build, Signing & Deployment Guide (`v0.1.0`)

Developed by **H1 Technology** — Config: [electron-builder.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/electron-builder.yml), Workflow: [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml)

---

## 1. Windows Release Build Architecture

| Item | Configuration / Verification | Status |
| --- | --- | --- |
| **Installer Target** | NSIS `x64` (`Menova Local-0.1.0-win-x64.exe`), `oneClick: false`, `allowToChangeInstallationDirectory: true` | Configured |
| **Shortcuts** | Desktop + Start Menu shortcuts (`shortcutName: Menova Local`) | Configured |
| **Native SQLite Binary** | `better-sqlite3@13.2.0` N-API (`node-addon-api ^8.0.0`), unpacked via `asarUnpack`, includes `win32-x64.node` | Configured / Linux Pack Verified |
| **SQL Migrations** | `extraResources` bundles `src/database/migrations/*.sql` & `meta/` -> `resources/migrations` | Verified in `win-unpacked` & `linux-unpacked` |
| **Zero Vendor Leak** | `menova-vendor` and `/home/aayush/.menova-vendor/keys/menova-prod-private.pem` live outside repo; `@electron/asar` scan confirmed `[]` private keys or vendor code in `app.asar` | **Verified** |
| **Checksum Generation** | `scripts/generate-checksum.mjs` emits `<artifact>.sha256` cleanly (`app.asar.sha256` tested locally; wired into Windows CI) | **Verified** |
| **Data Retention** | `deleteAppDataOnUninstall: false`; packaged builds lock DB path to `%APPDATA%\Menova Local\data\menova.db` | Config Verified / **Pending Windows Run** |

---

## 2. How to Generate the Standalone Windows `.exe` + `.sha256`

### Option A — Repeatable GitHub Actions Build (Recommended from Ubuntu)
Trigger [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml) via **Actions -> Menova Local Windows Release (x64) -> Run workflow** (or push tag `v0.1.0`).
The `windows-latest` runner executes:
1. `npm ci`
2. `npm run typecheck && npm test`
3. `npm run dist:win`
4. `node scripts/generate-checksum.mjs` (`Menova Local-0.1.0-win-x64.exe.sha256`)
5. Verifies `win32-x64.node` and `migrations/*.sql`
6. Executes [verify-windows-install.ps1](file:///home/aayush/.gemini/antigravity/scratch/menova/scripts/verify-windows-install.ps1) `-RunUpgradeCheck` (install -> DB init -> upgrade -> uninstall retention)
7. Uploads `.exe`, `.exe.sha256`, and `.exe.blockmap`.

### Option B — Local Windows 10/11 Build Host
```powershell
npm ci
npm run typecheck
npm test
npm run dist:win
node scripts/generate-checksum.mjs "release\Menova Local-0.1.0-win-x64.exe"
```

**Actual Build Result on Current Ubuntu Linux Host (`2026-12-20`):**
- `npm run pack`: **Verified** (`0` exit code -> `release/linux-unpacked/`).
- `node scripts/generate-checksum.mjs release/linux-unpacked/resources/app.asar`: **Verified** (`1d6f03020e38757dbb520de629ae1cd76d4826d8b11e10384e66126498ae300b`).
- `npm run dist:win`: **Blocked on Linux host** — earlier run produced `release/win-unpacked/Menova Local.exe` (`x64`) cleanly, then failed creating the NSIS `.exe` with `spawn wine ENOENT` (Wine is not installed on Ubuntu).

---

## 3. Unsigned Installer Warnings & Future Code Signing

Currently, `electron-builder` outputs:
`no code signing certificate configured, signing is skipped`

- **Customer Impact Today:** Windows Defender SmartScreen displays an *"Unknown Publisher"* prompt on first launch of `Menova Local-0.1.0-win-x64.exe`, requiring **More info -> Run anyway**.
- **Future Production Remedy:** Obtain an **EV Code Signing Certificate** (or DigiCert / Sectigo / Azure Trusted Signing hardware/cloud token) under **H1 Technology**, configure `CSC_LINK` / `WIN_CSC_LINK` and `CSC_KEY_PASSWORD` secrets in GitHub Actions, and re-run [windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml).

---

## 4. Windows Hardware Validation Matrix (`Pending Windows Execution`)

Execute [verify-windows-install.ps1](file:///home/aayush/.gemini/antigravity/scratch/menova/scripts/verify-windows-install.ps1) + manual pilot checks on a clean **Windows 10 64-bit, 4 GB RAM** machine:

1. Fresh NSIS install (`Menova Local-0.1.0-win-x64.exe`) from USB pendrive -> **Pending Windows Execution**
2. Offline first launch + Owner setup + Café setup -> **Pending Windows Execution**
3. POS, Inventory/Recipes, Tables/Halls, KOT, Dues, Expenses, Reports/CSV/PDF -> **Pending Windows Execution**
4. Backup creation + restore + restart persistence -> **Pending Windows Execution**
5. Trial lock + cross-machine license rejection + genuine key activation -> **Pending Windows Execution**
6. In-place upgrade/reinstall & uninstall preserving `%APPDATA%\Menova Local\data\menova.db` -> **Pending Windows Execution**
7. `npm run bench` on 4 GB RAM Windows 10 + 58mm/80mm USB thermal printer test -> **Pending External Hardware**
