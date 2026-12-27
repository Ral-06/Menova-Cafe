# Commercial Licensing & Ed25519 Key Custody Policy (`v0.1.0`)

Developed by **H1 Technology** — Customer Verification: [licenseService.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/src/services/licenseService.ts), [machineFingerprint.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/src/database/machineFingerprint.ts)  
Separate Vendor Tool: [/home/aayush/.gemini/antigravity/scratch/menova-vendor](file:///home/aayush/.gemini/antigravity/scratch/menova-vendor)

---

## 1. Production Keypair Architecture & Custody

| Artifact | Location | Scope | Permissions / Rule |
| --- | --- | --- | --- |
| **Production Private Key** | `/home/aayush/.menova-vendor/keys/menova-prod-private.pem` | **Vendor Offline Only** | `chmod 600`. Stored completely outside the `menova` repository and `release/` folder. Never distributed or bundled. |
| **Production Public Key** | `/home/aayush/.menova-vendor/keys/menova-prod-public.pem` & `DEFAULT_PUBLIC_KEY_PEM` in `licenseService.ts` | **Embedded in Customer App** | SPKI public key `MCowBQYDK2VwAyEALG8GeDYlb4ZrVrO9xTAv/Mgab/Cj3/XfThA3YB7Uv9w=` verifies signatures offline. |
| **Vendor Customer Ledger** | `/home/aayush/.menova-vendor/vendor-ledger.json` | **Vendor Offline Only** | Back up to encrypted external drive after issuing keys. |

---

## 2. Strict `machineFingerprint` Binding & Windows Stability

- **Fingerprint Computation (`getCurrentMachineFingerprint`):**
  - On Windows (`win32`), reads `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid` (`reg.exe`, cached once per process) combined with architecture (`win-guid|<guid>|<arch>`), hashed to a 16-character uppercase hex token via SHA-256 (`menova-hw-v1|...`). Falls back cleanly to normalized `hostname|platform|arch` on Linux/non-Windows or restricted terminals.
  - **Stability Guarantee:** Windows `MachineGuid` remains invariant across ordinary Windows 10/11 cumulative/feature updates, computer renames, and Menova Local uninstalls/reinstalls.
- **Activation & Launch Enforcement:**
  - Signed payloads bind: `licenseId`, `productId`, `cafeIdentifier`, **`machineFingerprint`**, `issuedAt`, `expiresAt`, and `isPerpetual`.
  - **On Activation (`activateLicense`):** Rejects tokens whose signature fails OR whose `machineFingerprint` does not match the live terminal (`bound to terminal X, not this computer Y`).
  - **On Every Subsequent Launch (`evaluateStatus`):** Re-verifies the Ed25519 signature of `licenses.license_key` AND re-checks `payload.machineFingerprint === liveFingerprint`. Copying `menova.db` onto an unauthorized PC locks operations immediately.
- **Supported License Plans:** `30`-day, `365`-day, custom-day, and `perpetual`.
- **Trial & Post-Expiry Access:**
  - 7-day trial starts automatically on first DB seed (`Days 1–4` normal, `Day 5` reminder, `Days 6–7` warning, `Day 8+` expired).
  - After expiry or mismatch: new POS/table/KOT/menu/inventory/purchase/expense/customer writes & thermal printing are blocked in both main-process IPC (`guardLicense()`) and UI, while **Activation (`Settings -> Licensing`)**, **Historical Orders**, **Reports & CSV/PDF Export**, and **Database Backup & Restore** remain accessible.

---

## 3. Issuing Keys via Menova Vendor Manager

Start the offline vendor manager (completely separate from customer Menova Local):

```bash
cd /home/aayush/.gemini/antigravity/scratch/menova-vendor
npm start
# Open http://127.0.0.1:4747 in local browser
```

1. Have the café owner open **Settings -> Licensing** and read their **Machine / Terminal Reference** (e.g., `A1B2C3D4E5F67890`).
2. Register the customer (`Café Name`, `Phone`, `Machine Fingerprint`, `Install Date`, `Payment Status`).
3. Choose **30-Day**, **365-Day**, or **Perpetual**, click **Sign & Issue License Key**, and click **Copy License Key**.
4. Send the Base64 token to the customer -> they paste it in **Settings -> Licensing -> Activate Offline License**.

---

## 4. Hardware Replacement Reissue Workflow

If a customer replaces their failed Windows PC or reinstalls Windows from scratch (which changes `MachineGuid`):
1. Install Menova Local on the replacement Windows PC and restore their backup `.db` via **Settings -> Backup & Restore** (or start fresh).
2. Notice Menova automatically locks if a restored active DB came from the old PC (`License is bound to terminal <OLD_ID>, not this computer <NEW_ID>`), while keeping **Settings -> Licensing** and Backup/Reports unlocked.
3. Ask the customer for the new **Machine / Terminal Reference** shown on the new PC.
4. In **Menova Vendor Manager**, open the customer record -> click **Issue Key**, select Reason **Hardware Replacement Reissue**, paste the new `Machine Fingerprint`, and generate a fresh signed `LIC-H1-XXXX` token.
5. Customer pastes the new token into **Settings -> Licensing** to reactivate immediately.

---

## 5. Honest Limitations of Offline Licensing

- **No Online Revocation:** Offline Ed25519 keys cannot be remotely revoked without issuing an app update/new database or using timed `30`/`365`-day keys that expire automatically.
- **Local Clock Dependency:** System clock tampering is mitigated via monotonic `last_seen_at` tracking (5-minute tolerance), not an internet NTP server. If a PC's CMOS battery dies and resets the clock to 2000/1970, the owner must restore the Windows date/time or reactivate.
- **Local Admin Threat Model:** Any software running purely offline on hardware physically controlled by an end-user can theoretically be reverse-engineered or patched in binary/OS layers; Ed25519 + runtime signature verification blocks casual key forgery, DB editing, and multi-PC file copying, not nation-state binary cracking.
