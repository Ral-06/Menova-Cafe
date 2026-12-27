import { useEffect, useState, type ReactNode } from 'react';
import {
  Armchair,
  BarChart3,
  Boxes,
  Building2,
  ChefHat,
  Coffee,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  UtensilsCrossed,
  Wallet,
  // WifiOff,
  type LucideIcon
} from 'lucide-react';
import { APP_META, SIDEBAR_NAV_ITEMS, type SidebarNavId } from '@/utils/constants';
import type {
  AuthSessionState,
  CafeProfile,
  LicenseStatusInfo,
  PermissionKey
} from '@/types/models';
import { StatusBadge } from '@/components/ui/StatusBadge';

const NAV_ICONS: Record<SidebarNavId, LucideIcon> = {
  dashboard: LayoutDashboard,
  pos: ShoppingBag,
  orders: ReceiptText,
  tables: Armchair,
  kitchen: ChefHat,
  menu: UtensilsCrossed,
  inventory: Boxes,
  purchases: Truck,
  suppliers: Building2,
  customers: Users,
  expenses: Wallet,
  reports: BarChart3,
  settings: Settings
};

function formatIstClock(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(date);
}

const NAV_REQUIRED_PERMISSION: Partial<Record<SidebarNavId, PermissionKey>> = {
  pos: 'pos.operate',
  orders: 'pos.operate',
  tables: 'tables.manage',
  kitchen: 'kitchen.operate',
  menu: 'menu.manage',
  inventory: 'inventory.manage',
  purchases: 'purchases.manage',
  suppliers: 'purchases.manage',
  customers: 'customers.manage',
  expenses: 'expenses.manage',
  reports: 'reports.view',
  settings: 'settings.manage'
};

export function AppShell({
  activeNav,
  onSelectNav,
  cafe,
  authSession,
  licenseStatus,
  onLogout,
  onOpenLicenseSettings,
  children
}: {
  activeNav: SidebarNavId;
  onSelectNav: (id: SidebarNavId) => void;
  cafe: CafeProfile | null;
  authSession?: AuthSessionState | null;
  licenseStatus?: LicenseStatusInfo | null;
  onLogout?: () => void;
  onOpenLicenseSettings?: () => void;
  children: ReactNode;
}) {
  const [clockText, setClockText] = useState(() => formatIstClock(new Date()));

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatIstClock(new Date()));
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const visibleNavItems = SIDEBAR_NAV_ITEMS.filter((item) => {
    if (!authSession?.hasUsers || !authSession.authenticated) {
      return true;
    }
    const reqPerm = NAV_REQUIRED_PERMISSION[item.id];
    return !reqPerm || authSession.permissions.includes(reqPerm);
  });

  const currentNav = visibleNavItems.find((i) => i.id === activeNav) ?? SIDEBAR_NAV_ITEMS[0];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0d1321] dark:text-slate-100">
      {/* Sidebar */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#090e1a]">
        {/* Brand */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-amber-400 dark:bg-amber-500/15 dark:text-amber-400 dark:ring-1 dark:ring-amber-500/30">
            <Coffee className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {APP_META.NAME}
            </div>
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {cafe?.isInitialized && cafe.name ? cafe.name : 'Setup Required · H1 Tech'}
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2.5 py-3">
          <ul className="space-y-0.5">
            {visibleNavItems.map((item) => {
              const Icon = NAV_ICONS[item.id];
              const isActive = item.id === activeNav;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectNav(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 dark:font-semibold'
                        : item.implemented
                          ? 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#162032] dark:hover:text-slate-100'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-[#162032] dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {!item.implemented ? (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          isActive
                            ? 'bg-slate-700 text-slate-200 dark:bg-slate-900/20 dark:text-slate-950'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        P{item.phase}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-slate-200 px-4 py-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex items-center justify-between">
            {/* <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
              <WifiOff className="h-3.5 w-3.5" />
              Offline Local
            </span> */}
            <span className="tabular-nums">v{APP_META.VERSION}</span>
          </div>
          <div className="mt-1 truncate text-slate-400 dark:text-slate-500">{APP_META.VENDOR}</div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
              {currentNav.label}
            </h1>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{currentNav.summary}</p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {cafe ? (
              <StatusBadge tone={cafe.isInitialized ? 'success' : 'warning'}>
                {cafe.isInitialized ? 'Cafe Configured' : 'Setup Pending'}
              </StatusBadge>
            ) : null}
            {/* <span className="hidden rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-300 sm:inline-block">
              INR (₹) · IST
            </span> */}
            <span className="text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">{clockText}</span>
            {authSession?.authenticated && authSession.currentUser ? (
              <div className="flex items-center gap-2 border-l border-slate-200 pl-3 dark:border-slate-700">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {authSession.currentUser.username} ({authSession.currentUser.role})
                </span>
                {onLogout ? (
                  <button
                    type="button"
                    onClick={onLogout}
                    title="Sign out"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Logout
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </header>

        {/* Trial / License Banner */}
        {licenseStatus && licenseStatus.uiPhase !== 'active' && licenseStatus.uiPhase !== 'trial_normal' ? (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 border-b px-6 py-2 text-xs ${
              licenseStatus.businessOperationsLocked
                ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200'
                : licenseStatus.uiPhase === 'trial_warning'
                  ? 'border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200'
            }`}
          >
            <span className="font-medium">{licenseStatus.statusMessage}</span>
            {onOpenLicenseSettings ? (
              <button
                type="button"
                onClick={onOpenLicenseSettings}
                className="shrink-0 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer"
              >
                Manage License
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Scrollable Canvas */}
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
