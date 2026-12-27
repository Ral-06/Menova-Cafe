import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { ZodError } from 'zod';
import { IPC_CHANNELS, type IpcResult, type ReportDateRangeInput } from '@/types/ipc';
import type { PermissionKey } from '@/types/models';
import { wipeBusinessData } from '@/database/client';
import type { MenovaDb } from '@/database/client';
import { logsGetRecentSchema, rendererErrorSchema } from '@/utils/validation';
import { AuthorizationError, type AuthService } from '@/services/authService';
import type { BackupService } from '@/services/backupService';
import { CafeService, DomainValidationError } from '@/services/cafeService';
import type { CustomerService } from '@/services/customerService';
import type { ExpenseService } from '@/services/expenseService';
import type { InventoryService } from '@/services/inventoryService';
import type { KitchenService } from '@/services/kitchenService';
import type { LicenseService } from '@/services/licenseService';
import type { AppLogger } from '@/services/logger';
import type { MenuService } from '@/services/menuService';
import type { OrderService } from '@/services/orderService';
import type { PurchaseService } from '@/services/purchaseService';
import { buildKitchenTicketHtml, buildOrderReceiptHtml } from '@/services/receiptPrinter';
import type { ReportService } from '@/services/reportService';
import type { SystemService } from '@/services/systemService';
import type { TableService } from '@/services/tableService';
import type { AppearanceService } from '@/services/appearanceService';
import { executeThermalPrint, listSystemPrinters } from '../main/printHandler';

function isAuthorizedSender(event: IpcMainInvokeEvent): boolean {
  const frameUrl = event.senderFrame?.url ?? '';
  if (!frameUrl) {
    return false;
  }
  if (frameUrl.startsWith('file://')) {
    return true;
  }
  if (!process.env['ELECTRON_RENDERER_URL']) {
    return false;
  }
  try {
    const allowedOrigin = new URL(process.env['ELECTRON_RENDERER_URL']).origin;
    const senderOrigin = new URL(frameUrl).origin;
    return allowedOrigin === senderOrigin;
  } catch {
    return false;
  }
}

async function handleIpc<T>(
  event: IpcMainInvokeEvent,
  channel: string,
  logger: AppLogger,
  fn: () => T | Promise<T>
): Promise<IpcResult<T>> {
  if (!isAuthorizedSender(event)) {
    logger.warn('IPC', `Blocked unauthorized IPC sender on ${channel}`, {
      url: event.senderFrame?.url ?? 'unknown'
    });
    return {
      ok: false,
      error: {
        code: 'UNAUTHORIZED_SENDER',
        message: 'IPC request origin is not permitted.'
      }
    };
  }

  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        ok: false,
        error: {
          code: 'UNAUTHORIZED',
          message: err.message
        }
      };
    }

    if (err instanceof DomainValidationError) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: err.message,
          details: err.details
        }
      };
    }

    if (err instanceof ZodError) {
      return {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? 'Invalid input payload.',
          details: err.flatten()
        }
      };
    }

    const message = err instanceof Error ? err.message : 'Unexpected internal error.';
    logger.error('IPC', `Unhandled error in ${channel}: ${message}`, {
      stack: err instanceof Error ? err.stack : undefined
    });
    return {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message
      }
    };
  }
}

