import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type CancelExpenseInput,
  type CancelKitchenTicketInput,
  type CancelKitchenTicketItemInput,
  type CancelOrderInput,
  type ChangePasswordInput,
  type CreateKitchenTicketInput,
  type ListExpensesFilter,
  type ListKitchenTicketsFilter,
  type ListOrdersFilter,
  type ListPurchasesFilter,
  type LoginInput,
  type MenovaBridge,
  type RecordOrderPaymentInput,
  type RecordStockAdjustmentInput,
  type RecordSupplierPaymentInput,
  type RefundOrderInput,
  type RendererErrorInput,
  type ReportDateRangeInput,
  type ReversePurchaseInput,
  type SaveCafeProfileInput,
  type SaveCategoryInput,
  type SaveCustomerInput,
  type SaveExpenseCategoryInput,
  type SaveExpenseInput,
  type SaveHallInput,
  type SaveIngredientInput,
  type SaveOrderInput,
  type SaveProductInput,
  type SavePurchaseInput,
  type SaveRecipeInput,
  type SaveSupplierInput,
  type SaveTableInput,
  type SaveUserInput,
  type SettleCustomerDueInput,
  type SetupOwnerAccountInput,
  type UpdateKitchenStatusInput,
  type UpdateSettingsBatchInput
} from '@/types/ipc';
import type { AppearanceState, DiningTableStatus, OrderStatus, ThemePreference } from '@/types/models';

