import type {
  AppSetting,
  AppearanceState,
  AuthSessionState,
  BackupFileInfo,
  CafeProfile,
  ComprehensiveReport,
  Customer,
  CustomerLedgerEntry,
  DashboardPosSummary,
  DiningTable,
  DiningTableStatus,
  DiscountType,
  Expense,
  ExpenseCategory,
  Hall,
  Ingredient,
  KitchenTicket,
  KitchenTicketStatus,
  LicenseStatusInfo,
  LogEntry,
  MenuCategory,
  MenuProduct,
  Order,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentRecord,
  PermissionKey,
  PrintJobResult,
  Purchase,
  PurchaseStatus,
  Recipe,
  RoleName,
  SettingCategory,
  StockMovement,
  Supplier,
  SupplierPayment,
  SupplierPaymentMethod,
  SystemHealthInfo,
  SystemPrinterInfo,
  TenderMethod,
  ThemePreference,
  UserAccount
} from './models';

export interface IpcError {
  code: string;
  message: string;
  details?: unknown;
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: IpcError };

export interface SaveCafeProfileInput {
  name: string;
  tagline?: string;
  address: string;
  city?: string;
  state?: string;
  postalCode?: string;
  phone: string;
  email?: string;
  gstin?: string;
  logoDataUrl?: string | null;
  currencyCode?: string;
  currencySymbol?: string;
  timezone?: string;
  receiptHeader?: string;
  receiptFooter?: string;
}

export interface SettingUpdateItem {
  key: string;
  value: string;
  category: SettingCategory;
  description?: string;
}

export interface UpdateSettingsBatchInput {
  items: SettingUpdateItem[];
}

export interface RendererErrorInput {
  scope: string;
  message: string;
  stack?: string;
}

// Phase 2 Inputs
export interface SaveCategoryInput {
  id?: string;
  name: string;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface ProductVariantInput {
  id?: string;
  name: string;
  pricePaise: number;
  isDefault?: boolean;
  isActive?: boolean;
}

export interface SaveProductInput {
  id?: string;
  categoryId: string;
  name: string;
  description?: string;
  sku?: string;
  pricePaise: number;
  imageDataUrl?: string | null;
  isAvailable?: boolean;
  isActive?: boolean;
  variants?: ProductVariantInput[];
}

export interface SaveHallInput {
  id?: string;
  name: string;
  description?: string;
  sortOrder?: number;
}

export interface SaveTableInput {
  id?: string;
  hallId: string;
  tableNumber: string;
  name?: string;
  capacity: number;
  reservedAllowed?: boolean;
}

export interface SaveCustomerInput {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
}

export interface CartItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  notes?: string;
}

export interface SaveOrderInput {
  orderId?: string;
  orderType: OrderType;
  tableId?: string | null;
  customerId?: string | null;
  discountType?: DiscountType;
  discountValue?: number;
  notes?: string;
  items: CartItemInput[];
  confirmOrder?: boolean;
}

export interface PaymentLegInput {
  tenderMethod: TenderMethod;
  amountPaise: number;
  referenceNumber?: string;
}

export interface RecordOrderPaymentInput {
  orderId: string;
  idempotencyKey: string;
  method: PaymentMethod;
  amountPaise: number;
  referenceNumber?: string;
  notes?: string;
  splitLegs?: PaymentLegInput[];
  markCompletedIfPaid?: boolean;
  allowCreditDue?: boolean;
}

export interface SettleCustomerDueInput {
  customerId: string;
  idempotencyKey: string;
  method: PaymentMethod;
  amountPaise: number;
  referenceNumber?: string;
  notes?: string;
  splitLegs?: PaymentLegInput[];
}

export interface CancelOrderInput {
  orderId: string;
  reason: string;
  actorName?: string;
}

export interface RefundOrderInput {
  orderId: string;
  idempotencyKey: string;
  method: TenderMethod;
  amountPaise: number;
  reason: string;
  referenceNumber?: string;
}

export interface ListOrdersFilter {
  status?: OrderStatus | 'all';
  paymentStatus?: 'all' | 'unpaid' | 'partial' | 'paid' | 'refunded';
  search?: string;
  limit?: number;
}

