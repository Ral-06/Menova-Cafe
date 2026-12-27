import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  TrendingUp
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { useTheme } from '@/theme/ThemeProvider';
import type { ComprehensiveReport } from '@/types/models';
import { formatPaiseAsInr } from '@/utils/money';
import { formatMilliQuantity } from '@/utils/quantity';

function isoDaysAgo(daysAgo: number): string {
  const dt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function monthStartIso(): string {
  const today = isoDaysAgo(0);
  return `${today.slice(0, 7)}-01`;
}

type ReportTab = 'sales' | 'products' | 'expenses' | 'inventory' | 'purchases';
type CsvSection = 'sales' | 'expenses' | 'dues' | 'inventory' | 'products';

export function ReportsView() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const [fromDate, setFromDate] = useState(isoDaysAgo(6));
  const [toDate, setToDate] = useState(isoDaysAgo(0));
  const [report, setReport] = useState<ComprehensiveReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ReportTab>('sales');
  const [csvSection, setCsvSection] = useState<CsvSection>('sales');
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadReport = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await window.menova.reports.generate({ fromDate, toDate });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setReport(res.data);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const applyPreset = (preset: 'today' | 'week' | 'month') => {
    const today = isoDaysAgo(0);
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'week') {
      setFromDate(isoDaysAgo(6));
      setToDate(today);
    } else {
      setFromDate(monthStartIso());
      setToDate(today);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await window.menova.reports.exportCsv({ fromDate, toDate }, csvSection);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      if (!res.data.cancelled && res.data.filePath) {
        setFeedback({ type: 'success', text: `CSV saved to ${res.data.filePath}` });
      }
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      const res = await window.menova.reports.exportPdf({ fromDate, toDate });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      if (!res.data.cancelled && res.data.filePath) {
        setFeedback({ type: 'success', text: `PDF report saved to ${res.data.filePath}` });
      }
    } finally {
      setExporting(false);
    }
  };

  const chartData =
    report?.dailyTrend.map((d) => ({
      date: d.date.slice(5),
      'Gross Sales': Number((d.grossSalesPaise / 100).toFixed(2)),
      'Net Sales': Number((d.netSalesPaise / 100).toFixed(2)),
      Expenses: Number((d.expensesPaise / 100).toFixed(2))
    })) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Business Analytics &amp; Reports
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All metrics are strictly computed from committed SQLite transactions, recipes, stock
            movements, and expense records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => applyPreset('today')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPreset('week')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            7 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset('month')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            This Month
          </button>
          <input
            aria-label="Report start date"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
          />
          <span className="text-xs text-slate-400 dark:text-slate-500">to</span>
          <input
            aria-label="Report end date"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => void loadReport()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] px-4 py-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">CSV Dataset:</span>
          <select
            aria-label="CSV export dataset"
            value={csvSection}
            onChange={(e) => setCsvSection(e.target.value as CsvSection)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1 text-xs"
          >
            <option value="sales">Daily Sales &amp; Expenses</option>
            <option value="products">Product Performance</option>
            <option value="expenses">Expense Categories</option>
            <option value="dues">Outstanding Customer Dues</option>
            <option value="inventory">Inventory Valuation</option>
          </select>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 dark:bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Export PDF Report
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {feedback ? (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {loading || !report ? (
        <Card>
          <CardBody>
            <p className="text-xs text-slate-500 dark:text-slate-400">Generating report...</p>
          </CardBody>
        </Card>
      ) : (
        <>
          {/* KPI Summary Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardBody>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Net Sales Revenue</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatPaiseAsInr(report.sales.netSalesPaise)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {report.sales.ordersCount} orders · Discounts:{' '}
                  {formatPaiseAsInr(report.sales.discountsPaise)}
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Payment Collections</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatPaiseAsInr(report.collections.netCollectedPaise)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Cash: {formatPaiseAsInr(report.collections.cashCollectedPaise)} · UPI:{' '}
                  {formatPaiseAsInr(report.collections.upiCollectedPaise)}
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Expenses &amp; Credit Purchases
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-rose-700 dark:text-rose-400">
                  {formatPaiseAsInr(report.expenses.totalExpensesPaise)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Purchases: {formatPaiseAsInr(report.purchasesAndSuppliers.totalPurchasedPaise)} · Cust Dues:{' '}
                  {formatPaiseAsInr(report.dues.totalOutstandingCustomerDuesPaise)}
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Estimated Profit</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {report.profitability.estimatedGrossProfitPaise !== null
                    ? formatPaiseAsInr(report.profitability.estimatedGrossProfitPaise)
                    : 'N/A'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {report.profitability.estimatedNetOperatingProfitPaise !== null
                    ? `Est. Operating: ${formatPaiseAsInr(
                        report.profitability.estimatedNetOperatingProfitPaise
                      )} (${report.profitability.ordersWithRecipeCostCount}/${
                        report.sales.ordersCount
                      } orders costed)`
                    : 'Link recipe ingredient costs to calculate profit'}
                </p>
              </CardBody>
            </Card>
          </div>

          {/* Chart */}
          <Card>
            <CardHeader
              title="Revenue, Collections &amp; Overheads Trend (INR)"
              description={`${report.fromDate} to ${report.toDate}`}
              action={<TrendingUp className="h-4 w-4 text-slate-400 dark:text-slate-500" />}
            />
            <CardBody>
              {chartData.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No daily records in selected period.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={isDark ? '#28354d' : '#e2e8f0'}
                      />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                        axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                        tickLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }}
                        axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                        tickLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isDark ? '#162032' : '#ffffff',
                          borderColor: isDark ? '#394b6b' : '#cbd5e1',
                          borderRadius: '8px',
                          color: isDark ? '#f1f5f9' : '#0f172a',
                          fontSize: '12px'
                        }}
                        labelStyle={{ color: isDark ? '#cbd5e1' : '#334155', fontWeight: 600 }}
                      />
                      <Legend
                        wrapperStyle={{
                          fontSize: '12px',
                          color: isDark ? '#cbd5e1' : '#334155'
                        }}
                      />
                      <Bar
                        dataKey="Gross Sales"
                        fill={isDark ? '#60a5fa' : '#64748b'}
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Net Sales"
                        fill={isDark ? '#f59e0b' : '#0f172a'}
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Expenses"
                        fill={isDark ? '#fb7185' : '#e11d48'}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Breakdown Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            {(
              [
                ['sales', 'Sales & Collections'],
                ['products', 'Products & Categories'],
                ['expenses', 'Expenses & Profitability'],
                ['inventory', 'Inventory & Wastage'],
                ['purchases', 'Purchases & Dues']
              ] as [ReportTab, string][]
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  activeTab === tab
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                    : 'bg-white dark:bg-[#162032] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'sales' ? (
            <Card>
              <CardHeader
                title="Daily Sales &amp; Overheads"
                description={`Net Collected: ${formatPaiseAsInr(
                  report.collections.netCollectedPaise
                )} · Refunds: ${formatPaiseAsInr(report.collections.refundsPaise)}`}
              />
              <CardBody className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2 text-right">Orders</th>
                      <th className="px-3 py-2 text-right">Gross Sales</th>
                      <th className="px-3 py-2 text-right">Net Sales</th>
                      <th className="px-3 py-2 text-right">Expenses</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {report.dailyTrend.map((d) => (
                      <tr key={d.date}>
                        <td className="px-3 py-2 tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {d.date}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{d.ordersCount}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatPaiseAsInr(d.grossSalesPaise)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">
                          {formatPaiseAsInr(d.netSalesPaise)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-rose-700 dark:text-rose-400">
                          {formatPaiseAsInr(d.expensesPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          ) : null}

          {activeTab === 'products' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader title="Product Performance" />
                <CardBody className="overflow-x-auto">
                  {report.topProducts.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No items sold in range.</p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Product</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {report.topProducts.map((p) => (
                          <tr key={p.productName}>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                              {p.productName}
                              <span className="ml-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                                ({p.categoryName})
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{p.quantitySold}</td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">
                              {formatPaiseAsInr(p.revenuePaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Category Performance" />
                <CardBody className="overflow-x-auto">
                  {report.byCategory.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No category sales in range.</p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2 text-right">Units</th>
                          <th className="px-3 py-2 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {report.byCategory.map((c) => (
                          <tr key={c.categoryName}>
                            <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                              {c.categoryName}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{c.quantitySold}</td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">
                              {formatPaiseAsInr(c.revenuePaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CardBody>
              </Card>
            </div>
          ) : null}

          {activeTab === 'expenses' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader title="Expense Breakdown by Category" />
                <CardBody>
                  {report.expenses.byCategory.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No active expenses in date range.</p>
                  ) : (
                    <div className="space-y-2">
                      {report.expenses.byCategory.map((c) => (
                        <div
                          key={c.categoryName}
                          className="flex items-center justify-between rounded-lg border border-slate-100 dark:border-slate-800 px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {c.categoryName} ({c.count})
                          </span>
                          <span className="font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                            {formatPaiseAsInr(c.totalPaise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader
                  title="Profitability Estimate"
                  description="Based on recipe ingredient consumption costs recorded on sales"
                />
                <CardBody className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Net Sales Revenue</span>
                    <span className="font-semibold tabular-nums">
                      {formatPaiseAsInr(report.sales.netSalesPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">
                      Estimated Recipe COGS ({report.profitability.ordersWithRecipeCostCount}{' '}
                      orders)
                    </span>
                    <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                      − {formatPaiseAsInr(report.profitability.estimatedCogsPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">Estimated Gross Profit</span>
                    <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {report.profitability.estimatedGrossProfitPaise !== null
                        ? formatPaiseAsInr(report.profitability.estimatedGrossProfitPaise)
                        : 'Unavailable (no recipe cost data)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Operating Expenses</span>
                    <span className="font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                      − {formatPaiseAsInr(report.expenses.totalExpensesPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 text-sm">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Estimated Net Operating Profit
                    </span>
                    <span className="font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {report.profitability.estimatedNetOperatingProfitPaise !== null
                        ? formatPaiseAsInr(report.profitability.estimatedNetOperatingProfitPaise)
                        : 'Unavailable'}
                    </span>
                  </div>
                  {report.profitability.ordersWithRecipeCostCount < report.sales.ordersCount ? (
                    <p className="rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-2 text-[11px] text-amber-900 dark:text-amber-200">
                      Cost coverage notice: Recipe COGS tracked for{' '}
                      {report.profitability.ordersWithRecipeCostCount} of{' '}
                      {report.sales.ordersCount} order(s). Unlinked items exclude ingredient cost.
                    </p>
                  ) : null}
                </CardBody>
              </Card>
            </div>
          ) : null}

          {activeTab === 'inventory' ? (
            <Card>
              <CardHeader
                title="Inventory Valuation &amp; Wastage Summary"
                description={`Stock Valuation: ${formatPaiseAsInr(
                  report.inventory.totalValuationPaise
                )} · Movements in Range: ${report.inventory.movementsInRangeCount} · Low Stock Items: ${
                  report.inventory.lowStockCount
                }`}
              />
              <CardBody>
                {report.inventory.wastageByIngredient.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No wastage or damaged-stock movements recorded in selected date range.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Ingredient</th>
                        <th className="px-3 py-2 text-right">Wasted Qty</th>
                        <th className="px-3 py-2 text-right">Estimated Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {report.inventory.wastageByIngredient.map((w) => (
                        <tr key={w.ingredientName}>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {w.ingredientName}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatMilliQuantity(w.totalWastageMilli)} {w.unit}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-rose-700 dark:text-rose-400">
                            {formatPaiseAsInr(w.estimatedLossPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardBody>
            </Card>
          ) : null}

          {activeTab === 'purchases' ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <Card>
                <CardHeader title="Purchases &amp; Supplier Payables" />
                <CardBody className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Confirmed Purchases in Range</span>
                    <span className="font-semibold tabular-nums">
                      {report.purchasesAndSuppliers.confirmedPurchasesCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Total Purchased Value</span>
                    <span className="font-semibold tabular-nums">
                      {formatPaiseAsInr(report.purchasesAndSuppliers.totalPurchasedPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      Current Total Supplier Balance Due
                    </span>
                    <span className="font-bold tabular-nums text-rose-700 dark:text-rose-400">
                      {formatPaiseAsInr(report.purchasesAndSuppliers.totalSupplierPayablesPaise)}
                    </span>
                  </div>
                </CardBody>
              </Card>

              <Card>
                <CardHeader title="Customer Credit &amp; Dues" />
                <CardBody className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Customers with Active Dues</span>
                    <span className="font-semibold tabular-nums">
                      {report.dues.customersWithDuesCount}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 dark:border-slate-800 pt-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      Total Outstanding Customer Receivables
                    </span>
                    <span className="font-bold tabular-nums text-rose-700 dark:text-rose-400">
                      {formatPaiseAsInr(report.dues.totalOutstandingCustomerDuesPaise)}
                    </span>
                  </div>
                </CardBody>
              </Card>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
