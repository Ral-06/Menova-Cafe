import { app, BrowserWindow, Menu, nativeTheme, session } from 'electron';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { initializeDatabase, type DatabaseContext } from '@/database/client';
import { CafeRepository } from '@/database/repositories/cafeRepository';
import { CustomerRepository } from '@/database/repositories/customerRepository';
import { ExpenseRepository } from '@/database/repositories/expenseRepository';
import { InventoryRepository } from '@/database/repositories/inventoryRepository';
import { KitchenRepository } from '@/database/repositories/kitchenRepository';
import { MenuRepository } from '@/database/repositories/menuRepository';
import { OrderRepository } from '@/database/repositories/orderRepository';
import { PurchaseRepository } from '@/database/repositories/purchaseRepository';
import { SettingsRepository } from '@/database/repositories/settingsRepository';
import { TableRepository } from '@/database/repositories/tableRepository';
import { AuthService } from '@/services/authService';
import { BackupService } from '@/services/backupService';
import { CafeService } from '@/services/cafeService';
import { CustomerService } from '@/services/customerService';
import { ExpenseService } from '@/services/expenseService';
import { InventoryService } from '@/services/inventoryService';
import { KitchenService } from '@/services/kitchenService';
import { LicenseService } from '@/services/licenseService';
import { AppLogger } from '@/services/logger';
import { MenuService } from '@/services/menuService';
import { OrderService } from '@/services/orderService';
import { PurchaseService } from '@/services/purchaseService';
import { ReportService } from '@/services/reportService';
import { SystemService } from '@/services/systemService';
import { TableService } from '@/services/tableService';
import { registerIpcHandlers } from '@main/ipc/registerHandlers';
import { AppearanceService } from '@/services/appearanceService';
import { IPC_CHANNELS } from '@/types/ipc';

const WINDOW_BG_LIGHT = '#f8fafc';
const WINDOW_BG_DARK = '#0d1321';

let mainWindow: BrowserWindow | null = null;
let dbContext: DatabaseContext | null = null;
let logger: AppLogger | null = null;
let backupServiceRef: BackupService | null = null;
let appearanceServiceRef: AppearanceService | null = null;

// Optional isolated data dir for automated tests (never honored in packaged builds)
const customUserDataDir = process.env['MENOVA_USER_DATA_DIR'];
if (customUserDataDir && !app.isPackaged) {
  app.setPath('userData', customUserDataDir);
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
}

function resolveMigrationsFolder(): string {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'migrations');
  }
  const devPath = resolve(__dirname, '../../src/database/migrations');
  if (existsSync(devPath)) {
    return devPath;
  }
  return resolve(process.cwd(), 'src/database/migrations');
}

function resolvePreloadPath(): string {
  const cjsPath = join(__dirname, '../preload/index.cjs');
  if (existsSync(cjsPath)) {
    return cjsPath;
  }
  return join(__dirname, '../preload/index.js');
}

function setupCspHeaders(): void {
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL']);
  const csp = isDev
    ? [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        "connect-src 'self' ws://localhost:* http://localhost:* ws://127.0.0.1:* http://127.0.0.1:*"
      ].join('; ')
    : [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'"
      ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    });
  });
}

function createMainWindow(): void {
  const initialAppearance = appearanceServiceRef?.getState();
  const initialResolvedTheme =
    initialAppearance?.resolvedTheme ?? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    title: 'Menova Local — H1 Technology',
    backgroundColor: initialResolvedTheme === 'dark' ? WINDOW_BG_DARK : WINDOW_BG_LIGHT,
    webPreferences: {
      preload: resolvePreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false
    }
  });
  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
    const isAllowedDev = rendererUrl ? targetUrl.startsWith(rendererUrl) : false;
    const isAllowedProd = targetUrl.startsWith('file://');
    if (!isAllowedDev && !isAllowedProd) {
      event.preventDefault();
      logger?.warn('MainWindow', 'Blocked unexpected navigation', { targetUrl });
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logger?.fatal('MainWindow', 'Renderer process terminated unexpectedly', {
      reason: details.reason,
      exitCode: details.exitCode
    });
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (rendererUrl) {
    const devUrl = new URL(rendererUrl);
    devUrl.searchParams.set('menovaTheme', initialResolvedTheme);
    void mainWindow.loadURL(devUrl.toString());
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { menovaTheme: initialResolvedTheme }
    });
  }
}

