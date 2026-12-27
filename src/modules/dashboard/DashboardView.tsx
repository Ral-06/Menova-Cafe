import {
  AlertTriangle,
  Armchair,
  ArrowRight,
  Building2,
  Database,
  FileText,
  HardDrive,
  IndianRupee,
  Info,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  AppSetting,
  CafeProfile,
  DashboardPosSummary,
  SystemHealthInfo
} from '@/types/models';
import type { SidebarNavId } from '@/utils/constants';
import type { SettingsTab } from '@/modules/settings/SettingsView';
import { formatPaiseAsInr } from '@/utils/money';
import { formatMilliQuantity } from '@/utils/quantity';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DashboardView({
  cafe,
  settings,
  health,
  posSummary,
  onNavigate,
  onOpenSettingsTab
}: {
  cafe: CafeProfile | null;
  settings: AppSetting[];
  health: SystemHealthInfo | null;
  posSummary: DashboardPosSummary | null;
  onNavigate: (id: SidebarNavId) => void;
  onOpenSettingsTab: (tab: SettingsTab) => void;
}) {
  const settingsMap = new Map(settings.map((s) => [s.key, s.value]));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* First-Launch Setup Callout */}
      {cafe && !cafe.isInitialized ? (
        <div
          role="region"
          aria-label="Café setup required"
          className="flex flex-col justify-between gap-4 rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/40 p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                Complete First-Launch Café Setup
              </h2>
              <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                Configure your café name, address, phone number, optional logo, and receipt footer
                to initialize this Menova Local terminal. All data is stored locally in SQLite.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenSettingsTab('cafe')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-900 dark:bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer"
          >
            Configure Café Profile
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Today's Live Sales, Collections, Dues, Expenses & Est. Profit (derived strictly from SQLite) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today’s Net Sales</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {posSummary ? formatPaiseAsInr(posSummary.todayNetSalesPaise) : '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Gross: {posSummary ? formatPaiseAsInr(posSummary.todayGrossSalesPaise) : '₹0.00'} ·{' '}
                {posSummary?.todayOrdersCount ?? 0} orders
              </p>
            </div>
            <IndianRupee className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today’s Collections</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {posSummary
                  ? formatPaiseAsInr(
                      posSummary.todayCashCollectedPaise + posSummary.todayUpiCollectedPaise
                    )
                  : '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Cash: {posSummary ? formatPaiseAsInr(posSummary.todayCashCollectedPaise) : '₹0.00'}{' '}
                · UPI: {posSummary ? formatPaiseAsInr(posSummary.todayUpiCollectedPaise) : '₹0.00'}
              </p>
            </div>
            <ReceiptText className="h-5 w-5 text-slate-400 dark:text-slate-500" />
          </CardBody>
        </Card>

        <Card
          className="cursor-pointer transition hover:border-slate-300 dark:hover:border-slate-600"
          onClick={() => onNavigate('customers')}
        >
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Outstanding Dues</p>
              <p className="mt-1 text-lg font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                {posSummary ? formatPaiseAsInr(posSummary.totalOutstandingDuesPaise) : '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Avg Order:{' '}
                {posSummary ? formatPaiseAsInr(posSummary.todayAverageOrderPaise) : '₹0.00'}
              </p>
            </div>
            <Users className="h-5 w-5 text-rose-400" />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today’s Expenses</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {posSummary ? formatPaiseAsInr(posSummary.todayExpensesPaise) : '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Active daily operating expenses
              </p>
            </div>
            <ShoppingBag className="h-5 w-5 text-slate-400 dark:text-slate-500" />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Est. Gross Profit (Today)</p>
              <p className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {posSummary && posSummary.todayEstimatedGrossProfitPaise !== null
                  ? formatPaiseAsInr(posSummary.todayEstimatedGrossProfitPaise)
                  : 'N/A'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {posSummary && posSummary.todayEstimatedGrossProfitPaise !== null
                  ? `Est. Net after expenses: ${formatPaiseAsInr(
                      posSummary.todayEstimatedGrossProfitPaise - posSummary.todayExpensesPaise
                    )}`
                  : 'Link recipe & ingredient costs to track profit'}
              </p>
            </div>
            <FileText className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          </CardBody>
        </Card>

        <Card
          className="cursor-pointer transition hover:border-slate-300 dark:hover:border-slate-600"
          onClick={() => onNavigate('inventory')}
        >
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tables &amp; Stock Alerts</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {posSummary
                  ? `${posSummary.occupiedTablesCount} / ${posSummary.totalActiveTablesCount}`
                  : '0 / 0'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Low Stock: {posSummary?.lowStockIngredientsCount ?? 0} ·{' '}
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  Out: {posSummary?.outOfStockIngredientsCount ?? 0}
                </span>
              </p>
            </div>
            <Armchair className="h-5 w-5 text-amber-600 dark:text-amber-400" />
          </CardBody>
        </Card>
      </div>

      {/* Phase 1 System & Database Health Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Café Profile</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                {cafe?.isInitialized ? 'Initialized' : 'Pending Setup'}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                {cafe?.isInitialized ? cafe.name : 'Required before POS launch'}
              </p>
            </div>
            <Building2 className="h-5 w-5 text-slate-400 dark:text-slate-500" />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">SQLite Engine</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                {health ? (health.walMode ? 'WAL Active' : 'Standard') : 'Loading...'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {health
                  ? `FK ${health.foreignKeysEnabled ? 'ON' : 'OFF'} · Integrity ${health.integrityOk ? 'OK' : 'WARN'}`
                  : 'Checking database'}
              </p>
            </div>
            <Database className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Schema Migrations</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {health ? `${health.migrationsApplied} Applied` : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {health ? `DB Size: ${formatBytes(health.databaseSizeBytes)}` : '—'}
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-slate-400 dark:text-slate-500" />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Host Memory</p>
              <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {health ? `${health.totalMemoryMb} MB` : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {health ? `${health.freeMemoryMb} MB free · ${health.arch}` : '—'}
              </p>
            </div>
            <HardDrive className="h-5 w-5 text-slate-400 dark:text-slate-500" />
          </CardBody>
        </Card>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Orders + Café Identity */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader
              title="Recent Orders"
              description="Latest bills and active orders stored in SQLite."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('orders')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                >
                  View All Orders
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              }
            />
            <CardBody className="p-0">
              {!posSummary || posSummary.recentOrders.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No orders recorded yet. Open POS to create your first bill.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5">Bill / Order</th>
                        <th className="px-4 py-2.5">Customer / Table</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {posSummary.recentOrders.map((ord) => (
                        <tr
                          key={ord.id}
                          onClick={() => onNavigate('orders')}
                          className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1f2b42]"
                        >
                          <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                            {ord.billNumber ?? ord.orderNumber}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">
                            {ord.customerName || ord.tableLabel || 'Walk-In Takeaway'}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge
                              tone={
                                ord.paymentStatus === 'paid'
                                  ? 'success'
                                  : ord.paymentStatus === 'partial'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {ord.status} · {ord.paymentStatus}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                            {formatPaiseAsInr(ord.totalPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {/* 7-Day Sales Overview (Derived Strictly from SQLite) */}
          <Card>
            <CardHeader
              title="7-Day Sales &amp; Expenses Trend"
              description="Actual daily revenue and operating expenses recorded in SQLite."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                >
                  Full Analytics
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              }
            />
            <CardBody>
              {!posSummary || posSummary.recentDailySales.every((d) => d.netSalesPaise === 0 && d.expensesPaise === 0) ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No sales or expense records in the last 7 days yet.
                </p>
              ) : (
                (() => {
                  const maxPaise = Math.max(
                    1,
                    ...posSummary.recentDailySales.map((d) =>
                      Math.max(d.netSalesPaise, d.expensesPaise)
                    )
                  );
                  return (
                    <div className="space-y-2 text-xs">
                      {posSummary.recentDailySales.map((pt) => (
                        <div key={pt.date} className="grid grid-cols-12 items-center gap-2">
                          <span className="col-span-2 tabular-nums text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            {pt.date.slice(5)}
                          </span>
                          <div className="col-span-6 space-y-1">
                            <div className="h-2.5 w-full overflow-hidden rounded bg-slate-100 dark:bg-[#202e47]">
                              <div
                                className="h-full rounded bg-slate-900 dark:bg-amber-500"
                                style={{
                                  width: `${Math.min(100, Math.round((pt.netSalesPaise / maxPaise) * 100))}%`
                                }}
                              />
                            </div>
                          </div>
                          <span className="col-span-4 text-right text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                            {formatPaiseAsInr(pt.netSalesPaise)} ({pt.ordersCount})
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()
              )}
            </CardBody>
          </Card>

          {/* Café Identity Card */}
          <Card>
            <CardHeader
              title="Café Profile & Regional Configuration"
              description="Persisted locally in SQLite and shared across receipts and reports."
              action={
                <button
                  type="button"
                  onClick={() => onOpenSettingsTab('cafe')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Edit Profile
                </button>
              }
            />
            <CardBody>
              {cafe?.isInitialized ? (
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  {cafe.logoDataUrl ? (
                    <img
                      src={cafe.logoDataUrl}
                      alt={`${cafe.name} logo`}
                      className="h-20 w-20 shrink-0 rounded-lg border border-slate-200 dark:border-slate-800 object-contain bg-white dark:bg-[#162032] p-1"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1b263b] text-xs text-slate-400 dark:text-slate-500">
                      No Logo
                    </div>
                  )}

                  <dl className="grid flex-1 grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Café Name</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">{cafe.name}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Phone</dt>
                      <dd className="mt-0.5 text-slate-800 dark:text-slate-200 tabular-nums">{cafe.phone}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Address</dt>
                      <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {[cafe.address, cafe.city, cafe.state, cafe.postalCode]
                          .filter(Boolean)
                          .join(', ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Currency & Timezone</dt>
                      <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {cafe.currencyCode} ({cafe.currencySymbol}) · {cafe.timezone}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Date / Tax Policy</dt>
                      <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                        {settingsMap.get('business.date_format') ?? 'DD/MM/YYYY'} ·{' '}
                        {settingsMap.get('tax.enabled') === 'true'
                          ? `${settingsMap.get('tax.label') ?? 'Tax'} Enabled`
                          : 'Tax Disabled'}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1b263b] p-6 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No café profile saved yet.</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Save your café details in Settings to personalize bills and receipts.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenSettingsTab('cafe')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                  >
                    Open Café Profile Form
                  </button>
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Quick Actions */}
        <Card className="h-fit">
          <CardHeader
            title="POS & Operations"
            description="Active workflows"
            action={<StatusBadge tone="success">Phase 2 Active</StatusBadge>}
          />
          <CardBody className="space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="flex w-full items-center justify-between rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2.5 text-left text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <ShoppingBag className="h-3.5 w-3.5" />
                Open POS Billing
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tables')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
            >
              <span>Manage Halls & Tables</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('menu')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
            >
              <span>Manage Menu & Variants</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
            >
              <span>Customer Dues & Ledger</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            </button>
            {posSummary && posSummary.topSellingItems.length > 0 ? (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3 text-xs">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Best-Selling Items (Today)</div>
                <ul className="mt-1.5 space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                  {posSummary.topSellingItems.map((item) => (
                    <li key={item.productId} className="flex justify-between gap-2">
                      <span className="truncate">
                        {item.quantitySold}× {item.productName}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {formatPaiseAsInr(item.revenuePaise)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {posSummary &&
            (posSummary.outOfStockIngredientsCount > 0 ||
              posSummary.lowStockIngredients.length > 0) ? (
              <div
                aria-label="Inventory restock alerts"
                onClick={() => onNavigate('inventory')}
                className="cursor-pointer rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs space-y-2 hover:border-amber-300"
              >
                <div className="flex items-center justify-between font-semibold text-amber-950 dark:text-amber-200">
                  <span>
                    Restock Alerts ({posSummary.lowStockIngredientsCount})
                  </span>
                  {posSummary.outOfStockIngredientsCount > 0 ? (
                    <span className="rounded bg-rose-100 dark:bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:text-rose-300">
                      {posSummary.outOfStockIngredientsCount} OUT OF STOCK
                    </span>
                  ) : null}
                </div>
                <ul className="space-y-1.5 text-[11px]">
                  {posSummary.lowStockIngredients.slice(0, 6).map((ing) => {
                    const isOut = ing.currentStockMilli <= 0;
                    return (
                      <li
                        key={ing.id}
                        className={`flex items-center justify-between gap-2 rounded px-1.5 py-1 ${
                          isOut ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200' : 'text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        <span className="truncate font-medium">
                          {ing.name}{' '}
                          <span className="text-[10px] uppercase opacity-80">
                            ({isOut ? 'OUT OF STOCK' : 'LOW STOCK'})
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatMilliQuantity(ing.currentStockMilli, ing.unit)} / min{' '}
                          {formatMilliQuantity(ing.minStockMilli, ing.unit)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => onOpenSettingsTab('diagnostics')}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
            >
              <span>Database Health & Error Logs</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            </button>
          </CardBody>
        </Card>
      </div>

      {/* OS & Security Advisory */}
      {health ? (
        <Card>
          <CardBody className="flex items-start gap-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="text-xs text-slate-600 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                <FileText className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                Operating System & Security Advisory
              </div>
              <p className="mt-1 leading-relaxed">{health.windowsSupportNotice}</p>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
