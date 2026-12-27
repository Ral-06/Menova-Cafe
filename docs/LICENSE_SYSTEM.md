# License System — Menova Local

## Overview

Menova Local implements an offline-first software licensing system (`src/services/licenseService.ts`) using **Ed25519 asymmetric digital signatures**.

- **Private Key Isolation:** Only the Ed25519 **public** verification key (`DEFAULT_PUBLIC_KEY_PEM`) is bundled inside the desktop application. The private signing key is **never** bundled in Menova Local.
- **Offline Verification:** Once activated, licenses validate locally without requiring an internet connection.

## 7-Day Trial Lifecycle

- Starts automatically upon first database initialization (`trial_started_at`, `trial_ends_at = +7 days`).
- **Days 1–4 (`trial_normal`):** Uninterrupted full operation.
- **Day 5 (`trial_reminder`):** Banner reminder encouraging license activation.
- **Days 6–7 (`trial_warning`):** Escalated expiration warning banner.
- **Day 8+ (`expired`):** `businessOperationsLocked = true`. POS, Orders, Kitchen, Menu, Inventory, Purchases, Customers, and Expenses writes are blocked while **Settings → Licensing** and **Backup & Restore** remain accessible.

## Security Controls & Limitations

- **Clock Rollback Detection:** Tracks a monotonic `last_seen_at` timestamp in `licenses`. Rolling the system clock backwards by more than 5 minutes triggers `clockRollbackDetected = true` and locks operations until restored or licensed.
- **Computer Replacement Recovery:** Each database records a stable `machineFingerprint` reference (`Settings → Licensing`) so H1 Technology support can issue a replacement offline license for legitimate hardware migrations.
- **Honest Security Posture:** Local offline signature checks and clock-rollback detection are commercial compliance controls rather than an unbypassable DRM boundary on hardware where an end user controls the local clock and filesystem.

## Offline Admin License Issuance Utility

Product administrators generate keys and issue signed licenses offline via `scripts/issue-license.mjs`:

```bash
# Generate an Ed25519 admin keypair (keep private key strictly offline!)
node scripts/issue-license.mjs generate-keys

# Issue a perpetual or dated Base64 license token
node scripts/issue-license.mjs issue \
  --private-key ./menova-private.pem \
  --license-id LIC-0001 \
  --cafe "Roast & Bloom Cafe" \
  --perpetual
```