function wireServicesForDb(
  ctx: DatabaseContext,
  appLogger: AppLogger,
  defaultBackupDir: string,
  onReopenDatabase: () => DatabaseContext
): BackupService {
  const cafeRepo = new CafeRepository(ctx.db);
  const settingsRepo = new SettingsRepository(ctx.db);
  const menuRepo = new MenuRepository(ctx.db);
  const tableRepo = new TableRepository(ctx.db);
  const customerRepo = new CustomerRepository(ctx.db);
  const orderRepo = new OrderRepository(ctx.db);
  const kitchenRepo = new KitchenRepository(ctx.db);
  const inventoryRepo = new InventoryRepository(ctx.db);
  const purchaseRepo = new PurchaseRepository(ctx.db);
  const expenseRepo = new ExpenseRepository(ctx.db);

  const cafeService = new CafeService(cafeRepo, settingsRepo, appLogger);
  const systemService = new SystemService(ctx, appLogger, app.getVersion());
  const menuService = new MenuService(menuRepo, appLogger);
  const tableService = new TableService(tableRepo, appLogger);
  const customerService = new CustomerService(customerRepo, appLogger);
  const orderService = new OrderService(orderRepo, appLogger);
  const kitchenService = new KitchenService(kitchenRepo, appLogger);
  const inventoryService = new InventoryService(inventoryRepo, appLogger);
  const purchaseService = new PurchaseService(purchaseRepo, appLogger);
  const expenseService = new ExpenseService(expenseRepo, appLogger);
  const reportService = new ReportService(ctx.db);
  const authService = new AuthService(ctx.db, appLogger);
  const licenseService = new LicenseService(ctx.db, appLogger);

  if (!backupServiceRef) {
    backupServiceRef = new BackupService(ctx, defaultBackupDir, appLogger, onReopenDatabase);
  } else {
    backupServiceRef.updateDatabaseContext(ctx);
  }

  registerIpcHandlers({
    cafeService,
    db: ctx.db,
    systemService,
    menuService,
    tableService,
    customerService,
    orderService,
    kitchenService,
    inventoryService,
    purchaseService,
    expenseService,
    reportService,
    authService,
    backupService: backupServiceRef,
    licenseService,
    appearanceService: appearanceServiceRef!,
    getMainWindow: () => mainWindow,
    logger: appLogger
  });

  return backupServiceRef;
}

function bootstrapServices(): void {
  const userDataDir = app.getPath('userData');
  logger = new AppLogger(join(userDataDir, 'logs'));
  appearanceServiceRef = new AppearanceService(
    join(userDataDir, 'appearance.json'),
    nativeTheme,
    logger
  );
  logger.info('Main', 'Starting Menova Local', {
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    userDataDir
  });

  const dbPath = join(userDataDir, 'data', 'menova.db');
  const defaultBackupDir = join(userDataDir, 'backups');
  const migrationsFolder = resolveMigrationsFolder();

  const reopenDatabase = (): DatabaseContext => {
    const freshCtx = initializeDatabase(dbPath, migrationsFolder);
    dbContext = freshCtx;
    if (logger) {
      wireServicesForDb(freshCtx, logger, defaultBackupDir, reopenDatabase);
    }
    return freshCtx;
  };

  dbContext = initializeDatabase(dbPath, migrationsFolder);
  const backupService = wireServicesForDb(dbContext, logger, defaultBackupDir, reopenDatabase);

  void backupService.runAutoDailyBackupIfNeeded().catch((err) => {
    logger?.warn('Main', 'Automatic daily backup skipped or failed', {
      error: err instanceof Error ? err.message : String(err)
    });
  });

  logger.info('Main', 'Database and IPC services initialized', { dbPath });
}

process.on('uncaughtException', (err) => {
  logger?.fatal('Process', `Uncaught exception: ${err.message}`, { stack: err.stack });
  console.error('[Menova Fatal]', err);
});

process.on('unhandledRejection', (reason) => {
  const message = reason instanceof Error ? reason.message : String(reason);
  const stack = reason instanceof Error ? reason.stack : undefined;
  logger?.error('Process', `Unhandled rejection: ${message}`, { stack });
  console.error('[Menova Rejection]', reason);
});

app.whenReady().then(() => {
  if (!singleInstanceLock) {
    return;
  }

  try {
    Menu.setApplicationMenu(null);
    setupCspHeaders();
    bootstrapServices();
    createMainWindow();

    nativeTheme.on('updated', () => {
      if (!appearanceServiceRef || !mainWindow || mainWindow.isDestroyed()) {
        return;
      }
      const nextState = appearanceServiceRef.getState();
      mainWindow.setBackgroundColor(
        nextState.resolvedTheme === 'dark' ? WINDOW_BG_DARK : WINDOW_BG_LIGHT
      );
      mainWindow.webContents.send(IPC_CHANNELS.APPEARANCE_CHANGED, nextState);
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger?.fatal('Main', `Startup failed: ${message}`, {
      stack: err instanceof Error ? err.stack : undefined
    });
    console.error('[Menova Startup Error]', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  logger?.info('Main', 'Application shutting down');
  dbContext?.close();
  dbContext = null;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
