# Architecture — Menova Local

## Layered Architecture

Menova Local is a single-process-backend / sandboxed-renderer Electron desktop application with strict separation of concerns:

```text
React User Interface (src/app, src/modules, src/components, src/layouts)
        │  (window.menova typed bridge only)
        ▼
Context-Isolated Preload (electron/preload/index.ts)
        │  (explicitly enumerated IPC channels)
        ▼
Validated IPC Layer (electron/ipc/registerHandlers.ts)
        │  (senderFrame origin check + Zod schema validation)
        ▼
Application Services (src/services/*)
        │  (domain rules, audit logging, structured error logging)
        ▼
Repositories (src/database/repositories/*)
        │  (explicit SQLite transactions)
        ▼
SQLite Database (src/database/client.ts + Drizzle ORM + better-sqlite3)
```

## Security Controls

1. **Renderer Isolation:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false`.
2. **TypeScript Boundary Enforcement:** `tsconfig.web.json` excludes `src/database/**/*` and `src/services/**/*` so renderer code cannot accidentally import SQLite or filesystem modules.
3. **IPC Validation:** Every IPC channel verifies `event.senderFrame` origin and validates incoming payloads with Zod schemas before calling services. Errors are returned as structured `{ ok: false, error: { code, message } }` results.
4. **Navigation Hardening:** `setWindowOpenHandler` denies all popups, and `will-navigate` blocks navigation outside the local app origin.
5. **Content Security Policy:** Applied in the Electron main process via `session.defaultSession.webRequest.onHeadersReceived`.
6. **Single-Instance Lock:** `app.requestSingleInstanceLock()` prevents two concurrent processes from opening conflicting desktop windows against the same local user data directory.

## Money Representation Policy

All monetary calculations (activated in Phase 2+) use integer **paise** (`1 INR = 100 paise`) via `src/utils/money.ts` (`parseRupeesToPaise`, `formatPaiseAsInr`) to eliminate floating-point rounding errors.

## Future Integration Boundary (Menova Online)

All entities use UUID v4 primary keys (`text`) and ISO-8601 UTC timestamps (`created_at`, `updated_at`) so future cloud synchronization (`Menova Online`) can integrate cleanly without re-keying local records.
