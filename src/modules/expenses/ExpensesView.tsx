import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  Edit2,
  FolderPlus,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Tag
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Expense, ExpenseCategory, SupplierPaymentMethod } from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';

function todayIsoDate(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function ExpensesView() {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'cancelled'>('active');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showArchivedCategories, setShowArchivedCategories] = useState(false);

  // Expense form modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expCategoryId, setExpCategoryId] = useState('');
  const [expDescription, setExpDescription] = useState('');
  const [expAmountRupees, setExpAmountRupees] = useState('');
  const [expDate, setExpDate] = useState(todayIsoDate());
  const [expMethod, setExpMethod] = useState<SupplierPaymentMethod>('cash');
  const [expRef, setExpRef] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<Expense | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, expRes] = await Promise.all([
        window.menova.expenses.listCategories(showArchivedCategories),
        window.menova.expenses.list({
          search: search.trim() || undefined,
          categoryId: categoryFilter || undefined,
          status: statusFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          limit: 200
        })
      ]);
      if (catRes.ok) {
        setCategories(catRes.data);
      }
      if (expRes.ok) {
        setExpenses(expRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, statusFilter, fromDate, toDate, showArchivedCategories]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCategories = categories.filter((c) => !c.archivedAt && c.isActive);
  const activeExpensesTotalPaise = expenses
    .filter((e) => e.status === 'active')
    .reduce((sum, e) => sum + e.amountPaise, 0);

  const openNewExpense = () => {
    setFeedback(null);
    setEditingExpense(null);
    setExpCategoryId(activeCategories[0]?.id ?? '');
    setExpDescription('');
    setExpAmountRupees('');
    setExpDate(todayIsoDate());
    setExpMethod('cash');
    setExpRef('');
    setExpNotes('');
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: Expense) => {
    setFeedback(null);
    setEditingExpense(expense);
    setExpCategoryId(expense.categoryId);
    setExpDescription(expense.description);
    setExpAmountRupees((expense.amountPaise / 100).toFixed(2));
    setExpDate(expense.expenseDate);
    setExpMethod(expense.paymentMethod);
    setExpRef(expense.referenceNumber);
    setExpNotes(expense.notes);
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = async (e: FormEvent) => {
    e.preventDefault();
    const amountPaise = parseRupeesToPaise(expAmountRupees);
    if (amountPaise === null || amountPaise <= 0) {
      setFeedback({ type: 'error', text: 'Enter a valid expense amount greater than zero.' });
      return;
    }

    setSavingExpense(true);
    try {
      const res = await window.menova.expenses.save({
        id: editingExpense?.id,
        categoryId: expCategoryId,
        description: expDescription.trim(),
        amountPaise,
        expenseDate: expDate,
        paymentMethod: expMethod,
        referenceNumber: expRef.trim(),
        notes: expNotes.trim()
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setExpenseModalOpen(false);
      setFeedback({
        type: 'success',
        text: editingExpense
          ? `Expense ${res.data.expenseNumber} updated with audit log.`
          : `Recorded expense ${res.data.expenseNumber} (${formatPaiseAsInr(res.data.amountPaise)}).`
      });
      await loadData();
    } finally {
      setSavingExpense(false);
    }
  };

  const openCategoryForm = (cat?: ExpenseCategory) => {
    setFeedback(null);
    if (cat) {
      setEditingCategory(cat);
      setCatName(cat.name);
      setCatDescription(cat.description);
    } else {
      setEditingCategory(null);
      setCatName('');
      setCatDescription('');
    }
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCategory(true);
    try {
      const res = await window.menova.expenses.saveCategory({
        id: editingCategory?.id,
        name: catName.trim(),
        description: catDescription.trim(),
        isActive: true
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setCatModalOpen(false);
      setFeedback({ type: 'success', text: `Saved expense category "${res.data.name}".` });
      await loadData();
    } finally {
      setSavingCategory(false);
    }
  };

  const handleArchiveCategory = async (cat: ExpenseCategory, restore: boolean) => {
    const res = await window.menova.expenses.archiveCategory(cat.id, restore);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({
      type: 'success',
      text: restore ? `Restored category "${cat.name}".` : `Archived category "${cat.name}".`
    });
    await loadData();
  };

  const handleCancelExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const res = await window.menova.expenses.cancel({
        expenseId: cancelTarget.id,
        reason: cancelReason.trim()
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setCancelTarget(null);
      setCancelReason('');
      setFeedback({
        type: 'success',
        text: `Expense ${res.data.expenseNumber} reversed/cancelled cleanly.`
      });
      await loadData();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Expenses &amp; Overheads</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track daily utilities, rent, wages, and café overheads with full edit audit logs and
            safe reversals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCategoryForm()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Category
          </button>
          <button
            type="button"
            onClick={openNewExpense}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Expense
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Main Expense History */}
        <Card className="lg:col-span-8">
          <CardHeader
            title="Expense Register"
            description={`Showing ${expenses.length} entries · Active Total: ${formatPaiseAsInr(
              activeExpensesTotalPaise
            )}`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search # or description..."
                    className="w-44 rounded-lg border border-slate-300 dark:border-slate-700 py-1.5 pl-8 pr-2.5 text-xs"
                  />
                </div>
                <select
                  aria-label="Filter expense category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter expense status"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'active' | 'cancelled')
                  }
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
                >
                  <option value="active">Active Only</option>
                  <option value="cancelled">Cancelled Only</option>
                  <option value="all">All Statuses</option>
                </select>
              </div>
            }
          />
          <CardBody className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                From:
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                To:
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs"
                />
              </label>
              {(fromDate || toDate || categoryFilter || search) ? (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate('');
                    setToDate('');
                    setCategoryFilter('');
                    setSearch('');
                  }}
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 underline hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  Reset filters
                </button>
              ) : null}
            </div>

            {loading ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Loading expenses...</p>
            ) : expenses.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center">
                <Receipt className="mx-auto h-7 w-7 text-slate-400 dark:text-slate-500" />
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No expenses match current filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Expense</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5">Date &amp; Method</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {expenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50 dark:hover:bg-[#1f2b42]">
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{exp.description}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {exp.expenseNumber}
                            {exp.notes ? ` · ${exp.notes}` : ''}
                          </div>
                          {exp.status === 'cancelled' && exp.cancellationReason ? (
                            <div className="text-[11px] text-rose-600 dark:text-rose-400">
                              Cancelled: {exp.cancellationReason}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">{exp.categoryNameSnapshot}</td>
                        <td className="px-3 py-2.5">
                          <div className="tabular-nums text-slate-800 dark:text-slate-200">{exp.expenseDate}</div>
                          <div className="text-[11px] uppercase text-slate-500 dark:text-slate-400">
                            {exp.paymentMethod}
                            {exp.referenceNumber ? ` · ${exp.referenceNumber}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatPaiseAsInr(exp.amountPaise)}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge tone={exp.status === 'active' ? 'success' : 'danger'}>
                            {exp.status}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {exp.status === 'active' ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditExpense(exp)}
                                title="Edit expense"
                                className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                              >
                                <Edit2 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(exp);
                                  setCancelReason('');
                                }}
                                title="Cancel / Reverse expense"
                                className="rounded border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                              >
                                <Ban className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">Locked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Expense Categories Sidebar */}
        <Card className="lg:col-span-4">
          <CardHeader
            title="Expense Categories"
            description="Organize overhead tracking"
            action={
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArchivedCategories}
                  onChange={(e) => setShowArchivedCategories(e.target.checked)}
                />
                Archived
              </label>
            }
          />
          <CardBody className="space-y-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {cat.name}
                    </span>
                    {cat.archivedAt ? <StatusBadge tone="neutral">Archived</StatusBadge> : null}
                  </div>
                  {cat.description ? (
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{cat.description}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!cat.archivedAt ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openCategoryForm(cat)}
                        className="rounded border border-slate-200 dark:border-slate-800 p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                        title="Edit category"
                      >
                        <Edit2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleArchiveCategory(cat, false)}
                        className="rounded border border-slate-200 dark:border-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                      >
                        Archive
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleArchiveCategory(cat, true)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-800 px-2 py-0.5 text-[10px] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  )}
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Add/Edit Expense Modal */}
      {expenseModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingExpense ? `Edit ${editingExpense.expenseNumber}` : 'Record Expense'}
              </h3>
            </div>
            <form onSubmit={handleSaveExpense} className="space-y-3.5 p-5">
              <div>
                <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category *
                </label>
                <select
                  id="exp-cat"
                  required
                  value={expCategoryId}
                  onChange={(e) => setExpCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                >
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="exp-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description *
                </label>
                <input
                  id="exp-desc"
                  type="text"
                  required
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  placeholder="e.g. Monthly Electricity Bill"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="exp-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount (INR) *
                  </label>
                  <input
                    id="exp-amt"
                    type="text"
                    required
                    value={expAmountRupees}
                    onChange={(e) => setExpAmountRupees(e.target.value)}
                    placeholder="0.00"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="exp-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date *
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="exp-method" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Payment Method
                  </label>
                  <select
                    id="exp-method"
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as SupplierPaymentMethod)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-ref" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Reference / Bill #
                  </label>
                  <input
                    id="exp-ref"
                    type="text"
                    value={expRef}
                    onChange={(e) => setExpRef(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="exp-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  id="exp-notes"
                  type="text"
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer disabled:opacity-50"
                >
                  {savingExpense ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Category Modal */}
      {catModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingCategory ? 'Edit Category' : 'New Expense Category'}
              </h3>
            </div>
            <form onSubmit={handleSaveCategory} className="space-y-3.5 p-5">
              <div>
                <label htmlFor="cat-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category Name *
                </label>
                <input
                  id="cat-name"
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cat-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  id="cat-desc"
                  type="text"
                  value={catDescription}
                  onChange={(e) => setCatDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                >
                  {savingCategory ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Cancel / Reverse Confirmation Modal */}
      {cancelTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                Reverse Expense {cancelTarget.expenseNumber}
              </h3>
            </div>
            <form onSubmit={handleCancelExpense} className="space-y-3.5 p-5">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Reversing <strong>{cancelTarget.description}</strong> (
                {formatPaiseAsInr(cancelTarget.amountPaise)}) marks it cancelled while keeping an
                immutable audit record.
              </p>
              <div>
                <label htmlFor="cancel-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cancellation Reason *
                </label>
                <input
                  id="cancel-reason"
                  type="text"
                  required
                  minLength={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Entered duplicate electricity bill"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Keep Expense
                </button>
                <button
                  type="submit"
                  disabled={cancelling}
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800 cursor-pointer"
                >
                  {cancelling ? 'Reversing...' : 'Confirm Reversal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
