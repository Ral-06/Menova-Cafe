import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Edit2, IndianRupee, Plus, Search, Users } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  Customer,
  CustomerLedgerEntry,
  Order,
  PaymentMethod,
  PaymentRecord
} from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';

export function CustomersView() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [onlyWithDues, setOnlyWithDues] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Selected customer ledger
  const [selectedLedger, setSelectedLedger] = useState<{
    customer: Customer;
    entries: CustomerLedgerEntry[];
    payments: PaymentRecord[];
    orders: Order[];
  } | null>(null);
  const [ledgerTab, setLedgerTab] = useState<'ledger' | 'orders' | 'payments'>('ledger');

  // Customer form modal
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custNotes, setCustNotes] = useState('');

  // Settle due modal
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('cash');
  const [settleAmountRupees, setSettleAmountRupees] = useState('');
  const [settleRef, setSettleRef] = useState('');
  const [settleCashRupees, setSettleCashRupees] = useState('');
  const [settleUpiRupees, setSettleUpiRupees] = useState('');
  const [settleNotes, setSettleNotes] = useState('');
  const [settleKey, setSettleKey] = useState('');
  const [settling, setSettling] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.menova.customers.list(search, onlyWithDues);
      if (res.ok) setCustomers(res.data);
    } finally {
      setLoading(false);
    }
  }, [search, onlyWithDues]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const openLedger = async (customerId: string) => {
    const res = await window.menova.customers.getLedger(customerId);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    const ordersRes = await window.menova.orders.list({ limit: 150 });
    const customerOrders = ordersRes.ok
      ? ordersRes.data.filter((o) => o.customerId === customerId)
      : [];
    setSelectedLedger({
      ...res.data,
      orders: customerOrders
    });
    setLedgerTab('ledger');
  };

  const openCustomerForm = (cust?: Customer) => {
    setFeedback(null);
    if (cust) {
      setEditingCustomer(cust);
      setCustName(cust.name);
      setCustPhone(cust.phone);
      setCustEmail(cust.email);
      setCustNotes(cust.notes);
    } else {
      setEditingCustomer(null);
      setCustName('');
      setCustPhone('');
      setCustEmail('');
      setCustNotes('');
    }
    setCustModalOpen(true);
  };

  const handleSaveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    const res = await window.menova.customers.save({
      id: editingCustomer?.id,
      name: custName,
      phone: custPhone,
      email: custEmail,
      notes: custNotes
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCustModalOpen(false);
    setFeedback({ type: 'success', text: `Customer "${res.data.name}" saved.` });
    await loadCustomers();
    if (selectedLedger?.customer.id === res.data.id) {
      await openLedger(res.data.id);
    }
  };

  const openSettleModal = (cust: Customer) => {
    const fullRupees = (cust.outstandingBalancePaise / 100).toFixed(2);
    setSettleMethod('cash');
    setSettleAmountRupees(fullRupees);
    setSettleCashRupees(fullRupees);
    setSettleUpiRupees('0.00');
    setSettleRef('');
    setSettleNotes('');
    setSettleKey(crypto.randomUUID());
    setSettleOpen(true);
  };

  const handleSettleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedLedger) return;

    let amountPaise = 0;
    try {
      amountPaise = parseRupeesToPaise(settleAmountRupees);
    } catch {
      setFeedback({ type: 'error', text: 'Enter a valid settlement amount.' });
      return;
    }

    const splitLegs =
      settleMethod === 'split'
        ? (() => {
            const cash = parseRupeesToPaise(settleCashRupees || '0');
            const upi = parseRupeesToPaise(settleUpiRupees || '0');
            return [
              ...(cash > 0 ? [{ tenderMethod: 'cash' as const, amountPaise: cash }] : []),
              ...(upi > 0
                ? [{ tenderMethod: 'upi' as const, amountPaise: upi, referenceNumber: settleRef }]
                : [])
            ];
          })()
        : undefined;

    setSettling(true);
    try {
      const res = await window.menova.customers.settleDue({
        customerId: selectedLedger.customer.id,
        idempotencyKey: settleKey,
        method: settleMethod,
        amountPaise,
        referenceNumber: settleRef,
        notes: settleNotes,
        splitLegs
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setSettleOpen(false);
      setFeedback({
        type: 'success',
        text: `Recorded ${formatPaiseAsInr(res.data.payment.amountPaise)} due settlement.`
      });
      await Promise.all([loadCustomers(), openLedger(selectedLedger.customer.id)]);
    } finally {
      setSettling(false);
    }
  };

  const totalDuesPaise = customers.reduce((sum, c) => sum + c.outstandingBalancePaise, 0);
  const dueCustomersCount = customers.filter((c) => c.outstandingBalancePaise > 0).length;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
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

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Registered Customers</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {customers.length}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Accounts With Dues</p>
            <p className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
              {dueCustomersCount}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Outstanding Dues</p>
            <p className="mt-1 text-xl font-bold text-rose-700 dark:text-rose-400 tabular-nums">
              {formatPaiseAsInr(totalDuesPaise)}
            </p>
          </CardBody>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer by name or phone..."
              aria-label="Search customers"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyWithDues}
              onChange={(e) => setOnlyWithDues(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
            />
            Show dues only
          </label>
        </div>

        <button
          type="button"
          onClick={() => openCustomerForm()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          New Customer
        </button>
      </div>

      {/* Main Split: Customers Table + Selected Auditable Ledger */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className={selectedLedger ? 'lg:col-span-6' : 'lg:col-span-12'}>
          <CardHeader
            title="Customer Directory & Dues"
            description="Balances are derived from the append-only customer ledger."
          />
          <CardBody className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading customers...</div>
            ) : customers.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center">
                <Users className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No customers found</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add regular café customers to enable credit sales, partial payments, and ledger
                  tracking.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">Purchased</th>
                      <th className="px-4 py-3 text-right">Paid</th>
                      <th className="px-4 py-3 text-right">Outstanding</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {customers.map((c) => (
                      <tr
                        key={c.id}
                        className={`hover:bg-slate-50 dark:hover:bg-[#1f2b42] ${
                          selectedLedger?.customer.id === c.id ? 'bg-slate-50 dark:bg-[#1b263b]' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{c.phone}</div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                          {formatPaiseAsInr(c.totalPurchasedPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatPaiseAsInr(c.totalPaidPaise)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">
                          {c.outstandingBalancePaise > 0 ? (
                            <span className="text-rose-700 dark:text-rose-400">
                              {formatPaiseAsInr(c.outstandingBalancePaise)}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">₹0.00</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openLedger(c.id)}
                              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                            >
                              <BookOpen className="h-3 w-3" />
                              Ledger
                            </button>
                            <button
                              type="button"
                              onClick={() => openCustomerForm(c)}
                              title="Edit customer"
                              className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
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

        {/* Customer Ledger Panel */}
        {selectedLedger ? (
          <Card className="lg:col-span-6">
            <CardHeader
              title={`${selectedLedger.customer.name} — Auditable Ledger`}
              description={`${selectedLedger.customer.phone} · Balance: ${formatPaiseAsInr(
                selectedLedger.customer.outstandingBalancePaise
              )}`}
              action={
                <div className="flex items-center gap-2">
                  {selectedLedger.customer.outstandingBalancePaise > 0 ? (
                    <button
                      type="button"
                      onClick={() => openSettleModal(selectedLedger.customer)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      <IndianRupee className="h-3.5 w-3.5" />
                      Settle Due
                    </button>
                  ) : (
                    <StatusBadge tone="success">Cleared</StatusBadge>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedLedger(null)}
                    className="rounded border border-slate-200 dark:border-slate-800 px-2 py-1 text-xs text-slate-600 dark:text-slate-400 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              }
            />
            <CardBody className="space-y-4">
              <div className="flex gap-2 border-b border-slate-100 dark:border-slate-800 pb-2 text-xs">
                <button
                  type="button"
                  onClick={() => setLedgerTab('ledger')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    ledgerTab === 'ledger'
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
                  }`}
                >
                  Ledger ({selectedLedger.entries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerTab('orders')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    ledgerTab === 'orders'
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
                  }`}
                >
                  Order History ({selectedLedger.orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerTab('payments')}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    ledgerTab === 'payments'
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
                  }`}
                >
                  Payments ({selectedLedger.payments.length})
                </button>
              </div>

              {ledgerTab === 'ledger' ? (
                selectedLedger.entries.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No credit or order transactions recorded for this customer yet.
                  </p>
                ) : (
                  <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] font-semibold text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Description</th>
                          <th className="px-3 py-2 text-right">Debit</th>
                          <th className="px-3 py-2 text-right">Credit</th>
                          <th className="px-3 py-2 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {selectedLedger.entries.map((entry) => (
                          <tr key={entry.id}>
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-800 dark:text-slate-200">{entry.description}</div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                {new Date(entry.createdAt).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata'
                                })}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-rose-700 dark:text-rose-400">
                              {entry.debitPaise > 0 ? formatPaiseAsInr(entry.debitPaise) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                              {entry.creditPaise > 0 ? formatPaiseAsInr(entry.creditPaise) : '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                              {formatPaiseAsInr(entry.balanceAfterPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : null}

              {ledgerTab === 'orders' ? (
                selectedLedger.orders.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No orders linked to this customer yet.</p>
                ) : (
                  <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] font-semibold text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Order</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2 text-right">Total</th>
                          <th className="px-3 py-2 text-right">Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {selectedLedger.orders.map((order) => (
                          <tr key={order.id}>
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-900 dark:text-slate-100">{order.orderNumber}</div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                {new Date(order.createdAt).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata'
                                })}
                              </div>
                            </td>
                            <td className="px-3 py-2 capitalize text-slate-700 dark:text-slate-300">
                              {order.status} · {order.paymentStatus}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatPaiseAsInr(order.totalPaise)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                              {order.duePaise > 0 ? formatPaiseAsInr(order.duePaise) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : null}

              {ledgerTab === 'payments' ? (
                selectedLedger.payments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No payments recorded yet.</p>
                ) : (
                  <div className="max-h-96 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] font-semibold text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Payment</th>
                          <th className="px-3 py-2">Method</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                        {selectedLedger.payments.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2">
                              <div className="font-medium capitalize text-slate-800 dark:text-slate-200">
                                {p.paymentKind.replace('_', ' ')}
                              </div>
                              <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                {new Date(p.createdAt).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata'
                                })}
                              </div>
                            </td>
                            <td className="px-3 py-2 uppercase text-slate-600 dark:text-slate-400">{p.method}</td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatPaiseAsInr(p.amountPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : null}
            </CardBody>
          </Card>
        ) : null}
      </div>

      {/* Customer Modal */}
      {custModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingCustomer ? 'Edit Customer' : 'New Customer'}
              </h3>
            </div>
            <form onSubmit={handleSaveCustomer} className="space-y-4 p-5">
              <div>
                <label htmlFor="cust-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Customer Name *
                </label>
                <input
                  id="cust-name"
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Phone Number *
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  required
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cust-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <input
                  id="cust-email"
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cust-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  id="cust-notes"
                  type="text"
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCustModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Settle Due Modal */}
      {settleOpen && selectedLedger ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Settle Due — {selectedLedger.customer.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Outstanding Balance:{' '}
                <strong>
                  {formatPaiseAsInr(selectedLedger.customer.outstandingBalancePaise)}
                </strong>
              </p>
            </div>
            <form onSubmit={handleSettleSubmit} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Payment Method</label>
                <div className="mt-1.5 grid grid-cols-3 gap-2">
                  {(['cash', 'upi', 'split'] as const).map((m) => (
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
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="settle-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Amount Collecting (₹ INR)
                </label>
                <input
                  id="settle-amt"
                  type="text"
                  required
                  value={settleAmountRupees}
                  onChange={(e) => setSettleAmountRupees(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                />
              </div>

              {settleMethod === 'split' ? (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      Cash Part (₹)
                    </label>
                    <input
                      type="text"
                      value={settleCashRupees}
                      onChange={(e) => setSettleCashRupees(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      UPI Part (₹)
                    </label>
                    <input
                      type="text"
                      value={settleUpiRupees}
                      onChange={(e) => setSettleUpiRupees(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                </div>
              ) : null}

              {settleMethod !== 'cash' ? (
                <div>
                  <label htmlFor="settle-ref" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    UPI Reference / UTR (Optional)
                  </label>
                  <input
                    id="settle-ref"
                    type="text"
                    value={settleRef}
                    onChange={(e) => setSettleRef(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              ) : null}

              <div>
                <label htmlFor="settle-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  id="settle-notes"
                  type="text"
                  value={settleNotes}
                  onChange={(e) => setSettleNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSettleOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={settling}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {settling ? 'Recording...' : 'Record Settlement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
