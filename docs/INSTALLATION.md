# Customer Installation & Offline Pendrive Guide — Menova Local (`v0.1.0`)

Developed by **H1 Technology**  
Target End-User OS: **Windows 10 64-bit** or **Windows 11 64-bit** (`x64`), 4 GB RAM minimum (8 GB recommended)

> [!IMPORTANT]
> Customers require **NO** developer software: Node.js, npm, Python, Git, and build tools are **NOT** required on the café PC. Everything (Electron, Chromium runtime, unpacked SQLite native driver `win32-x64.node`, and SQL migrations) is bundled inside the standalone installer.

---

## 1. Preparing the USB Pendrive (Vendor Side)

1. Build the standalone Windows x64 installer via [.github/workflows/windows-release.yml](file:///home/aayush/.gemini/antigravity/scratch/menova/.github/workflows/windows-release.yml) or on a Windows build machine (`npm run dist:win`).
2. Copy BOTH files from `release/` onto your clean USB pendrive:
   - `Menova Local-0.1.0-win-x64.exe`
   - `Menova Local-0.1.0-win-x64.exe.sha256`
3. Verify the checksum on Windows PowerShell before installing (optional but recommended):
   ```powershell
   Get-FileHash "Menova Local-0.1.0-win-x64.exe" -Algorithm SHA256
   Get-Content "Menova Local-0.1.0-win-x64.exe.sha256"
   ```
   Confirm the two SHA-256 hex strings match identically.

---

## 2. Installing Offline on the Café’s Windows Computer

1. Ensure the PC date and time in the Windows taskbar are accurate (required for trial/license clock integrity).
2. Plug in the pendrive and double-click `Menova Local-0.1.0-win-x64.exe`.
3. **Windows Defender SmartScreen Notice (Unsigned Build):**
   - Until H1 Technology signs releases with a commercial Authenticode/EV Code Signing certificate, Windows SmartScreen may display *"Windows protected your PC"*.
   - Click **More info** -> **Run anyway**.
4. Complete the NSIS installer wizard (`Next -> Install`).
   - Creates **Desktop shortcut** (`Menova Local`) and **Start Menu shortcut** (`Menova Local`).
   - Does not require an internet connection at any stage.
5. Safely eject the pendrive.

---

## 3. First-Launch Café Setup & 7-Day Trial

1. Launch **Menova Local** from the Desktop shortcut.
2. Open **Settings -> Café Setup**:
   - Enter Café Name, Street Address, City, Phone, Receipt Header/Footer, and save.
3. Open **Settings -> Users & Security**:
   - Create the **Owner** username & strong password (and Cashier account if staff operate the counter).
4. Open **Settings -> Licensing**:
   - Note the 16-character **Machine / Terminal Reference** (and record it in **Menova Vendor Manager**).
   - The **7-Day Trial** runs automatically (`Day 5` reminder, `Days 6–7` warning).
5. When activating after payment, paste the customer's signed Base64 token into **Settings -> Licensing -> Activate Offline License**.

---

## 4. Upgrades, Reinstalls & Data Persistence

- **Database & Backup Location (Windows):** `%APPDATA%\Menova Local\data\menova.db` and `%APPDATA%\Menova Local\backups\`
- **Upgrades / Reinstalls:** Running a newer `Menova Local-x.y.z-win-x64.exe` over an existing installation preserves `%APPDATA%\Menova Local` and automatically runs any new SQL migrations.
- **Uninstalling:** `deleteAppDataOnUninstall: false` ensures uninstalling Menova Local does **not** erase the café’s historical SQLite database or backups. Always create a manual backup in **Settings -> Backup & Restore** before major upgrades.

> **Windows 10 Support Notice:** Standard Microsoft support for Windows 10 ended in October 2025. Recommend Windows 11 64-bit (or ESU security updates), standard non-admin operator accounts for daily cashiers, and regular USB backup copies.
