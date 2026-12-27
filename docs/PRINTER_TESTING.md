# 58mm & 80mm Thermal Printer Validation Guide (`v0.1.0`)

**Implementation:** [receiptPrinter.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/src/services/receiptPrinter.ts), [printHandler.ts](file:///home/aayush/.gemini/antigravity/scratch/menova/electron/main/printHandler.ts)

---

## 1. Automated Receipt Formatting & Safety Audit (`Verified`)

Tested via `tests/unit/receiptPrinter.test.ts` and `tests/unit/productionAudit.test.ts`:

| Requirement | Expected Behavior | Status |
| --- | --- | --- |
| **58mm Paper Width** | `@page { size: 58mm auto; margin: 2mm; }`, `width: 52mm`, `10px` monospace | **Verified (HTML/CSS)** |
| **80mm Paper Width** | `@page { size: 80mm auto; margin: 2mm; }`, `width: 72mm`, `11px` monospace | **Verified (HTML/CSS)** |
| **Item Names & Quantities** | `2x <Product Name> (<Variant>)` with line totals aligned right | **Verified** |
| **Subtotal, Discount, Tax, Final Total** | Exact INR paise formatting (`Subtotal`, `Discount`, `Tax`, `TOTAL`, `PAID`, `DUE BALANCE`) | **Verified** |
| **Payment Method** | Displays `Cash`, `UPI`, `Split (Cash INR ... + UPI INR ...)`, `Credit / Due`, UTR Ref, & refund marker | **Verified** |
| **Date & Transaction Number** | IST (`Asia/Kolkata`) timestamp, `Bill: ...`, and distinct `Order: ...` number | **Verified** |
| **Long Item Names (80+ chars)** | `min-width: 0; word-break: break-word; overflow-wrap: anywhere;` wraps cleanly without pushing price off-paper | **Verified (HTML/CSS)** |
| **Large Orders (25+ items)** | Auto page height (`size: ... auto`) + `page-break-inside: avoid` per item row | **Verified (HTML/CSS)** |
| **Receipt & KOT Reprinting** | Bill reprint via `Orders -> Reprint` passes `*** REPRINT ***`; KOT reprint prints `*** REPRINT #N ***` | **Verified** |
| **HTML XSS Sanitization** | Special characters (`<script>`, `&`, quotes) escaped via `escapeHtml()` | **Verified** |
| **Spooler Error Honesty** | Missing OS printers or cancelled jobs throw explicit `DomainValidationError`; never falsely report printed | **Verified (Unit)** |

---

## 2. Physical USB Thermal Printer Verification Procedure (`Pending External Hardware`)

Do **not** mark physical printing passed until verified on real Windows USB thermal printers:

### Test Setup (Windows 10/11 PC)
1. Install official manufacturer Windows USB/Serial printer driver (e.g., Epson TM-T82/TM-T88, TVS RP-3200/RP-3160, Xprinter XP-80C / XP-58IIH).
2. Confirm printer appears cleanly in **Windows Settings -> Bluetooth & devices -> Printers & scanners** and prints a Windows Test Page.
3. In Menova **Settings -> Printers & Receipts**:
   - Click **Refresh Printers** and confirm the installed thermal printer appears in the selector.
   - Select **80mm** (or **58mm**), test both **Print Dialog** (`silent_print = false`) and **1-Click Silent Print** (`silent_print = true`).

### Physical Print Sign-Off Matrix (Fill On Site)

| Test Case | 58mm Printer Result | 80mm Printer Result |
| --- | --- | --- |
| 1. Crisp alignment, no left/right margin clipping of INR prices | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
| 2. Long 70-character product name wraps cleanly without cutting amount column | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
| 3. Large 25-item receipt cuts cleanly after footer without truncating early | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
| 4. Cash, UPI, Split (`Cash + UPI`), and Credit/Due bills show correct Method line | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
| 5. Historical bill reprint from **Orders -> Reprint** prints `*** REPRINT ***` header | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
| 6. Kitchen KOT print + **Kitchen -> Reprint** prints `*** REPRINT #1 ***` | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
| 7. Unplugging USB / Printer offline triggers clear error instead of silent success | [ ] **Pending Hardware** | [ ] **Pending Hardware** |