// Phase 3: Kitchen Inputs
export interface ListKitchenTicketsFilter {
  status?: KitchenTicketStatus | 'active_queue' | 'history' | 'all';
  tableId?: string;
  orderId?: string;
  search?: string;
  limit?: number;
}

export interface CreateKitchenTicketInput {
  orderId: string;
  idempotencyKey?: string;
  notes?: string;
}

export interface UpdateKitchenStatusInput {
  ticketId: string;
  nextStatus: KitchenTicketStatus;
}

export interface CancelKitchenTicketInput {
  ticketId: string;
  reason: string;
  actorName?: string;
}

export interface CancelKitchenTicketItemInput {
  ticketId: string;
  ticketItemId: string;
  reason: string;
  actorName?: string;
}

// Phase 4: Inventory, Recipes, Purchases & Suppliers Inputs
export interface SaveIngredientInput {
  id?: string;
  name: string;
  sku?: string;
  unit: string;
  openingStockMilli?: number;
  minStockMilli?: number;
  costPerUnitPaise?: number;
  isActive?: boolean;
}

export interface RecordStockAdjustmentInput {
  ingredientId: string;
  idempotencyKey: string;
  movementType: 'adjustment_in' | 'adjustment_out' | 'wastage' | 'damaged';
  quantityMilli: number;
  unitCostPaise?: number;
  reason: string;
}

export interface RecipeItemInput {
  ingredientId: string;
  quantityMilli: number;
}

export interface SaveRecipeInput {
  productId: string;
  variantId?: string | null;
  effectiveFrom?: string;
  notes?: string;
  items: RecipeItemInput[];
}

export interface SaveSupplierInput {
  id?: string;
  name: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  address?: string;
  gstin?: string;
  notes?: string;
}

export interface PurchaseItemInput {
  ingredientId: string;
  quantityMilli: number;
  unitCostPaise: number;
}

export interface SavePurchaseInput {
  id?: string;
  supplierId: string;
  invoiceNumber?: string;
  purchaseDate: string;
  notes?: string;
  items: PurchaseItemInput[];
  confirmPurchase?: boolean;
}

export interface RecordSupplierPaymentInput {
  supplierId: string;
  purchaseId?: string | null;
  idempotencyKey: string;
  method: SupplierPaymentMethod;
  amountPaise: number;
  referenceNumber?: string;
  notes?: string;
}

export interface ReversePurchaseInput {
  purchaseId: string;
  idempotencyKey: string;
  reason: string;
}

export interface ListPurchasesFilter {
  status?: PurchaseStatus | 'all';
  supplierId?: string;
  search?: string;
  limit?: number;
}

// Phase 5–7 Inputs
export interface SaveExpenseCategoryInput {
  id?: string;
  name: string;
  description?: string;
  isActive?: boolean;
}

export interface SaveExpenseInput {
  id?: string;
  categoryId: string;
  description: string;
  amountPaise: number;
  expenseDate: string;
  paymentMethod: SupplierPaymentMethod;
  referenceNumber?: string;
  notes?: string;
}

export interface CancelExpenseInput {
  expenseId: string;
  reason: string;
}

export interface ListExpensesFilter {
  fromDate?: string;
  toDate?: string;
  categoryId?: string;
  status?: 'all' | 'active' | 'cancelled';
  search?: string;
  limit?: number;
}

export interface ReportDateRangeInput {
  fromDate: string;
  toDate: string;
}