const menovaBridge: MenovaBridge = {
  app: {
    getHealth: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_HEALTH)
  },
  cafe: {
    getProfile: () => ipcRenderer.invoke(IPC_CHANNELS.CAFE_GET_PROFILE),
    saveProfile: (input: SaveCafeProfileInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.CAFE_SAVE_PROFILE, input)
  },
  settings: {
    getAll: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET_ALL),
    updateBatch: (input: UpdateSettingsBatchInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE_BATCH, input),
    wipeBusinessData: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_WIPE_BUSINESS_DATA)
  },
  logs: {
    getRecent: (limit?: number) => ipcRenderer.invoke(IPC_CHANNELS.LOGS_GET_RECENT, limit),
    reportRendererError: (input: RendererErrorInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.LOGS_REPORT_RENDERER_ERROR, input)
  },
  menu: {
    listCategories: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_LIST_CATEGORIES, includeArchived),
    saveCategory: (input: SaveCategoryInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_SAVE_CATEGORY, input),
    archiveCategory: (categoryId: string, restore?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_ARCHIVE_CATEGORY, categoryId, restore),
    listProducts: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_LIST_PRODUCTS, includeArchived),
    saveProduct: (input: SaveProductInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_SAVE_PRODUCT, input),
    toggleAvailability: (productId: string, isAvailable: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_TOGGLE_PRODUCT_AVAILABILITY, productId, isAvailable),
    archiveProduct: (productId: string, restore?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.MENU_ARCHIVE_PRODUCT, productId, restore)
  },
  tables: {
    listHalls: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABLES_LIST_HALLS, includeArchived),
    saveHall: (input: SaveHallInput) => ipcRenderer.invoke(IPC_CHANNELS.TABLES_SAVE_HALL, input),
    archiveHall: (hallId: string) => ipcRenderer.invoke(IPC_CHANNELS.TABLES_ARCHIVE_HALL, hallId),
    listTables: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABLES_LIST_TABLES, includeArchived),
    saveTable: (input: SaveTableInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABLES_SAVE_TABLE, input),
    setStatus: (tableId: string, status: DiningTableStatus) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABLES_SET_STATUS, tableId, status),
    archiveTable: (tableId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.TABLES_ARCHIVE_TABLE, tableId),
    closeTable: (tableId: string) => ipcRenderer.invoke(IPC_CHANNELS.TABLES_CLOSE_TABLE, tableId)
  },
  customers: {
    list: (search?: string, onlyWithDues?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.CUSTOMERS_LIST, search, onlyWithDues),
    save: (input: SaveCustomerInput) => ipcRenderer.invoke(IPC_CHANNELS.CUSTOMERS_SAVE, input),
    getLedger: (customerId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.CUSTOMERS_GET_LEDGER, customerId),
    settleDue: (input: SettleCustomerDueInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.CUSTOMERS_SETTLE_DUE, input)
  },
  orders: {
    list: (filter?: ListOrdersFilter) => ipcRenderer.invoke(IPC_CHANNELS.ORDERS_LIST, filter),
    getById: (orderId: string) => ipcRenderer.invoke(IPC_CHANNELS.ORDERS_GET_BY_ID, orderId),
    save: (input: SaveOrderInput) => ipcRenderer.invoke(IPC_CHANNELS.ORDERS_SAVE, input),
    recordPayment: (input: RecordOrderPaymentInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.ORDERS_RECORD_PAYMENT, input),
    updateStatus: (orderId: string, nextStatus: OrderStatus) =>
      ipcRenderer.invoke(IPC_CHANNELS.ORDERS_UPDATE_STATUS, orderId, nextStatus),
    transferTable: (orderId: string, targetTableId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ORDERS_TRANSFER_TABLE, orderId, targetTableId),
    mergeTables: (sourceOrderId: string, targetOrderId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ORDERS_MERGE_TABLES, sourceOrderId, targetOrderId),
    cancel: (input: CancelOrderInput) => ipcRenderer.invoke(IPC_CHANNELS.ORDERS_CANCEL, input),
    refund: (input: RefundOrderInput) => ipcRenderer.invoke(IPC_CHANNELS.ORDERS_REFUND, input),
    getDashboardSummary: () => ipcRenderer.invoke(IPC_CHANNELS.ORDERS_DASHBOARD_SUMMARY)
  },
  kitchen: {
    listTickets: (filter?: ListKitchenTicketsFilter) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_LIST_TICKETS, filter),
    getByOrder: (orderId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_GET_BY_ORDER, orderId),
    createTicket: (input: CreateKitchenTicketInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_CREATE_TICKET, input),
    updateStatus: (input: UpdateKitchenStatusInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_UPDATE_STATUS, input),
    cancelTicket: (input: CancelKitchenTicketInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_CANCEL_TICKET, input),
    cancelItem: (input: CancelKitchenTicketItemInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_CANCEL_ITEM, input),
    recordReprint: (ticketId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.KITCHEN_RECORD_REPRINT, ticketId)
  },
  inventory: {
    listIngredients: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.INVENTORY_LIST_INGREDIENTS, includeArchived),
    saveIngredient: (input: SaveIngredientInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.INVENTORY_SAVE_INGREDIENT, input),
    archiveIngredient: (ingredientId: string, restore?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.INVENTORY_ARCHIVE_INGREDIENT, ingredientId, restore),
    adjustStock: (input: RecordStockAdjustmentInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.INVENTORY_ADJUST_STOCK, input),
    listMovements: (ingredientId?: string, limit?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.INVENTORY_LIST_MOVEMENTS, ingredientId, limit),
    listRecipes: (includeInactive?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECIPES_LIST, includeInactive),
    saveRecipe: (input: SaveRecipeInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECIPES_SAVE, input),
    deactivateRecipe: (recipeId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.RECIPES_DEACTIVATE, recipeId)
  },
  suppliers: {
    list: (search?: string, onlyWithDues?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.SUPPLIERS_LIST, search, onlyWithDues),
    save: (input: SaveSupplierInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.SUPPLIERS_SAVE, input),
    getDetails: (supplierId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SUPPLIERS_GET_LEDGER, supplierId),
    recordPayment: (input: RecordSupplierPaymentInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.SUPPLIERS_RECORD_PAYMENT, input)
  },
  purchases: {
    list: (filter?: ListPurchasesFilter) =>
      ipcRenderer.invoke(IPC_CHANNELS.PURCHASES_LIST, filter),
    save: (input: SavePurchaseInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.PURCHASES_SAVE, input),
    confirm: (purchaseId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.PURCHASES_CONFIRM, purchaseId),
    reverse: (input: ReversePurchaseInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.PURCHASES_REVERSE, input)
  },
  expenses: {
    listCategories: (includeArchived?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPENSES_LIST_CATEGORIES, includeArchived),
    saveCategory: (input: SaveExpenseCategoryInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPENSES_SAVE_CATEGORY, input),
    archiveCategory: (categoryId: string, restore?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPENSES_ARCHIVE_CATEGORY, categoryId, restore),
    list: (filter?: ListExpensesFilter) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPENSES_LIST, filter),
    save: (input: SaveExpenseInput) => ipcRenderer.invoke(IPC_CHANNELS.EXPENSES_SAVE, input),
    cancel: (input: CancelExpenseInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPENSES_CANCEL, input)
  },
  reports: {
    generate: (range: ReportDateRangeInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.REPORTS_GENERATE, range),
    exportCsv: (
      range: ReportDateRangeInput,
      section: 'sales' | 'expenses' | 'dues' | 'inventory' | 'products'
    ) => ipcRenderer.invoke(IPC_CHANNELS.REPORTS_EXPORT_CSV, range, section),
    exportPdf: (range: ReportDateRangeInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.REPORTS_EXPORT_PDF, range)
  },
  auth: {
    getSession: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_GET_SESSION),
    setupOwner: (input: SetupOwnerAccountInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_SETUP_OWNER, input),
    login: (input: LoginInput) => ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOGIN, input),
    logout: () => ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOGOUT),
    changePassword: (input: ChangePasswordInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_CHANGE_PASSWORD, input),
    listUsers: () => ipcRenderer.invoke(IPC_CHANNELS.USERS_LIST),
    saveUser: (input: SaveUserInput) => ipcRenderer.invoke(IPC_CHANNELS.USERS_SAVE, input),
    getRolePermissions: () => ipcRenderer.invoke(IPC_CHANNELS.USERS_GET_ROLE_PERMISSIONS)
  },
  backups: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUPS_LIST),
    create: (params?: { kind?: 'manual' | 'pre_update'; destinationDir?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUPS_CREATE, params),
    chooseFolder: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUPS_CHOOSE_FOLDER),
    chooseRestoreFile: () => ipcRenderer.invoke(IPC_CHANNELS.BACKUPS_CHOOSE_RESTORE_FILE),
    restore: (backupFilePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUPS_RESTORE, backupFilePath)
  },
  license: {
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.LICENSE_GET_STATUS),
    activate: (licenseKey: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.LICENSE_ACTIVATE, licenseKey)
  },
  printing: {
    listPrinters: () => ipcRenderer.invoke(IPC_CHANNELS.PRINTERS_LIST),
    printOrderReceipt: (orderId: string, isReprint?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.PRINT_ORDER_RECEIPT, orderId, isReprint),
    printKitchenTicket: (ticketId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.PRINT_KITCHEN_TICKET, ticketId)
  },
  appearance: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.APPEARANCE_GET),
    set: (preference: ThemePreference) => ipcRenderer.invoke(IPC_CHANNELS.APPEARANCE_SET, preference),
    onChange: (callback: (state: AppearanceState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: AppearanceState) => {
        callback(state);
      };
      ipcRenderer.on(IPC_CHANNELS.APPEARANCE_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.APPEARANCE_CHANGED, listener);
      };
    }
  }
};

contextBridge.exposeInMainWorld('menova', menovaBridge);
