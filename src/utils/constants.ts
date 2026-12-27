import type { SettingCategory } from '@/types/models';

export const APP_META = {
  NAME: 'Menova Local',
  VENDOR: 'H1 Technology',
  VERSION: '0.1.0',
  PHASE: 'Production Candidate — Phases 1–8',
  DEFAULT_CURRENCY_CODE: 'INR' as const,
  DEFAULT_CURRENCY_SYMBOL: '₹' as const,
  DEFAULT_TIMEZONE: 'Asia/Kolkata' as const,
  WINDOWS_SUPPORT_NOTICE:
    'Windows 10 standard support has ended (October 14, 2025). For production commercial deployments, H1 Technology recommends migrating capable hardware to Windows 11 64-bit or enrolling in supported security updates, enabling full-disk encryption (BitLocker), and maintaining offline USB backups.'
} as const;

export interface DefaultSettingDefinition {
  key: string;
  value: string;
  category: SettingCategory;
  description: string;
}

export const DEFAULT_SETTINGS: readonly DefaultSettingDefinition[] = [
  {
    key: 'business.date_format',
    value: 'DD/MM/YYYY',
    category: 'business',
    description: 'Display date format used across bills and reports'
  },
  {
    key: 'business.time_format',
    value: '12h',
    category: 'business',
    description: 'Clock display format (12h or 24h)'
  },
  {
    key: 'business.allow_negative_stock',
    value: 'false',
    category: 'business',
    description: 'Owner-controlled override allowing inventory stock to go below zero (disabled by default)'
  },
  {
    key: 'tax.enabled',
    value: 'false',
    category: 'tax',
    description: 'Optional configurable tax display (disabled by default; not automated legal tax compliance)'
  },
  {
    key: 'tax.label',
    value: 'GST',
    category: 'tax',
    description: 'Tax label printed on bills when optional tax is enabled'
  },
  {
    key: 'tax.default_rate_bps',
    value: '0',
    category: 'tax',
    description: 'Optional default tax rate in basis points (e.g. 500 = 5.00%)'
  },
  {
    key: 'receipt.paper_width_mm',
    value: '80',
    category: 'receipt',
    description: 'Thermal printer paper width in millimetres (80mm standard)'
  },
  {
    key: 'receipt.show_phone',
    value: 'true',
    category: 'receipt',
    description: 'Print café phone number in receipt header'
  },
  {
    key: 'receipt.show_address',
    value: 'true',
    category: 'receipt',
    description: 'Print café street address in receipt header'
  },
  {
    key: 'receipt.show_gstin',
    value: 'false',
    category: 'receipt',
    description: 'Print optional GSTIN on receipt when configured'
  },
  {
    key: 'receipt.printer_name',
    value: '',
    category: 'receipt',
    description: 'Target OS/thermal printer device name (blank lets operator pick or use OS default)'
  },
  {
    key: 'receipt.silent_print',
    value: 'false',
    category: 'receipt',
    description: 'Send 58mm/80mm receipts silently to the configured thermal printer without a print popup'
  },
  {
    key: 'backup.auto_daily_enabled',
    value: 'true',
    category: 'backup',
    description: 'Enable automatic daily SQLite backup (activated in Phase 7)'
  },
  {
    key: 'backup.retention_days',
    value: '14',
    category: 'backup',
    description: 'Number of daily backups retained during rotation'
  },
  {
    key: 'backup.destination_dir',
    value: '',
    category: 'backup',
    description: 'Custom backup directory path (blank uses default application data backups folder)'
  }
] as const;

export type SidebarNavId =
  | 'dashboard'
  | 'pos'
  | 'orders'
  | 'tables'
  | 'kitchen'
  | 'menu'
  | 'inventory'
  | 'purchases'
  | 'suppliers'
  | 'customers'
  | 'expenses'
  | 'reports'
  | 'settings';

export interface SidebarNavItem {
  id: SidebarNavId;
  label: string;
  phase: number;
  implemented: boolean;
  summary: string;
}

export const SIDEBAR_NAV_ITEMS: readonly SidebarNavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    phase: 1,
    implemented: true,
    summary: 'Café readiness, database health, and operational overview'
  },
  {
    id: 'pos',
    label: 'POS',
    phase: 2,
    implemented: true,
    summary: 'Fast billing, cart, dine-in/takeaway, cash/UPI/split/partial payments'
  },
  {
    id: 'orders',
    label: 'Orders',
    phase: 2,
    implemented: true,
    summary: 'Order lifecycle history, bills, reprints, cancellations, and refunds'
  },
  {
    id: 'tables',
    label: 'Tables',
    phase: 2,
    implemented: true,
    summary: 'Halls, dining tables, seating capacity, transfers, and merges'
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    phase: 3,
    implemented: true,
    summary: 'Kitchen Order Tickets (KOT), prep status tracking, and kitchen history'
  },
  {
    id: 'menu',
    label: 'Menu',
    phase: 2,
    implemented: true,
    summary: 'Categories, products, variants, pricing in paise, and archiving'
  },
  {
    id: 'inventory',
    label: 'Inventory',
    phase: 4,
    implemented: true,
    summary: 'Ingredients, stock movement ledger, recipes, and wastage tracking'
  },
  {
    id: 'purchases',
    label: 'Purchases',
    phase: 4,
    implemented: true,
    summary: 'Supplier purchase bills, stock receipts, and reversals'
  },
  {
    id: 'suppliers',
    label: 'Suppliers',
    phase: 4,
    implemented: true,
    summary: 'Supplier directory, payable balances, and settlements'
  },
  {
    id: 'customers',
    label: 'Customers',
    phase: 2,
    implemented: true,
    summary: 'Customer directory, credit dues, partial payments, and auditable ledger'
  },
  {
    id: 'expenses',
    label: 'Expenses',
    phase: 5,
    implemented: true,
    summary: 'Daily operating expenses, categories, and audit trail'
  },
  {
    id: 'reports',
    label: 'Reports',
    phase: 6,
    implemented: true,
    summary: 'Sales, collections, inventory valuation, PDFKit & CSV exports'
  },
  {
    id: 'settings',
    label: 'Settings',
    phase: 1,
    implemented: true,
    summary: 'Café profile, regional & receipt settings, system diagnostics, and logs'
  }
] as const;