export function registerIpcHandlers(deps: {
  cafeService: CafeService;
  db: MenovaDb;
  systemService: SystemService;
  menuService: MenuService;
  tableService: TableService;
  customerService: CustomerService;
  orderService: OrderService;
  kitchenService: KitchenService;
  inventoryService: InventoryService;
  purchaseService: PurchaseService;
  expenseService: ExpenseService;
  reportService: ReportService;
  authService: AuthService;
  backupService: BackupService;
  licenseService: LicenseService;
  appearanceService: AppearanceService;
  getMainWindow?: () => BrowserWindow | null;
  logger: AppLogger;
}): void {
  const {
    cafeService,
    db,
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
    backupService,
    licenseService,
    appearanceService,
    getMainWindow,
    logger
  } = deps;

  const guardLicense = (): void => {
    const status = licenseService.evaluateStatus();
    if (status.businessOperationsLocked) {
      throw new DomainValidationError(status.statusMessage);
    }
  };

  const guardPermission = (perm: PermissionKey): void => {
    authService.requirePermission(perm);
  };

  const guardAnyPermission = (perms: PermissionKey[]): void => {
    const session = authService.getSessionState();
    if (!session.hasUsers) return;
    if (!session.authenticated || !session.currentUser) {
      throw new AuthorizationError('Authentication required. Please sign in.');
    }
    if (!perms.some((p) => session.permissions.includes(p))) {
      throw new AuthorizationError(`Permission denied: requires ${perms.join(' or ')}.`);
    }
  };

  for (const channel of Object.values(IPC_CHANNELS)) {
    ipcMain.removeHandler(channel);
  }

  // Phase 1: Core, Settings & Logs
  ipcMain.handle(IPC_CHANNELS.APP_GET_HEALTH, (event) =>
    handleIpc(event, IPC_CHANNELS.APP_GET_HEALTH, logger, () => systemService.getHealth())
  );

  ipcMain.handle(IPC_CHANNELS.CAFE_GET_PROFILE, (event) =>
    handleIpc(event, IPC_CHANNELS.CAFE_GET_PROFILE, logger, () => cafeService.getProfile())
  );

  ipcMain.handle(IPC_CHANNELS.CAFE_SAVE_PROFILE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.CAFE_SAVE_PROFILE, logger, () => {
      guardPermission('settings.manage');
      return cafeService.saveProfile(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET_ALL, (event) =>
    handleIpc(event, IPC_CHANNELS.SETTINGS_GET_ALL, logger, () => cafeService.getAllSettings())
  );

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE_BATCH, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.SETTINGS_UPDATE_BATCH, logger, () => {
      guardPermission('settings.manage');
      return cafeService.updateSettingsBatch(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.SETTINGS_WIPE_BUSINESS_DATA, (event) =>
    handleIpc(event, IPC_CHANNELS.SETTINGS_WIPE_BUSINESS_DATA, logger, () => {
      guardPermission('settings.manage');
      wipeBusinessData(db);
      logger.info('Settings', 'Business and setup data wiped; license and backup files preserved.');
      return { wiped: true as const };
    })
  );

  ipcMain.handle(IPC_CHANNELS.LOGS_GET_RECENT, (event, limitArg?: unknown) =>
    handleIpc(event, IPC_CHANNELS.LOGS_GET_RECENT, logger, () => {
      guardPermission('settings.manage');
      const parsed = logsGetRecentSchema.parse(
        limitArg === undefined ? undefined : { limit: limitArg }
      );
      return logger.getRecent(parsed.limit);
    })
  );

  ipcMain.handle(IPC_CHANNELS.LOGS_REPORT_RENDERER_ERROR, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.LOGS_REPORT_RENDERER_ERROR, logger, () => {
      const parsed = rendererErrorSchema.parse(input);
      logger.error(`Renderer:${parsed.scope}`, parsed.message, {
        stack: parsed.stack
      });
      return { logged: true as const };
    })
  );

  // Phase 2: Menu
  ipcMain.handle(IPC_CHANNELS.MENU_LIST_CATEGORIES, (event, includeArchived?: unknown) =>
    handleIpc(event, IPC_CHANNELS.MENU_LIST_CATEGORIES, logger, () => {
      guardAnyPermission(['pos.operate', 'menu.manage']);
      return menuService.listCategories(Boolean(includeArchived));
    })
  );

  ipcMain.handle(IPC_CHANNELS.MENU_SAVE_CATEGORY, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.MENU_SAVE_CATEGORY, logger, () => {
      guardLicense();
      guardPermission('menu.manage');
      return menuService.saveCategory(input);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.MENU_ARCHIVE_CATEGORY,
    (event, categoryId: unknown, restore?: unknown) =>
      handleIpc(event, IPC_CHANNELS.MENU_ARCHIVE_CATEGORY, logger, () => {
        guardLicense();
        guardPermission('menu.manage');
        return menuService.archiveCategory(categoryId, Boolean(restore));
      })
  );

  ipcMain.handle(IPC_CHANNELS.MENU_LIST_PRODUCTS, (event, includeArchived?: unknown) =>
    handleIpc(event, IPC_CHANNELS.MENU_LIST_PRODUCTS, logger, () => {
      guardAnyPermission(['pos.operate', 'menu.manage']);
      return menuService.listProducts(Boolean(includeArchived));
    })
  );

  ipcMain.handle(IPC_CHANNELS.MENU_SAVE_PRODUCT, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.MENU_SAVE_PRODUCT, logger, () => {
      guardLicense();
      guardPermission('menu.manage');
      return menuService.saveProduct(input);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.MENU_TOGGLE_PRODUCT_AVAILABILITY,
    (event, productId: unknown, isAvailable: unknown) =>
      handleIpc(event, IPC_CHANNELS.MENU_TOGGLE_PRODUCT_AVAILABILITY, logger, () => {
        guardLicense();
        guardPermission('menu.manage');
        return menuService.toggleAvailability(productId, isAvailable);
      })
  );

  ipcMain.handle(
    IPC_CHANNELS.MENU_ARCHIVE_PRODUCT,
    (event, productId: unknown, restore?: unknown) =>
      handleIpc(event, IPC_CHANNELS.MENU_ARCHIVE_PRODUCT, logger, () => {
        guardLicense();
        guardPermission('menu.manage');
        return menuService.archiveProduct(productId, Boolean(restore));
      })
  );

  // Phase 2: Halls & Tables
  ipcMain.handle(IPC_CHANNELS.TABLES_LIST_HALLS, (event, includeArchived?: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_LIST_HALLS, logger, () => {
      guardAnyPermission(['pos.operate', 'tables.manage', 'kitchen.operate']);
      return tableService.listHalls(Boolean(includeArchived));
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_SAVE_HALL, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_SAVE_HALL, logger, () => {
      guardLicense();
      guardPermission('tables.manage');
      return tableService.saveHall(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_ARCHIVE_HALL, (event, hallId: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_ARCHIVE_HALL, logger, () => {
      guardLicense();
      guardPermission('tables.manage');
      return tableService.archiveHall(hallId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_LIST_TABLES, (event, includeArchived?: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_LIST_TABLES, logger, () => {
      guardAnyPermission(['pos.operate', 'tables.manage', 'kitchen.operate']);
      return tableService.listTables(Boolean(includeArchived));
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_SAVE_TABLE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_SAVE_TABLE, logger, () => {
      guardLicense();
      guardPermission('tables.manage');
      return tableService.saveTable(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_SET_STATUS, (event, tableId: unknown, status: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_SET_STATUS, logger, () => {
      guardLicense();
      guardPermission('tables.manage');
      return tableService.setTableStatus(tableId, status);
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_ARCHIVE_TABLE, (event, tableId: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_ARCHIVE_TABLE, logger, () => {
      guardLicense();
      guardPermission('tables.manage');
      return tableService.archiveTable(tableId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.TABLES_CLOSE_TABLE, (event, tableId: unknown) =>
    handleIpc(event, IPC_CHANNELS.TABLES_CLOSE_TABLE, logger, () => {
      guardLicense();
      guardPermission('tables.manage');
      return tableService.closeTable(tableId);
    })
  );

  // Phase 2: Customers & Dues
  ipcMain.handle(
    IPC_CHANNELS.CUSTOMERS_LIST,
    (event, search?: unknown, onlyWithDues?: unknown) =>
      handleIpc(event, IPC_CHANNELS.CUSTOMERS_LIST, logger, () => {
        guardAnyPermission(['pos.operate', 'customers.manage']);
        return customerService.list(typeof search === 'string' ? search : '', Boolean(onlyWithDues));
      })
  );

  ipcMain.handle(IPC_CHANNELS.CUSTOMERS_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.CUSTOMERS_SAVE, logger, () => {
      guardLicense();
      guardPermission('customers.manage');
      return customerService.save(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.CUSTOMERS_GET_LEDGER, (event, customerId: unknown) =>
    handleIpc(event, IPC_CHANNELS.CUSTOMERS_GET_LEDGER, logger, () => {
      guardAnyPermission(['pos.operate', 'customers.manage']);
      return customerService.getLedger(customerId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.CUSTOMERS_SETTLE_DUE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.CUSTOMERS_SETTLE_DUE, logger, () => {
      guardLicense();
      guardPermission('customers.manage');
      return customerService.settleDue(input);
    })
  );

  // Phase 2: Orders, Billing & Payments
  ipcMain.handle(IPC_CHANNELS.ORDERS_LIST, (event, filter?: unknown) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_LIST, logger, () => {
      guardPermission('pos.operate');
      return orderService.listOrders(filter);
    })
  );

  ipcMain.handle(IPC_CHANNELS.ORDERS_GET_BY_ID, (event, orderId: unknown) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_GET_BY_ID, logger, () => {
      guardPermission('pos.operate');
      return orderService.getOrderById(orderId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.ORDERS_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_SAVE, logger, () => {
      guardLicense();
      guardPermission('pos.operate');
      return orderService.saveOrder(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.ORDERS_RECORD_PAYMENT, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_RECORD_PAYMENT, logger, () => {
      guardLicense();
      guardPermission('pos.operate');
      return orderService.recordPayment(input);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.ORDERS_UPDATE_STATUS,
    (event, orderId: unknown, nextStatus: unknown) =>
      handleIpc(event, IPC_CHANNELS.ORDERS_UPDATE_STATUS, logger, () => {
        guardLicense();
        guardPermission('pos.operate');
        return orderService.updateStatus(orderId, nextStatus);
      })
  );

  ipcMain.handle(
    IPC_CHANNELS.ORDERS_TRANSFER_TABLE,
    (event, orderId: unknown, targetTableId: unknown) =>
      handleIpc(event, IPC_CHANNELS.ORDERS_TRANSFER_TABLE, logger, () => {
        guardLicense();
        guardPermission('pos.operate');
        return orderService.transferTable(orderId, targetTableId);
      })
  );

  ipcMain.handle(
    IPC_CHANNELS.ORDERS_MERGE_TABLES,
    (event, sourceOrderId: unknown, targetOrderId: unknown) =>
      handleIpc(event, IPC_CHANNELS.ORDERS_MERGE_TABLES, logger, () => {
        guardLicense();
        guardPermission('pos.operate');
        return orderService.mergeTables(sourceOrderId, targetOrderId);
      })
  );

  ipcMain.handle(IPC_CHANNELS.ORDERS_CANCEL, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_CANCEL, logger, () => {
      guardLicense();
      guardPermission('orders.cancel');
      return orderService.cancelOrder(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.ORDERS_REFUND, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_REFUND, logger, () => {
      guardLicense();
      guardPermission('orders.refund');
      return orderService.refundOrder(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.ORDERS_DASHBOARD_SUMMARY, (event) =>
    handleIpc(event, IPC_CHANNELS.ORDERS_DASHBOARD_SUMMARY, logger, () => {
      authService.requireAuthenticated();
      return orderService.getDashboardSummary();
    })
  );

  // Phase 3: Kitchen Order Tickets
  ipcMain.handle(IPC_CHANNELS.KITCHEN_LIST_TICKETS, (event, filter?: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_LIST_TICKETS, logger, () => {
      guardAnyPermission(['kitchen.operate', 'pos.operate']);
      return kitchenService.listTickets(filter);
    })
  );

  ipcMain.handle(IPC_CHANNELS.KITCHEN_GET_BY_ORDER, (event, orderId: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_GET_BY_ORDER, logger, () => {
      guardAnyPermission(['kitchen.operate', 'pos.operate']);
      return kitchenService.getByOrder(orderId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.KITCHEN_CREATE_TICKET, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_CREATE_TICKET, logger, () => {
      guardLicense();
      guardPermission('kitchen.operate');
      return kitchenService.createTicket(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.KITCHEN_UPDATE_STATUS, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_UPDATE_STATUS, logger, () => {
      guardLicense();
      guardPermission('kitchen.operate');
      return kitchenService.updateStatus(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.KITCHEN_CANCEL_TICKET, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_CANCEL_TICKET, logger, () => {
      guardLicense();
      guardPermission('kitchen.operate');
      return kitchenService.cancelTicket(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.KITCHEN_CANCEL_ITEM, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_CANCEL_ITEM, logger, () => {
      guardLicense();
      guardPermission('kitchen.operate');
      return kitchenService.cancelTicketItem(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.KITCHEN_RECORD_REPRINT, (event, ticketId: unknown) =>
    handleIpc(event, IPC_CHANNELS.KITCHEN_RECORD_REPRINT, logger, () => {
      guardLicense();
      guardPermission('kitchen.operate');
      return kitchenService.recordReprint(ticketId);
    })
  );

  // Phase 4: Inventory, Recipes, Purchases & Suppliers
  ipcMain.handle(IPC_CHANNELS.INVENTORY_LIST_INGREDIENTS, (event, includeArchived?: unknown) =>
    handleIpc(event, IPC_CHANNELS.INVENTORY_LIST_INGREDIENTS, logger, () => {
      guardAnyPermission(['inventory.manage', 'purchases.manage']);
      return inventoryService.listIngredients(Boolean(includeArchived));
    })
  );

  ipcMain.handle(IPC_CHANNELS.INVENTORY_SAVE_INGREDIENT, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.INVENTORY_SAVE_INGREDIENT, logger, () => {
      guardLicense();
      guardPermission('inventory.manage');
      return inventoryService.saveIngredient(input);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.INVENTORY_ARCHIVE_INGREDIENT,
    (event, ingredientId: unknown, restore?: unknown) =>
      handleIpc(event, IPC_CHANNELS.INVENTORY_ARCHIVE_INGREDIENT, logger, () => {
        guardLicense();
        guardPermission('inventory.manage');
        return inventoryService.archiveIngredient(ingredientId, Boolean(restore));
      })
  );

  ipcMain.handle(IPC_CHANNELS.INVENTORY_ADJUST_STOCK, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.INVENTORY_ADJUST_STOCK, logger, () => {
      guardLicense();
      guardPermission('inventory.manage');
      return inventoryService.adjustStock(input);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.INVENTORY_LIST_MOVEMENTS,
    (event, ingredientId?: unknown, limit?: unknown) =>
      handleIpc(event, IPC_CHANNELS.INVENTORY_LIST_MOVEMENTS, logger, () => {
        guardPermission('inventory.manage');
        return inventoryService.listMovements(
          ingredientId,
          typeof limit === 'number' ? limit : 150
        );
      })
  );

  ipcMain.handle(IPC_CHANNELS.RECIPES_LIST, (event, includeInactive?: unknown) =>
    handleIpc(event, IPC_CHANNELS.RECIPES_LIST, logger, () => {
      guardPermission('inventory.manage');
      return inventoryService.listRecipes(Boolean(includeInactive));
    })
  );

  ipcMain.handle(IPC_CHANNELS.RECIPES_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.RECIPES_SAVE, logger, () => {
      guardLicense();
      guardPermission('inventory.manage');
      return inventoryService.saveRecipe(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.RECIPES_DEACTIVATE, (event, recipeId: unknown) =>
    handleIpc(event, IPC_CHANNELS.RECIPES_DEACTIVATE, logger, () => {
      guardLicense();
      guardPermission('inventory.manage');
      return inventoryService.deactivateRecipe(recipeId);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.SUPPLIERS_LIST,
    (event, search?: unknown, onlyWithDues?: unknown) =>
      handleIpc(event, IPC_CHANNELS.SUPPLIERS_LIST, logger, () => {
        guardPermission('purchases.manage');
        return purchaseService.listSuppliers(
          typeof search === 'string' ? search : '',
          Boolean(onlyWithDues)
        );
      })
  );

  ipcMain.handle(IPC_CHANNELS.SUPPLIERS_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.SUPPLIERS_SAVE, logger, () => {
      guardLicense();
      guardPermission('purchases.manage');
      return purchaseService.saveSupplier(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.SUPPLIERS_GET_LEDGER, (event, supplierId: unknown) =>
    handleIpc(event, IPC_CHANNELS.SUPPLIERS_GET_LEDGER, logger, () => {
      guardPermission('purchases.manage');
      return purchaseService.getSupplierDetails(supplierId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.SUPPLIERS_RECORD_PAYMENT, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.SUPPLIERS_RECORD_PAYMENT, logger, () => {
      guardLicense();
      guardPermission('purchases.manage');
      return purchaseService.recordSupplierPayment(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.PURCHASES_LIST, (event, filter?: unknown) =>
    handleIpc(event, IPC_CHANNELS.PURCHASES_LIST, logger, () => {
      guardPermission('purchases.manage');
      return purchaseService.listPurchases(filter);
    })
  );

  ipcMain.handle(IPC_CHANNELS.PURCHASES_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.PURCHASES_SAVE, logger, () => {
      guardLicense();
      guardPermission('purchases.manage');
      return purchaseService.savePurchase(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.PURCHASES_CONFIRM, (event, purchaseId: unknown) =>
    handleIpc(event, IPC_CHANNELS.PURCHASES_CONFIRM, logger, () => {
      guardLicense();
      guardPermission('purchases.manage');
      return purchaseService.confirmPurchase(purchaseId);
    })
  );

  ipcMain.handle(IPC_CHANNELS.PURCHASES_REVERSE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.PURCHASES_REVERSE, logger, () => {
      guardLicense();
      guardPermission('purchases.manage');
      return purchaseService.reversePurchase(input);
    })
  );

  // Phase 5: Expenses
  ipcMain.handle(IPC_CHANNELS.EXPENSES_LIST_CATEGORIES, (event, includeArchived?: unknown) =>
    handleIpc(event, IPC_CHANNELS.EXPENSES_LIST_CATEGORIES, logger, () => {
      guardPermission('expenses.manage');
      return expenseService.listCategories(Boolean(includeArchived));
    })
  );

  ipcMain.handle(IPC_CHANNELS.EXPENSES_SAVE_CATEGORY, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.EXPENSES_SAVE_CATEGORY, logger, () => {
      guardLicense();
      guardPermission('expenses.manage');
      return expenseService.saveCategory(input, authService.getActorName());
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.EXPENSES_ARCHIVE_CATEGORY,
    (event, categoryId: unknown, restore?: unknown) =>
      handleIpc(event, IPC_CHANNELS.EXPENSES_ARCHIVE_CATEGORY, logger, () => {
        guardLicense();
        guardPermission('expenses.manage');
        return expenseService.archiveCategory(categoryId, Boolean(restore), authService.getActorName());
      })
  );

  ipcMain.handle(IPC_CHANNELS.EXPENSES_LIST, (event, filter?: unknown) =>
    handleIpc(event, IPC_CHANNELS.EXPENSES_LIST, logger, () => {
      guardPermission('expenses.manage');
      return expenseService.listExpenses(filter);
    })
  );

  ipcMain.handle(IPC_CHANNELS.EXPENSES_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.EXPENSES_SAVE, logger, () => {
      guardLicense();
      guardPermission('expenses.manage');
      return expenseService.saveExpense(input, authService.getActorName());
    })
  );

  ipcMain.handle(IPC_CHANNELS.EXPENSES_CANCEL, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.EXPENSES_CANCEL, logger, () => {
      guardLicense();
      guardPermission('expenses.manage');
      return expenseService.cancelExpense(input, authService.getActorName());
    })
  );

  // Phase 6: Reports & Exports
  ipcMain.handle(IPC_CHANNELS.REPORTS_GENERATE, (event, range: unknown) =>
    handleIpc(event, IPC_CHANNELS.REPORTS_GENERATE, logger, () => {
      guardPermission('reports.view');
      return reportService.generateComprehensiveReport(range);
    })
  );

  ipcMain.handle(IPC_CHANNELS.REPORTS_EXPORT_CSV, (event, range: unknown, section: unknown) =>
    handleIpc(event, IPC_CHANNELS.REPORTS_EXPORT_CSV, logger, async () => {
      guardPermission('reports.view');
      const sec =
        section === 'sales' ||
        section === 'expenses' ||
        section === 'dues' ||
        section === 'inventory' ||
        section === 'products'
          ? section
          : 'sales';
      const r = range as ReportDateRangeInput;
      const win = getMainWindow?.() ?? null;
      const dialogOpts = {
        title: `Export Menova ${sec.toUpperCase()} Report (CSV)`,
        defaultPath: `menova-${sec}-${r?.fromDate ?? 'report'}-to-${r?.toDate ?? 'report'}.csv`,
        filters: [{ name: 'CSV Files', extensions: ['csv'] }]
      };
      const result = win
        ? await dialog.showSaveDialog(win, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts);
      if (result.canceled || !result.filePath) {
        return { filePath: null, cancelled: true };
      }
      reportService.exportCsvToFile(range, sec, result.filePath);
      return { filePath: result.filePath, cancelled: false };
    })
  );

  ipcMain.handle(IPC_CHANNELS.REPORTS_EXPORT_PDF, (event, range: unknown) =>
    handleIpc(event, IPC_CHANNELS.REPORTS_EXPORT_PDF, logger, async () => {
      guardPermission('reports.view');
      const r = range as ReportDateRangeInput;
      const win = getMainWindow?.() ?? null;
      const dialogOpts = {
        title: 'Export Menova Comprehensive Business Report (PDF)',
        defaultPath: `menova-report-${r?.fromDate ?? 'start'}-to-${r?.toDate ?? 'end'}.pdf`,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }]
      };
      const result = win
        ? await dialog.showSaveDialog(win, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts);
      if (result.canceled || !result.filePath) {
        return { filePath: null, cancelled: true };
      }
      const cafe = cafeService.getProfile();
      await reportService.exportPdfToFile(range, cafe, result.filePath);
      return { filePath: result.filePath, cancelled: false };
    })
  );

  // Phase 7: Authentication, Users, Backups & Licensing
  ipcMain.handle(IPC_CHANNELS.AUTH_GET_SESSION, (event) =>
    handleIpc(event, IPC_CHANNELS.AUTH_GET_SESSION, logger, () => authService.getSessionState())
  );

  ipcMain.handle(IPC_CHANNELS.AUTH_SETUP_OWNER, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.AUTH_SETUP_OWNER, logger, () => authService.setupOwner(input))
  );

  ipcMain.handle(IPC_CHANNELS.AUTH_LOGIN, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.AUTH_LOGIN, logger, () => authService.login(input))
  );

  ipcMain.handle(IPC_CHANNELS.AUTH_LOGOUT, (event) =>
    handleIpc(event, IPC_CHANNELS.AUTH_LOGOUT, logger, () => authService.logout())
  );

  ipcMain.handle(IPC_CHANNELS.AUTH_CHANGE_PASSWORD, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.AUTH_CHANGE_PASSWORD, logger, () =>
      authService.changePassword(input)
    )
  );

  ipcMain.handle(IPC_CHANNELS.USERS_LIST, (event) =>
    handleIpc(event, IPC_CHANNELS.USERS_LIST, logger, () => {
      guardPermission('users.manage');
      return authService.listUsers();
    })
  );

  ipcMain.handle(IPC_CHANNELS.USERS_SAVE, (event, input: unknown) =>
    handleIpc(event, IPC_CHANNELS.USERS_SAVE, logger, () => {
      guardPermission('users.manage');
      return authService.saveUser(input);
    })
  );

  ipcMain.handle(IPC_CHANNELS.USERS_GET_ROLE_PERMISSIONS, (event) =>
    handleIpc(event, IPC_CHANNELS.USERS_GET_ROLE_PERMISSIONS, logger, () => {
      guardPermission('users.manage');
      return authService.getRolePermissions();
    })
  );

  ipcMain.handle(IPC_CHANNELS.BACKUPS_LIST, (event) =>
    handleIpc(event, IPC_CHANNELS.BACKUPS_LIST, logger, () => {
      guardPermission('backup.manage');
      return backupService.listBackups();
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.BACKUPS_CREATE,
    (event, params?: { kind?: 'manual' | 'pre_update'; destinationDir?: string }) =>
      handleIpc(event, IPC_CHANNELS.BACKUPS_CREATE, logger, () => {
        guardPermission('backup.manage');
        const kind = params?.kind === 'pre_update' ? 'pre_update' : 'manual';
        return backupService.createBackup(kind, params?.destinationDir);
      })
  );

  ipcMain.handle(IPC_CHANNELS.BACKUPS_CHOOSE_FOLDER, (event) =>
    handleIpc(event, IPC_CHANNELS.BACKUPS_CHOOSE_FOLDER, logger, async () => {
      guardPermission('backup.manage');
      const win = getMainWindow?.() ?? null;
      const dialogOpts = {
        title: 'Choose Backup Folder (Local or USB Drive)',
        properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[]
      };
      const result = win
        ? await dialog.showOpenDialog(win, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
      if (result.canceled || result.filePaths.length === 0) {
        return { folderPath: null, cancelled: true };
      }
      return { folderPath: result.filePaths[0] ?? null, cancelled: false };
    })
  );

  ipcMain.handle(IPC_CHANNELS.BACKUPS_CHOOSE_RESTORE_FILE, (event) =>
    handleIpc(event, IPC_CHANNELS.BACKUPS_CHOOSE_RESTORE_FILE, logger, async () => {
      guardPermission('backup.manage');
      const win = getMainWindow?.() ?? null;
      const dialogOpts = {
        title: 'Select Menova SQLite Backup File (.db)',
        properties: ['openFile'] as ('openFile')[],
        filters: [{ name: 'SQLite Database', extensions: ['db'] }]
      };
      const result = win
        ? await dialog.showOpenDialog(win, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
      if (result.canceled || result.filePaths.length === 0 || !result.filePaths[0]) {
        return { file: null, cancelled: true };
      }
      return {
        file: backupService.inspectBackupFile(result.filePaths[0]),
        cancelled: false
      };
    })
  );

  ipcMain.handle(IPC_CHANNELS.BACKUPS_RESTORE, (event, backupFilePath: unknown) =>
    handleIpc(event, IPC_CHANNELS.BACKUPS_RESTORE, logger, () => {
      guardPermission('backup.manage');
      if (typeof backupFilePath !== 'string' || !backupFilePath.trim()) {
        throw new DomainValidationError('Valid backup file path is required.');
      }
      return backupService.restoreBackup(backupFilePath.trim());
    })
  );

  ipcMain.handle(IPC_CHANNELS.LICENSE_GET_STATUS, (event) =>
    handleIpc(event, IPC_CHANNELS.LICENSE_GET_STATUS, logger, () =>
      licenseService.evaluateStatus()
    )
  );

  ipcMain.handle(IPC_CHANNELS.LICENSE_ACTIVATE, (event, licenseKey: unknown) =>
    handleIpc(event, IPC_CHANNELS.LICENSE_ACTIVATE, logger, () => {
      guardPermission('licensing.manage');
      if (typeof licenseKey !== 'string' || !licenseKey.trim()) {
        throw new DomainValidationError('Please paste a valid signed license key.');
      }
      return licenseService.activateLicense(licenseKey);
    })
  );

  // 58mm / 80mm Thermal & System Printing
  ipcMain.handle(IPC_CHANNELS.PRINTERS_LIST, (event) =>
    handleIpc(event, IPC_CHANNELS.PRINTERS_LIST, logger, async () => {
      guardAnyPermission(['pos.operate', 'kitchen.operate', 'settings.manage']);
      return listSystemPrinters(getMainWindow?.() ?? null);
    })
  );

  ipcMain.handle(IPC_CHANNELS.PRINT_ORDER_RECEIPT, (event, orderId: unknown, isReprint?: unknown) =>
    handleIpc(event, IPC_CHANNELS.PRINT_ORDER_RECEIPT, logger, async () => {
      guardLicense();
      guardPermission('pos.operate');
      if (typeof orderId !== 'string' || !orderId.trim()) {
        throw new DomainValidationError('Order ID is required to print bill receipt.');
      }
      const order = orderService.getOrderById(orderId.trim());
      const cafe = cafeService.getProfile();
      const allSettings = cafeService.getAllSettings();
      const { html, config } = buildOrderReceiptHtml(order, cafe, allSettings, {
        isReprint: isReprint === true
      });
      return executeThermalPrint({
        html,
        paperWidthMm: config.paperWidthMm,
        printerName: config.printerName,
        silent: config.silentPrint,
        parentWindow: getMainWindow?.() ?? null,
        logger
      });
    })
  );

  ipcMain.handle(IPC_CHANNELS.PRINT_KITCHEN_TICKET, (event, ticketId: unknown) =>
    handleIpc(event, IPC_CHANNELS.PRINT_KITCHEN_TICKET, logger, async () => {
      guardLicense();
      guardAnyPermission(['kitchen.operate', 'pos.operate']);
      if (typeof ticketId !== 'string' || !ticketId.trim()) {
        throw new DomainValidationError('Kitchen ticket ID is required to print KOT.');
      }
      const ticket = kitchenService
        .listTickets({ status: 'all', limit: 200 })
        .find((t) => t.id === ticketId.trim());
      if (!ticket) {
        throw new DomainValidationError('Kitchen ticket not found.');
      }
      const cafe = cafeService.getProfile();
      const allSettings = cafeService.getAllSettings();
      const { html, config } = buildKitchenTicketHtml(ticket, cafe, allSettings);
      return executeThermalPrint({
        html,
        paperWidthMm: config.paperWidthMm,
        printerName: config.printerName,
        silent: config.silentPrint,
        parentWindow: getMainWindow?.() ?? null,
        logger
      });
    })
  );

  // Appearance / Theme Preferences (persisted outside SQLite café database)
  ipcMain.handle(IPC_CHANNELS.APPEARANCE_GET, (event) =>
    handleIpc(event, IPC_CHANNELS.APPEARANCE_GET, logger, () => appearanceService.getState())
  );

  ipcMain.handle(IPC_CHANNELS.APPEARANCE_SET, (event, preferenceInput: unknown) =>
    handleIpc(event, IPC_CHANNELS.APPEARANCE_SET, logger, () => {
      const nextState = appearanceService.setPreference(preferenceInput);
      const win = getMainWindow?.();
      if (win && !win.isDestroyed()) {
        win.setBackgroundColor(nextState.resolvedTheme === 'dark' ? '#0d1321' : '#f8fafc');
        win.webContents.send(IPC_CHANNELS.APPEARANCE_CHANGED, nextState);
      }
      return nextState;
    })
  );
}
