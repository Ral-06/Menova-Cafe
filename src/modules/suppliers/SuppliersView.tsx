import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Building2, Edit2, IndianRupee, Plus, Search } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Purchase, Supplier, SupplierPayment, SupplierPaymentMethod } from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';

export function SuppliersView() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [search, setSearch] = useState('');
  const [onlyWithDues, setOnlyWithDues] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [details, setDetails] = useState<{
    supplier: Supplier;
    purchases: Purchase[];
    payments: SupplierPayment[];
  } | null>(null);

  // Supplier Modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');

  // Settle Modal
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleMethod, setSettleMethod] = useState<SupplierPaymentMethod>('cash');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleRef, setSettleRef] = useState('');
  const [settleKey, setSettleKey] = useState('');

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.menova.suppliers.list(search, onlyWithDues);
      if (res.ok) setSuppliers(res.data);
    } finally {
      setLoading(false);
    }
  }, [search, onlyWithDues]);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const openDetails = async (supplierId: string) => {
    const res = await window.menova.suppliers.getDetails(supplierId);
    if (res.ok) setDetails(res.data);
  };

  const openSupplierForm = (sup?: Supplier) => {
    setFeedback(null);
    if (sup) {
      setEditingSup(sup);
      setSupName(sup.name);
      setSupContact(sup.contactPerson);
      setSupPhone(sup.phone);
      setSupEmail(sup.email);
      setSupAddress(sup.address);
    } else {
      setEditingSup(null);
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupEmail('');
      setSupAddress('');
    }
    setSupModalOpen(true);
  };

  const handleSaveSupplier = async (e: FormEvent) => {
    e.preventDefault();
    const res = await window.menova.suppliers.save({
      id: editingSup?.id,
      name: supName,
      contactPerson: supContact,
      phone: supPhone,
      email: supEmail,
      address: supAddress
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setSupModalOpen(false);
    setFeedback({ type: 'success', text: `Supplier "${res.data.name}" saved.` });
    await loadSuppliers();
    if (details?.supplier.id === res.data.id) {
      await openDetails(res.data.id);
    }
  };

  const handleSettleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!details) return;
    let amountPaise = 0;
    try {
      amountPaise = parseRupeesToPaise(settleAmount);
    } catch {
      setFeedback({ type: 'error', text: 'Invalid amount.' });
      return;
    }
    const res = await window.menova.suppliers.recordPayment({
      supplierId: details.supplier.id,
      idempotencyKey: settleKey,
      method: settleMethod,
      amountPaise,
      referenceNumber: settleRef
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setSettleOpen(false);
    setFeedback({
      type: 'success',
      text: `Settled ${formatPaiseAsInr(amountPaise)} with ${details.supplier.name}.`
    });
    await Promise.all([loadSuppliers(), openDetails(details.supplier.id)]);
  };

  const totalPayables = suppliers.reduce((sum, s) => sum + s.outstandingBalancePaise, 0);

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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Suppliers</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {suppliers.length}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Suppliers With Payables</p>
            <p className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {suppliers.filter((s) => s.outstandingBalancePaise > 0).length}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Payable Balance</p>
            <p className="mt-1 text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
              {formatPaiseAsInr(totalPayables)}
            </p>
          </CardBody>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search suppliers..."
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyWithDues}
              onChange={(e) => setOnlyWithDues(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
            />
            Payables only
          </label>
        </div>

        <button
          type="button"
          onClick={() => openSupplierForm()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Supplier
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className={details ? 'lg:col-span-6' : 'lg:col-span-12'}>
          <CardHeader title="Supplier Directory" description="Vendor contacts and payable balances." />
          <CardBody className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading suppliers...</div>
            ) : suppliers.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center">
                <Building2 className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No suppliers added yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3 text-right">Purchased</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Balance</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {suppliers.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-[#1f2b42]">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{s.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{s.phone}</div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatPaiseAsInr(s.totalPurchasedPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatPaiseAsInr(s.totalPaidPaise)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                          {s.outstandingBalancePaise > 0
                            ? formatPaiseAsInr(s.outstandingBalancePaise)
                            : '₹0.00'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openDetails(s.id)}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                            >
                              Account
                            </button>
                            <button
                              type="button"
                              onClick={() => openSupplierForm(s)}
                              className="rounded border border-slate-200 dark:border-slate-800 p-1 text-slate-600 dark:text-slate-400 cursor-pointer"
                            >
                              <Edit2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        {details ? (
          <Card className="lg:col-span-6">
            <CardHeader
              title={details.supplier.name}
              description={`Payable Balance: ${formatPaiseAsInr(
                details.supplier.outstandingBalancePaise
              )}`}
              action={
                <div className="flex items-center gap-2">
                  {details.supplier.outstandingBalancePaise > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSettleMethod('cash');
                        setSettleAmount(
                          (details.supplier.outstandingBalancePaise / 100).toFixed(2)
                        );
                        setSettleRef('');
                        setSettleKey(crypto.randomUUID());
                        setSettleOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <IndianRupee className="h-3.5 w-3.5" />
                      Settle Balance
                    </button>
                  ) : (
                    <StatusBadge tone="success">Settled</StatusBadge>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetails(null)}
                    className="rounded border border-slate-200 dark:border-slate-800 px-2 py-1 text-xs text-slate-600 dark:text-slate-400 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              }
            />
            <CardBody className="space-y-4 text-xs">
              <div>
                <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  Payment History ({details.payments.length})
                </h4>
                {details.payments.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">No supplier payments recorded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {details.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 px-3 py-2 text-[11px]"
                      >
                        <div>
                          <span className="font-semibold uppercase">
                            {p.paymentKind.replace('_', ' ')} ({p.method.replace('_', ' ')})
                          </span>
                          <div className="text-slate-400 dark:text-slate-500">
                            {new Date(p.createdAt).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata'
                            })}
                          </div>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {formatPaiseAsInr(p.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>

      {/* Supplier Modal */}
      {supModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingSup ? 'Edit Supplier' : 'New Supplier'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingSup ? 'Edit Supplier' : 'New Supplier'}
              </h3>
            </div>
            <form onSubmit={handleSaveSupplier} className="space-y-4 p-5">
              <div>
                <label htmlFor="sup-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Supplier Name *
                </label>
                <input
                  id="sup-name"
                  type="text"
                  required
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sup-contact" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Contact Person
                  </label>
                  <input
                    id="sup-contact"
                    type="text"
                    value={supContact}
                    onChange={(e) => setSupContact(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sup-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Phone Number *
                  </label>
                  <input
                    id="sup-phone"
                    type="tel"
                    required
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="sup-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <input
                  id="sup-email"
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="sup-addr" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Address
                </label>
                <input
                  id="sup-addr"
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Settle Supplier Balance Modal */}
      {settleOpen && details ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Settle Payable — {details.supplier.name}
              </h3>
            </div>
            <form onSubmit={handleSettleSubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'upi', 'bank_transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSettleMethod(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold uppercase cursor-pointer ${
                      settleMethod === m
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
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Reference #</label>
                <input
                  type="text"
                  value={settleRef}
                  onChange={(e) => setSettleRef(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSettleOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Record Settlement
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
