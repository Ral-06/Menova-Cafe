import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Plus, RotateCcw, Search, Trash2, Truck } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  Ingredient,
  Purchase,
  PurchaseStatus,
  Supplier,
  SupplierPaymentMethod
} from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';
import { formatMilliQuantity, parseQuantityToMilli } from '@/utils/quantity';

interface PurchaseRowDraft {
  ingredientId: string;
  quantityText: string;
  unitCostRupees: string;
}

export function PurchasesView() {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);

  const [statusFilter, setStatusFilter] = useState<PurchaseStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // New / Edit Draft Purchase Modal
  const [purModalOpen, setPurModalOpen] = useState(false);
  const [editingPurId, setEditingPurId] = useState<string | undefined>(undefined);
  const [purSupplierId, setPurSupplierId] = useState('');
  const [purInvoiceNo, setPurInvoiceNo] = useState('');
  const [purDate, setPurDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [purNotes, setPurNotes] = useState('');
  const [purRows, setPurRows] = useState<PurchaseRowDraft[]>([]);

  // Supplier Payment Modal on Purchase
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState<SupplierPaymentMethod>('cash');
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payKey, setPayKey] = useState('');

  // Reverse Modal
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState('');
  const [reverseKey, setReverseKey] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes, iRes] = await Promise.all([
        window.menova.purchases.list({ status: statusFilter, search, limit: 100 }),
        window.menova.suppliers.list('', false),
        window.menova.inventory.listIngredients(false)
      ]);
      if (pRes.ok) {
        setPurchases(pRes.data);
        if (selectedPurchase) {
          const fresh = pRes.data.find((p) => p.id === selectedPurchase.id);
          if (fresh) setSelectedPurchase(fresh);
        }
      }
      if (sRes.ok) setSuppliers(sRes.data);
      if (iRes.ok) setIngredients(iRes.data);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, selectedPurchase]);

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, search]);

  const openPurchaseModal = (draft?: Purchase) => {
    setFeedback(null);
    if (draft) {
      setEditingPurId(draft.id);
      setPurSupplierId(draft.supplierId);
      setPurInvoiceNo(draft.invoiceNumber);
      setPurDate(draft.purchaseDate);
      setPurNotes(draft.notes);
      setPurRows(
        draft.items.map((i) => ({
          ingredientId: i.ingredientId,
          quantityText: formatMilliQuantity(i.quantityMilli).replaceAll(',', ''),
          unitCostRupees: (i.unitCostPaise / 100).toFixed(2)
        }))
      );
    } else {
      setEditingPurId(undefined);
      setPurSupplierId(suppliers[0]?.id ?? '');
      setPurInvoiceNo('');
      setPurDate(new Date().toISOString().slice(0, 10));
      setPurNotes('');
      setPurRows(
        ingredients[0]
          ? [{ ingredientId: ingredients[0].id, quantityText: '1', unitCostRupees: '0.00' }]
          : []
      );
    }
    setPurModalOpen(true);
  };

  const handleSavePurchase = async (confirmPurchase: boolean) => {
    const items = [];
    for (const r of purRows) {
      try {
        items.push({
          ingredientId: r.ingredientId,
          quantityMilli: parseQuantityToMilli(r.quantityText),
          unitCostPaise: parseRupeesToPaise(r.unitCostRupees)
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Invalid quantity or unit cost.'
        });
        return;
      }
    }

    const res = await window.menova.purchases.save({
      id: editingPurId,
      supplierId: purSupplierId,
      invoiceNumber: purInvoiceNo,
      purchaseDate: purDate,
      notes: purNotes,
      items,
      confirmPurchase
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }

    setPurModalOpen(false);
    setSelectedPurchase(res.data);
    setFeedback({
      type: 'success',
      text: confirmPurchase
        ? `Confirmed ${res.data.purchaseNumber} and updated ingredient stock.`
        : `Saved draft purchase ${res.data.purchaseNumber} (stock not updated yet).`
    });
    await loadData();
  };

  const handleConfirmDraft = async (pur: Purchase) => {
    const res = await window.menova.purchases.confirm(pur.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setSelectedPurchase(res.data);
    setFeedback({
      type: 'success',
      text: `Confirmed ${res.data.purchaseNumber} and received stock.`
    });
    await loadData();
  };

  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPurchase) return;
    let amountPaise = 0;
    try {
      amountPaise = parseRupeesToPaise(payAmount);
    } catch {
      setFeedback({ type: 'error', text: 'Invalid payment amount.' });
      return;
    }

    const res = await window.menova.suppliers.recordPayment({
      supplierId: selectedPurchase.supplierId,
      purchaseId: selectedPurchase.id,
      idempotencyKey: payKey,
      method: payMethod,
      amountPaise,
      referenceNumber: payRef
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setPayOpen(false);
    setFeedback({
      type: 'success',
      text: `Recorded ${formatPaiseAsInr(amountPaise)} payment to ${selectedPurchase.supplierNameSnapshot}.`
    });
    await loadData();
  };

  const handleReverseSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPurchase) return;
    const res = await window.menova.purchases.reverse({
      purchaseId: selectedPurchase.id,
      idempotencyKey: reverseKey,
      reason: reverseReason
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setReverseOpen(false);
    setReverseReason('');
    setSelectedPurchase(res.data);
    setFeedback({
      type: 'success',
      text: `Reversed ${res.data.purchaseNumber} cleanly.`
    });
    await loadData();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {feedback ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search purchase #, invoice #, supplier..."
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
          <select
            aria-label="Filter purchase status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PurchaseStatus | 'all')}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled / Reversed</option>
          </select>
        </div>

        <button
          type="button"
          disabled={suppliers.length === 0 || ingredients.length === 0}
          onClick={() => openPurchaseModal()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Purchase
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className={selectedPurchase ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <CardHeader
            title="Purchase Bills"
            description="Only confirmed purchases update inventory stock and supplier payable balances."
          />
          <CardBody className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading purchases...</div>
            ) : purchases.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center">
                <Truck className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No purchase bills yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add a Supplier and Ingredients first, then record draft or confirmed purchases.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Purchase #</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {purchases.map((p) => (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedPurchase(p)}
                        className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1f2b42] ${
                          selectedPurchase?.id === p.id ? 'bg-slate-50 dark:bg-[#1b263b]' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{p.purchaseNumber}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{p.purchaseDate}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{p.supplierNameSnapshot}</td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={
                              p.status === 'confirmed'
                                ? 'success'
                                : p.status === 'cancelled'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {p.status}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={
                              p.paymentStatus === 'paid'
                                ? 'success'
                                : p.paymentStatus === 'partial'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {p.paymentStatus}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatPaiseAsInr(p.totalPaise)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                          {p.duePaise > 0 ? formatPaiseAsInr(p.duePaise) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        {selectedPurchase ? (
          <Card className="lg:col-span-5">
            <CardHeader
              title={selectedPurchase.purchaseNumber}
              description={`${selectedPurchase.supplierNameSnapshot} · ${selectedPurchase.purchaseDate}`}
              action={
                <StatusBadge
                  tone={
                    selectedPurchase.status === 'confirmed'
                      ? 'success'
                      : selectedPurchase.status === 'cancelled'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {selectedPurchase.status}
                </StatusBadge>
              }
            />
            <CardBody className="space-y-4 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3 space-y-1.5">
                {selectedPurchase.items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>
                      {item.ingredientNameSnapshot} (
                      {formatMilliQuantity(item.quantityMilli, item.unitSnapshot)})
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatPaiseAsInr(item.lineTotalPaise)}
                    </span>
                  </div>
                ))}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex justify-between font-bold text-slate-900 dark:text-slate-100">
                  <span>Total Cost</span>
                  <span className="tabular-nums">{formatPaiseAsInr(selectedPurchase.totalPaise)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Paid</span>
                  <span className="tabular-nums">{formatPaiseAsInr(selectedPurchase.paidPaise)}</span>
                </div>
                {selectedPurchase.duePaise > 0 ? (
                  <div className="flex justify-between font-bold text-rose-700 dark:text-rose-400">
                    <span>Due Payable</span>
                    <span className="tabular-nums">
                      {formatPaiseAsInr(selectedPurchase.duePaise)}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedPurchase.status === 'draft' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openPurchaseModal(selectedPurchase)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Edit Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleConfirmDraft(selectedPurchase)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm & Receive Stock
                    </button>
                  </>
                ) : null}

                {selectedPurchase.status === 'confirmed' && selectedPurchase.duePaise > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPayMethod('cash');
                      setPayAmount((selectedPurchase.duePaise / 100).toFixed(2));
                      setPayRef('');
                      setPayKey(crypto.randomUUID());
                      setPayOpen(true);
                    }}
                    className="rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-1.5 font-semibold text-white dark:text-slate-950 cursor-pointer"
                  >
                    Record Payment
                  </button>
                ) : null}

                {selectedPurchase.status !== 'cancelled' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReverseReason('');
                      setReverseKey(crypto.randomUUID());
                      setReverseOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] px-3 py-1.5 font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {selectedPurchase.status === 'draft' ? 'Cancel Draft' : 'Reverse Purchase'}
                  </button>
                ) : null}
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>

      {/* Purchase Form Modal */}
      {purModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Purchase Bill"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4 overflow-y-auto"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl my-8">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingPurId ? 'Edit Draft Purchase' : 'New Purchase Entry'}
              </h3>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="pur-sup" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Supplier *
                  </label>
                  <select
                    id="pur-sup"
                    value={purSupplierId}
                    onChange={(e) => setPurSupplierId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pur-date" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Purchase Date *
                  </label>
                  <input
                    id="pur-date"
                    type="date"
                    value={purDate}
                    onChange={(e) => setPurDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pur-inv" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Supplier Invoice #
                  </label>
                  <input
                    id="pur-inv"
                    type="text"
                    value={purInvoiceNo}
                    onChange={(e) => setPurInvoiceNo(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="pur-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Notes
                  </label>
                  <input
                    id="pur-notes"
                    type="text"
                    value={purNotes}
                    onChange={(e) => setPurNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Purchase Items</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPurRows((prev) => [
                        ...prev,
                        {
                          ingredientId: ingredients[0]?.id ?? '',
                          quantityText: '1',
                          unitCostRupees: '0.00'
                        }
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Item
                  </button>
                </div>

                {purRows.map((row, idx) => {
                  const ing = ingredients.find((i) => i.id === row.ingredientId);
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={row.ingredientId}
                        onChange={(e) =>
                          setPurRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, ingredientId: e.target.value } : r
                            )
                          )
                        }
                        className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1.5 text-xs"
                      >
                        {ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={row.quantityText}
                        onChange={(e) =>
                          setPurRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, quantityText: e.target.value } : r
                            )
                          )
                        }
                        placeholder={`Qty (${ing?.unit ?? ''})`}
                        className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1.5 text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={row.unitCostRupees}
                        onChange={(e) =>
                          setPurRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, unitCostRupees: e.target.value } : r
                            )
                          )
                        }
                        placeholder="₹ / unit"
                        className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1.5 text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={purRows.length <= 1}
                        onClick={() => setPurRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1.5 text-rose-600 dark:text-rose-400 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setPurModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleSavePurchase(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => void handleSavePurchase(true)}
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                >
                  Confirm & Receive Stock
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Record Supplier Payment Modal */}
      {payOpen && selectedPurchase ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pay Supplier — {selectedPurchase.purchaseNumber}
              </h3>
            </div>
            <form onSubmit={handlePaySubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'upi', 'bank_transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold uppercase cursor-pointer ${
                      payMethod === m
                        ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m.replace('_', ' ')}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Amount (₹)</label>
                <input
                  type="text"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reference Number (Optional)
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Reverse Purchase Modal */}
      {reverseOpen && selectedPurchase ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Reverse {selectedPurchase.purchaseNumber}
              </h3>
            </div>
            <form onSubmit={handleReverseSubmit} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Reason *</label>
                <input
                  type="text"
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="e.g. Wrong invoice quantity"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReverseOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Confirm Reversal
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