export interface SetupOwnerAccountInput {
  username: string;
  fullName: string;
  password: string;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface SaveUserInput {
  id?: string;
  username: string;
  fullName: string;
  role: RoleName;
  password?: string;
  isActive?: boolean;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export const IPC_CHANNELS = {
  APP_GET_HEALTH: 'menova:app:get-health',
  CAFE_GET_PROFILE: 'menova:cafe:get-profile',
  CAFE_SAVE_PROFILE: 'menova:cafe:save-profile',
  SETTINGS_GET_ALL: 'menova:settings:get-all',
  SETTINGS_UPDATE_BATCH: 'menova:settings:update-batch',
  SETTINGS_WIPE_BUSINESS_DATA: 'menova:settings:wipe-business-data',
  LOGS_GET_RECENT: 'menova:logs:get-recent',
  LOGS_REPORT_RENDERER_ERROR: 'menova:logs:report-renderer-error',

  // Phase 2: Menu
  MENU_LIST_CATEGORIES: 'menova:menu:list-categories',
  MENU_SAVE_CATEGORY: 'menova:menu:save-category',
  MENU_ARCHIVE_CATEGORY: 'menova:menu:archive-category',
  MENU_LIST_PRODUCTS: 'menova:menu:list-products',
  MENU_SAVE_PRODUCT: 'menova:menu:save-product',
  MENU_TOGGLE_PRODUCT_AVAILABILITY: 'menova:menu:toggle-availability',
  MENU_ARCHIVE_PRODUCT: 'menova:menu:archive-product',

  // Phase 2: Halls & Tables
  TABLES_LIST_HALLS: 'menova:tables:list-halls',
  TABLES_SAVE_HALL: 'menova:tables:save-hall',
  TABLES_ARCHIVE_HALL: 'menova:tables:archive-hall',
  TABLES_LIST_TABLES: 'menova:tables:list-tables',
  TABLES_SAVE_TABLE: 'menova:tables:save-table',
  TABLES_SET_STATUS: 'menova:tables:set-status',
  TABLES_ARCHIVE_TABLE: 'menova:tables:archive-table',
  TABLES_CLOSE_TABLE: 'menova:tables:close-table',

  // Phase 2: Customers & Dues
  CUSTOMERS_LIST: 'menova:customers:list',
  CUSTOMERS_SAVE: 'menova:customers:save',
  CUSTOMERS_GET_LEDGER: 'menova:customers:get-ledger',
  CUSTOMERS_SETTLE_DUE: 'menova:customers:settle-due',

  // Phase 2: Orders, Billing & Payments
  ORDERS_LIST: 'menova:orders:list',
  ORDERS_GET_BY_ID: 'menova:orders:get-by-id',
  ORDERS_SAVE: 'menova:orders:save',
  ORDERS_RECORD_PAYMENT: 'menova:orders:record-payment',
  ORDERS_UPDATE_STATUS: 'menova:orders:update-status',
  ORDERS_TRANSFER_TABLE: 'menova:orders:transfer-table',
  ORDERS_MERGE_TABLES: 'menova:orders:merge-tables',
  ORDERS_CANCEL: 'menova:orders:cancel',
  ORDERS_REFUND: 'menova:orders:refund',
  ORDERS_DASHBOARD_SUMMARY: 'menova:orders:dashboard-summary',

  // Phase 3: Kitchen Order Tickets
  KITCHEN_LIST_TICKETS: 'menova:kitchen:list-tickets',
  KITCHEN_GET_BY_ORDER: 'menova:kitchen:get-by-order',
  KITCHEN_CREATE_TICKET: 'menova:kitchen:create-ticket',
  KITCHEN_UPDATE_STATUS: 'menova:kitchen:update-status',
  KITCHEN_CANCEL_TICKET: 'menova:kitchen:cancel-ticket',
  KITCHEN_CANCEL_ITEM: 'menova:kitchen:cancel-item',
  KITCHEN_RECORD_REPRINT: 'menova:kitchen:record-reprint',

  // Phase 4: Inventory, Recipes, Purchases & Suppliers
  INVENTORY_LIST_INGREDIENTS: 'menova:inventory:list-ingredients',
  INVENTORY_SAVE_INGREDIENT: 'menova:inventory:save-ingredient',
  INVENTORY_ARCHIVE_INGREDIENT: 'menova:inventory:archive-ingredient',
  INVENTORY_ADJUST_STOCK: 'menova:inventory:adjust-stock',
  INVENTORY_LIST_MOVEMENTS: 'menova:inventory:list-movements',
  RECIPES_LIST: 'menova:recipes:list',
  RECIPES_SAVE: 'menova:recipes:save',
  RECIPES_DEACTIVATE: 'menova:recipes:deactivate',
  SUPPLIERS_LIST: 'menova:suppliers:list',
  SUPPLIERS_SAVE: 'menova:suppliers:save',
  SUPPLIERS_GET_LEDGER: 'menova:suppliers:get-ledger',
  SUPPLIERS_RECORD_PAYMENT: 'menova:suppliers:record-payment',
  PURCHASES_LIST: 'menova:purchases:list',
  PURCHASES_SAVE: 'menova:purchases:save',
  PURCHASES_CONFIRM: 'menova:purchases:confirm',
  PURCHASES_REVERSE: 'menova:purchases:reverse',

  // Phase 5: Expenses
  EXPENSES_LIST_CATEGORIES: 'menova:expenses:list-categories',
  EXPENSES_SAVE_CATEGORY: 'menova:expenses:save-category',
  EXPENSES_ARCHIVE_CATEGORY: 'menova:expenses:archive-category',
  EXPENSES_LIST: 'menova:expenses:list',
  EXPENSES_SAVE: 'menova:expenses:save',
  EXPENSES_CANCEL: 'menova:expenses:cancel',

  // Phase 6: Reports & Exports
  REPORTS_GENERATE: 'menova:reports:generate',
  REPORTS_EXPORT_CSV: 'menova:reports:export-csv',
  REPORTS_EXPORT_PDF: 'menova:reports:export-pdf',

  // Phase 7: Auth, Users, Backups & Licensing
  AUTH_GET_SESSION: 'menova:auth:get-session',
  AUTH_SETUP_OWNER: 'menova:auth:setup-owner',
  AUTH_LOGIN: 'menova:auth:login',
  AUTH_LOGOUT: 'menova:auth:logout',
  AUTH_CHANGE_PASSWORD: 'menova:auth:change-password',
  USERS_LIST: 'menova:users:list',
  USERS_SAVE: 'menova:users:save',
  USERS_GET_ROLE_PERMISSIONS: 'menova:users:get-role-permissions',
  BACKUPS_LIST: 'menova:backups:list',
  BACKUPS_CREATE: 'menova:backups:create',
  BACKUPS_CHOOSE_FOLDER: 'menova:backups:choose-folder',
  BACKUPS_CHOOSE_RESTORE_FILE: 'menova:backups:choose-restore-file',
  BACKUPS_RESTORE: 'menova:backups:restore',
  LICENSE_GET_STATUS: 'menova:license:get-status',
  LICENSE_ACTIVATE: 'menova:license:activate',
  PRINTERS_LIST: 'menova:printing:list-printers',
  PRINT_ORDER_RECEIPT: 'menova:printing:order-receipt',
  PRINT_KITCHEN_TICKET: 'menova:printing:kitchen-ticket',
  APPEARANCE_GET: 'menova:appearance:get',
  APPEARANCE_SET: 'menova:appearance:set',
  APPEARANCE_CHANGED: 'menova:appearance:changed'
} as const;

export interface MenovaBridge {
  app: {
    getHealth: () => Promise<IpcResult<SystemHealthInfo>>;
  };
  cafe: {
    getProfile: () => Promise<IpcResult<CafeProfile>>;
    saveProfile: (input: SaveCafeProfileInput) => Promise<IpcResult<CafeProfile>>;
  };
  settings: {
    getAll: () => Promise<IpcResult<AppSetting[]>>;
    updateBatch: (input: UpdateSettingsBatchInput) => Promise<IpcResult<AppSetting[]>>;
    wipeBusinessData: () => Promise<IpcResult<{ wiped: true }>>;
  };
  logs: {
    getRecent: (limit?: number) => Promise<IpcResult<LogEntry[]>>;
    reportRendererError: (input: RendererErrorInput) => Promise<IpcResult<{ logged: true }>>;
  };
  menu: {
    listCategories: (includeArchived?: boolean) => Promise<IpcResult<MenuCategory[]>>;
    saveCategory: (input: SaveCategoryInput) => Promise<IpcResult<MenuCategory>>;
    archiveCategory: (categoryId: string, restore?: boolean) => Promise<IpcResult<MenuCategory>>;
    listProducts: (includeArchived?: boolean) => Promise<IpcResult<MenuProduct[]>>;
    saveProduct: (input: SaveProductInput) => Promise<IpcResult<MenuProduct>>;
    toggleAvailability: (productId: string, isAvailable: boolean) => Promise<IpcResult<MenuProduct>>;
    archiveProduct: (productId: string, restore?: boolean) => Promise<IpcResult<MenuProduct>>;
  };
  tables: {
    listHalls: (includeArchived?: boolean) => Promise<IpcResult<Hall[]>>;
    saveHall: (input: SaveHallInput) => Promise<IpcResult<Hall>>;
    archiveHall: (hallId: string) => Promise<IpcResult<Hall>>;
    listTables: (includeArchived?: boolean) => Promise<IpcResult<DiningTable[]>>;
    saveTable: (input: SaveTableInput) => Promise<IpcResult<DiningTable>>;
    setStatus: (tableId: string, status: DiningTableStatus) => Promise<IpcResult<DiningTable>>;
    archiveTable: (tableId: string) => Promise<IpcResult<DiningTable>>;
    closeTable: (tableId: string) => Promise<IpcResult<DiningTable>>;
  };
  customers: {
    list: (search?: string, onlyWithDues?: boolean) => Promise<IpcResult<Customer[]>>;
    save: (input: SaveCustomerInput) => Promise<IpcResult<Customer>>;
    getLedger: (
      customerId: string
    ) => Promise<IpcResult<{ customer: Customer; entries: CustomerLedgerEntry[]; payments: PaymentRecord[] }>>;
    settleDue: (
      input: SettleCustomerDueInput
    ) => Promise<IpcResult<{ customer: Customer; payment: PaymentRecord }>>;
  };
  orders: {
    list: (filter?: ListOrdersFilter) => Promise<IpcResult<Order[]>>;
    getById: (orderId: string) => Promise<IpcResult<Order>>;
    save: (input: SaveOrderInput) => Promise<IpcResult<Order>>;
    recordPayment: (
      input: RecordOrderPaymentInput
    ) => Promise<IpcResult<{ order: Order; payment: PaymentRecord | null; deduplicated: boolean }>>;
    updateStatus: (orderId: string, nextStatus: OrderStatus) => Promise<IpcResult<Order>>;
    transferTable: (orderId: string, targetTableId: string) => Promise<IpcResult<Order>>;
    mergeTables: (sourceOrderId: string, targetOrderId: string) => Promise<IpcResult<Order>>;
    cancel: (input: CancelOrderInput) => Promise<IpcResult<Order>>;
    refund: (
      input: RefundOrderInput
    ) => Promise<IpcResult<{ order: Order; payment: PaymentRecord }>>;
    getDashboardSummary: () => Promise<IpcResult<DashboardPosSummary>>;
  };
  kitchen: {
    listTickets: (filter?: ListKitchenTicketsFilter) => Promise<IpcResult<KitchenTicket[]>>;
    getByOrder: (orderId: string) => Promise<IpcResult<KitchenTicket[]>>;
    createTicket: (
      input: CreateKitchenTicketInput
    ) => Promise<IpcResult<{ ticket: KitchenTicket | null; deduplicated: boolean }>>;
    updateStatus: (input: UpdateKitchenStatusInput) => Promise<IpcResult<KitchenTicket>>;
    cancelTicket: (input: CancelKitchenTicketInput) => Promise<IpcResult<KitchenTicket>>;
    cancelItem: (
      input: CancelKitchenTicketItemInput
    ) => Promise<IpcResult<{ ticket: KitchenTicket; orderUpdated: boolean }>>;
    recordReprint: (ticketId: string) => Promise<IpcResult<KitchenTicket>>;
  };
  inventory: {
    listIngredients: (includeArchived?: boolean) => Promise<IpcResult<Ingredient[]>>;
    saveIngredient: (input: SaveIngredientInput) => Promise<IpcResult<Ingredient>>;
    archiveIngredient: (ingredientId: string, restore?: boolean) => Promise<IpcResult<Ingredient>>;
    adjustStock: (
      input: RecordStockAdjustmentInput
    ) => Promise<IpcResult<{ ingredient: Ingredient; movement: StockMovement }>>;
    listMovements: (ingredientId?: string, limit?: number) => Promise<IpcResult<StockMovement[]>>;
    listRecipes: (includeInactive?: boolean) => Promise<IpcResult<Recipe[]>>;
    saveRecipe: (input: SaveRecipeInput) => Promise<IpcResult<Recipe>>;
    deactivateRecipe: (recipeId: string) => Promise<IpcResult<Recipe>>;
  };
  suppliers: {
    list: (search?: string, onlyWithDues?: boolean) => Promise<IpcResult<Supplier[]>>;
    save: (input: SaveSupplierInput) => Promise<IpcResult<Supplier>>;
    getDetails: (
      supplierId: string
    ) => Promise<IpcResult<{ supplier: Supplier; purchases: Purchase[]; payments: SupplierPayment[] }>>;
    recordPayment: (
      input: RecordSupplierPaymentInput
    ) => Promise<IpcResult<{ supplier: Supplier; payment: SupplierPayment; deduplicated: boolean }>>;
  };
  purchases: {
    list: (filter?: ListPurchasesFilter) => Promise<IpcResult<Purchase[]>>;
    save: (input: SavePurchaseInput) => Promise<IpcResult<Purchase>>;
    confirm: (purchaseId: string) => Promise<IpcResult<Purchase>>;
    reverse: (input: ReversePurchaseInput) => Promise<IpcResult<Purchase>>;
  };
  expenses: {
    listCategories: (includeArchived?: boolean) => Promise<IpcResult<ExpenseCategory[]>>;
    saveCategory: (input: SaveExpenseCategoryInput) => Promise<IpcResult<ExpenseCategory>>;
    archiveCategory: (categoryId: string, restore?: boolean) => Promise<IpcResult<ExpenseCategory>>;
    list: (filter?: ListExpensesFilter) => Promise<IpcResult<Expense[]>>;
    save: (input: SaveExpenseInput) => Promise<IpcResult<Expense>>;
    cancel: (input: CancelExpenseInput) => Promise<IpcResult<Expense>>;
  };
  reports: {
    generate: (range: ReportDateRangeInput) => Promise<IpcResult<ComprehensiveReport>>;
    exportCsv: (
      range: ReportDateRangeInput,
      section: 'sales' | 'expenses' | 'dues' | 'inventory' | 'products'
    ) => Promise<IpcResult<{ filePath: string | null; cancelled: boolean }>>;
    exportPdf: (
      range: ReportDateRangeInput
    ) => Promise<IpcResult<{ filePath: string | null; cancelled: boolean }>>;
  };
  auth: {
    getSession: () => Promise<IpcResult<AuthSessionState>>;
    setupOwner: (input: SetupOwnerAccountInput) => Promise<IpcResult<AuthSessionState>>;
    login: (input: LoginInput) => Promise<IpcResult<AuthSessionState>>;
    logout: () => Promise<IpcResult<AuthSessionState>>;
    changePassword: (input: ChangePasswordInput) => Promise<IpcResult<{ changed: true }>>;
    listUsers: () => Promise<IpcResult<UserAccount[]>>;
    saveUser: (input: SaveUserInput) => Promise<IpcResult<UserAccount>>;
    getRolePermissions: () => Promise<IpcResult<Record<RoleName, PermissionKey[]>>>;
  };
  backups: {
    list: () => Promise<IpcResult<BackupFileInfo[]>>;
    create: (params?: {
      kind?: 'manual' | 'pre_update';
      destinationDir?: string;
    }) => Promise<IpcResult<BackupFileInfo>>;
    chooseFolder: () => Promise<IpcResult<{ folderPath: string | null; cancelled: boolean }>>;
    chooseRestoreFile: () => Promise<
      IpcResult<{ file: BackupFileInfo | null; cancelled: boolean }>
    >;
    restore: (backupFilePath: string) => Promise<IpcResult<{ restoredFrom: string; safetyBackupPath: string }>>;
  };
  license: {
    getStatus: () => Promise<IpcResult<LicenseStatusInfo>>;
    activate: (licenseKey: string) => Promise<IpcResult<LicenseStatusInfo>>;
  };
  printing: {
    listPrinters: () => Promise<IpcResult<SystemPrinterInfo[]>>;
    printOrderReceipt: (orderId: string, isReprint?: boolean) => Promise<IpcResult<PrintJobResult>>;
    printKitchenTicket: (ticketId: string) => Promise<IpcResult<PrintJobResult>>;
  };
  appearance: {
    get: () => Promise<IpcResult<AppearanceState>>;
    set: (preference: ThemePreference) => Promise<IpcResult<AppearanceState>>;
    onChange: (callback: (state: AppearanceState) => void) => () => void;
  };
}

declare global {
  interface Window {
    menova: MenovaBridge;
  }
}
