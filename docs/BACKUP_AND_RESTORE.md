# Backup and Restore — Menova Local

## Architecture & Guarantees

- **Safe WAL Backup:** Uses `better-sqlite3`'s `sqlite.backup(destinationPath)` API (`src/services/backupService.ts`), which safely snapshots an active WAL-mode database without blocking transactions or blindly copying open `.db-wal` sidecars.
- **Mandatory Integrity Verification:** Every backup created or listed runs `PRAGMA integrity_check(1)` and verifies `schema_migrations` (`migrationsCount >= 1`) via a read-only check before marking `integrityOk: true`.
- **Automatic Daily Backup & Rotation:** Runs non-blocking on application startup when `backup.auto_daily_enabled = 'true'`. Automatically prunes oldest `menova-auto-YYYY-MM-DD.db` files beyond `backup.retention_days` (default `14`).
- **USB / External Drive Backup:** Configure `backup.destination_dir` in **Settings → Backup & Restore** (including picking an external USB drive folder via OS directory picker).
- **Pre-Restore Safety Snapshot:** Before overwriting the live database during `restoreBackup()`, Menova automatically captures a `menova-pre-restore-<timestamp>.db` backup of the current database, closes the connection, removes stale `-wal`/`-shm` sidecars, replaces `menova.db`, reopens & re-runs Drizzle migrations, and writes a `DATABASE_RESTORED` audit entry. If restore fails midway, it automatically rolls back to the pre-restore safety snapshot.

## Recovery Procedure

1. Open **Settings → Backup & Restore**.
2. Review the verified backup list (or select your external USB backup folder via **Browse USB / Folder**).
3. Click **Restore** on a `Verified` backup entry.
4. Read and confirm the **Confirm Database Restore?** prompt.
5. Verify your data across Dashboard and Orders; your prior database remains recoverable in the `pre_restore` safety backup file.

## Wiping Business Data

Open **Settings → Backup & Restore → Wipe Business Data** to clear café records, staff accounts,
settings, and audit history and return the app to first-time setup. The app requires explicit
consent and the typed confirmation `WIPE`. The wipe preserves the activated license and does not
delete backup files. Existing backups may still contain the removed data and can restore it.
