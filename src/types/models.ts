export type SettingCategory =
  | 'business'
  | 'pos'
  | 'receipt'
  | 'system'
  | 'backup'
  | 'tax';

export interface CafeProfile {
  id: string;
  name: string;
  tagline: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  email: string;
  gstin: string;
  logoDataUrl: string | null;
  currencyCode: string;
  currencySymbol: string;
  timezone: string;
  receiptHeader: string;
  receiptFooter: string;
  isInitialized: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppSetting {
  key: string;
  value: string;
  category: SettingCategory;
  description: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  detailsJson: string;
  createdAt: string;
}

export interface SystemHealthInfo {
  appName: string;
  appVersion: string;
  phase: string;
  nodeVersion: string;
  electronVersion: string;
  chromiumVersion: string;
  platform: string;
  arch: string;
  osRelease: string;
  totalMemoryMb: number;
  freeMemoryMb: number;
  databasePath: string;
  databaseSizeBytes: number;
  walMode: boolean;
  foreignKeysEnabled: boolean;
  integrityOk: boolean;
  migrationsApplied: number;
  migrationNames: string[];
  logFilePath: string;
  windowsSupportNotice: string;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'fatal';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, unknown>;
}

// ==========================================
// Phase 2: Menu, Tables, Orders, Payments & Customer Dues
// ==========================================

export interface MenuCategory {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductVariant {
  id: string;
  productId: string;
  name: string;
  pricePaise: number;
  isDefault: boolean;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MenuProduct {
  id: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  description: string;
  sku: string;
  pricePaise: number;
  imageDataUrl: string | null;
  isAvailable: boolean;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariant[];
}

export interface Hall {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DiningTableStatus = 'available' | 'occupied' | 'reserved';

export interface DiningTable {
  id: string;
  hallId: string;
  hallName?: string;
  tableNumber: string;
  name: string;
  capacity: number;
  status: DiningTableStatus;
  reservedAllowed: boolean;
  activeOrderId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  totalPurchasedPaise: number;
  totalPaidPaise: number;
  outstandingBalancePaise: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CustomerLedgerEntryType =
  | 'order_charge'
  | 'payment_received'
  | 'due_settlement'
  | 'refund_credit'
  | 'order_reversal';

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  orderId: string | null;
  paymentId: string | null;
  entryType: CustomerLedgerEntryType;
  debitPaise: number;
  creditPaise: number;
  balanceAfterPaise: number;
  description: string;
  createdAt: string;
}

export type OrderType = 'dine_in' | 'takeaway';

export type OrderStatus =
  | 'draft'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export type DiscountType = 'none' | 'flat' | 'percent';

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  variantId: string | null;
  productNameSnapshot: string;
  variantNameSnapshot: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod = 'cash' | 'upi' | 'split';
export type TenderMethod = 'cash' | 'upi';
export type PaymentKind = 'order_payment' | 'due_settlement' | 'refund';

export interface PaymentAllocation {
  id: string;
  paymentId: string;
  orderId: string | null;
  tenderMethod: TenderMethod;
  amountPaise: number;
  referenceNumber: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  idempotencyKey: string;
  orderId: string | null;
  customerId: string | null;
  paymentKind: PaymentKind;
  method: PaymentMethod;
  amountPaise: number;
  referenceNumber: string;
  notes: string;
  createdAt: string;
  allocations: PaymentAllocation[];
}

export interface Order {
  id: string;
  orderNumber: string;
  billNumber: string | null;
  orderType: OrderType;
  tableId: string | null;
  tableLabel: string;
  customerId: string | null;
  customerName: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalPaise: number;
  discountType: DiscountType;
  discountValue: number;
  discountPaise: number;
  taxRateBps: number;
  taxPaise: number;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  notes: string;
  cancellationReason: string;
  billedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  payments: PaymentRecord[];
}

export interface DashboardPosSummary {
  todayDateIst: string;
  todayGrossSalesPaise: number;
  todayNetSalesPaise: number;
  todayOrdersCount: number;
  todayAverageOrderPaise: number;
  todayCashCollectedPaise: number;
  todayUpiCollectedPaise: number;
  totalOutstandingDuesPaise: number;
  occupiedTablesCount: number;
  totalActiveTablesCount: number;
  lowStockIngredientsCount: number;
  lowStockIngredients: Ingredient[];
  outOfStockIngredientsCount: number;
  outOfStockIngredients: Ingredient[];
  todayExpensesPaise: number;
  todayEstimatedGrossProfitPaise: number | null;
  topSellingItems: Array<{
    productId: string;
    productName: string;
    quantitySold: number;
    revenuePaise: number;
  }>;
  recentDailySales: DailySalesTrendPoint[];
  recentOrders: Order[];
}

// ==========================================
// Phase 3: Kitchen Order Tickets (KOT)
// ==========================================

export type KitchenTicketStatus =
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'cancelled';

export type KitchenTicketItemStatus = 'active' | 'cancelled';

export interface KitchenTicketItem {
  id: string;
  ticketId: string;
  orderItemId: string | null;
  productId: string;
  variantId: string | null;
  productNameSnapshot: string;
  variantNameSnapshot: string;
  quantity: number;
  instructions: string;
  status: KitchenTicketItemStatus;
  cancellationReason: string;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KitchenTicket {
  id: string;
  ticketNumber: string;
  idempotencyKey: string;
  orderId: string;
  orderNumberSnapshot: string;
  orderType: OrderType;
  tableId: string | null;
  tableLabelSnapshot: string;
  status: KitchenTicketStatus;
  notes: string;
  cancellationReason: string;
  reprintCount: number;
  lastPrintedAt: string | null;
  preparedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: KitchenTicketItem[];
}

// ==========================================
// Phase 4: Inventory, Recipes, Purchases & Suppliers
// ==========================================

export type IngredientUnit = 'g' | 'kg' | 'ml' | 'L' | 'pcs' | 'pack';

export type StockMovementType =
  | 'opening_stock'
  | 'adjustment_in'
  | 'adjustment_out'
  | 'wastage'
  | 'damaged'
  | 'purchase_received'
  | 'purchase_reversal'
  | 'order_deduction'
  | 'order_restoration';

export interface Ingredient {
  id: string;
  name: string;
  sku: string;
  unit: string;
  currentStockMilli: number;
  minStockMilli: number;
  costPerUnitPaise: number;
  valuationPaise: number;
  isLowStock: boolean;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeItem {
  id: string;
  recipeId: string;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  quantityMilli: number;
  ingredientCostPerUnitPaise: number;
  lineCostPaise: number;
  createdAt: string;
}

export interface Recipe {
  id: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantName: string;
  version: number;
  effectiveFrom: string;
  notes: string;
  isActive: boolean;
  totalCostPaise: number;
  createdAt: string;
  updatedAt: string;
  items: RecipeItem[];
}

export interface StockMovement {
  id: string;
  idempotencyKey: string;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  movementType: StockMovementType;
  quantityDeltaMilli: number;
  balanceAfterMilli: number;
  unitCostPaise: number;
  referenceType: string;
  referenceId: string | null;
  reason: string;
  actorName: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  notes: string;
  totalPurchasedPaise: number;
  totalPaidPaise: number;
  outstandingBalancePaise: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseStatus = 'draft' | 'confirmed' | 'cancelled';
export type PurchasePaymentStatus = 'unpaid' | 'partial' | 'paid';
export type SupplierPaymentMethod = 'cash' | 'upi' | 'bank_transfer';
export type SupplierPaymentKind = 'purchase_payment' | 'balance_settlement' | 'reversal';

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  ingredientId: string;
  ingredientNameSnapshot: string;
  unitSnapshot: string;
  quantityMilli: number;
  unitCostPaise: number;
  lineTotalPaise: number;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  idempotencyKey: string;
  supplierId: string;
  purchaseId: string | null;
  paymentKind: SupplierPaymentKind;
  method: SupplierPaymentMethod;
  amountPaise: number;
  referenceNumber: string;
  notes: string;
  createdAt: string;
}

export interface Purchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierNameSnapshot: string;
  invoiceNumber: string;
  purchaseDate: string;
  status: PurchaseStatus;
  paymentStatus: PurchasePaymentStatus;
  totalPaise: number;
  paidPaise: number;
  duePaise: number;
  notes: string;
  cancellationReason: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: PurchaseItem[];
  payments: SupplierPayment[];
}

// ==========================================
// Phase 5–7: Expenses, Reports, Auth, Backups & Licensing
// ==========================================

export interface ExpenseCategory {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Expense {
  id: string;
  expenseNumber: string;
  categoryId: string;
  categoryNameSnapshot: string;
  description: string;
  amountPaise: number;
  expenseDate: string;
  paymentMethod: SupplierPaymentMethod;
  referenceNumber: string;
  notes: string;
  status: 'active' | 'cancelled';
  cancellationReason: string;
  cancelledAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailySalesTrendPoint {
  date: string;
  ordersCount: number;
  grossSalesPaise: number;
  netSalesPaise: number;
  expensesPaise: number;
}

export interface ProductPerformanceRow {
  productId: string;
  productName: string;
  categoryName: string;
  quantitySold: number;
  revenuePaise: number;
}

export interface CategoryPerformanceRow {
  categoryName: string;
  quantitySold: number;
  revenuePaise: number;
}

export interface ExpenseBreakdownRow {
  categoryName: string;
  count: number;
  totalPaise: number;
}

export interface WastageSummaryRow {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  totalWastageMilli: number;
  estimatedLossPaise: number;
}

export interface ComprehensiveReport {
  fromDate: string;
  toDate: string;
  generatedAt: string;
  sales: {
    ordersCount: number;
    grossSalesPaise: number;
    discountsPaise: number;
    taxPaise: number;
    netSalesPaise: number;
    averageOrderPaise: number;
  };
  collections: {
    cashCollectedPaise: number;
    upiCollectedPaise: number;
    refundsPaise: number;
    netCollectedPaise: number;
  };
  dues: {
    totalOutstandingCustomerDuesPaise: number;
    customersWithDuesCount: number;
  };
  purchasesAndSuppliers: {
    confirmedPurchasesCount: number;
    totalPurchasedPaise: number;
    totalSupplierPayablesPaise: number;
  };
  expenses: {
    activeCount: number;
    totalExpensesPaise: number;
    byCategory: ExpenseBreakdownRow[];
  };
  profitability: {
    estimatedCogsPaise: number;
    ordersWithRecipeCostCount: number;
    estimatedGrossProfitPaise: number | null;
    estimatedNetOperatingProfitPaise: number | null;
  };
  inventory: {
    totalValuationPaise: number;
    lowStockCount: number;
    movementsInRangeCount: number;
    wastageByIngredient: WastageSummaryRow[];
  };
  dailyTrend: DailySalesTrendPoint[];
  topProducts: ProductPerformanceRow[];
  byCategory: CategoryPerformanceRow[];
}

export type RoleName = 'owner' | 'cashier';

export type PermissionKey =
  | 'pos.operate'
  | 'orders.cancel'
  | 'orders.refund'
  | 'menu.manage'
  | 'tables.manage'
  | 'kitchen.operate'
  | 'inventory.manage'
  | 'purchases.manage'
  | 'customers.manage'
  | 'expenses.manage'
  | 'reports.view'
  | 'settings.manage'
  | 'backup.manage'
  | 'users.manage'
  | 'licensing.manage';

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: RoleName;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionState {
  hasUsers: boolean;
  authenticated: boolean;
  currentUser: UserAccount | null;
  permissions: PermissionKey[];
}

export interface BackupFileInfo {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  createdAt: string;
  integrityOk: boolean;
  foreignKeysOk: boolean;
  schemaCompatible: boolean;
  incompatibilityReason: string | null;
  migrationsCount: number;
  kind: 'auto' | 'manual' | 'pre_update' | 'pre_restore';
}

export interface SystemPrinterInfo {
  name: string;
  displayName: string;
  description: string;
  status: number;
  isDefault: boolean;
}

export interface PrintJobResult {
  printed: boolean;
  printerName: string;
  paperWidthMm: 58 | 80;
  silent: boolean;
  message: string;
}

export type LicenseUiPhase = 'trial_normal' | 'trial_reminder' | 'trial_warning' | 'active' | 'expired';

export interface LicenseStatusInfo {
  productId: string;
  cafeIdentifier: string;
  status: 'trial' | 'active' | 'expired';
  uiPhase: LicenseUiPhase;
  trialStartedAt: string;
  trialEndsAt: string;
  daysRemaining: number;
  issuedAt: string | null;
  expiresAt: string | null;
  isPerpetual: boolean;
  signatureVerified: boolean;
  clockRollbackDetected: boolean;
  businessOperationsLocked: boolean;
  machineFingerprint: string;
  statusMessage: string;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export type ResolvedTheme = 'light' | 'dark';

export interface AppearanceState {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  systemPrefersDark: boolean;
}
