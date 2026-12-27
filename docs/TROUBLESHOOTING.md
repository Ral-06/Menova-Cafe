# Troubleshooting — Menova Local

## Common Issues

### 1. `electron` binary missing after `npm install`
If npm install scripts were restricted by npm's `allowScripts` configuration, run:
```bash
node node_modules/electron/install.js
```

### 2. Application already running / Window does not open
Menova Local enforces a single-instance lock to protect the local SQLite database. Check Task Manager (Windows) or `ps aux | grep electron` (Linux) and bring the existing window forward.

### 3. Where are logs stored?
Open **Settings → System & Logs** to view live log entries and the exact `logFilePath`, or inspect:
- Windows: `%APPDATA%\Menova Local\logs\menova-YYYY-MM-DD.log`
- Linux: `~/.config/Menova Local/logs/menova-YYYY-MM-DD.log`

### 4. Playwright E2E fails on headless Linux with missing X server
Run via `xvfb-run`:
```bash
xvfb-run -a npm run test:e2e
```
