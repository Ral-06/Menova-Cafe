import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Printer, ReceiptText, RotateCcw, Search, ShoppingBag, XCircle } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import type {
  CafeProfile,
  KitchenTicket,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  TenderMethod
} from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';

function orderStatusTone(status: OrderStatus): BadgeTone {
  switch (status) {
    case 'completed':
      return 'success';
    case 'cancelled':
      return 'danger';
    case 'draft':
      return 'neutral';
    default:
      return 'info';
  }
}

function paymentStatusTone(status: PaymentStatus): BadgeTone {
  switch (status) {
    case 'paid':
      return 'success';
    case 'partial':
      return 'warning';
    case 'refunded':
      return 'neutral';
    default:
      return 'danger';
  }
}

export function OrdersView({
  cafe,
  onOpenInPos
}: {
  cafe: CafeProfile | null;
  onOpenInPos: (orderId: string) => void;
}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderTickets, setOrderTickets] = useState<KitchenTicket[]>([]);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentStatus | 'all'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Collect balance modal
  const [collectOpen, setCollectOpen] = useState(false);
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>('cash');
  const [collectAmount, setCollectAmount] = useState('');
  const [collectCash, setCollectCash] = useState('');
  const [collectUpi, setCollectUpi] = useState('');
  const [collectRef, setCollectRef] = useState('');
  const [collectKey, setCollectKey] = useState('');

  // Cancel / Refund modal
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundMethod, setRefundMethod] = useState<TenderMethod>('cash');
  const [refundReason, setRefundReason] = useState('');
  const [refundKey, setRefundKey] = useState('');
  const [printingReprint, setPrintingReprint] = useState(false);

  const handlePhysicalReprint = async (orderId: string) => {
    setPrintingReprint(true);
    setFeedback(null);
    try {
      const res = await window.menova.printing.printOrderReceipt(orderId, true);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error.message });
        return;
      }
      setFeedback({ type: 'success', text: res.data.message });
    } finally {
      setPrintingReprint(false);
    }
  };

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.menova.orders.list({
        status: statusFilter,
        paymentStatus: paymentFilter,
        search,
        limit: 100
      });
      if (res.ok) {
        setOrders(res.data);
        if (selectedOrder) {
          const fresh = res.data.find((o) => o.id === selectedOrder.id);
          if (fresh) setSelectedOrder(fresh);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, paymentFilter, search, selectedOrder]);

  useEffect(() => {
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, paymentFilter, search]);

  useEffect(() => {
    if (!selectedOrder) {
      setOrderTickets([]);
      return;
    }
    void (async () => {
      const res = await window.menova.kitchen.getByOrder(selectedOrder.id);
      if (res.ok) {
        setOrderTickets(res.data);
      }
    })();
  }, [selectedOrder]);

  const handleStatusStep = async (order: Order, next: OrderStatus) => {
    const res = await window.menova.orders.updateStatus(order.id, next);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setSelectedOrder(res.data);
    setFeedback({ type: 'success', text: `Order ${res.data.orderNumber} marked ${next}.` });
    await loadOrders();
  };

  const handleCollectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    let amountPaise = 0;
    try {
      amountPaise = parseRupeesToPaise(collectAmount);
    } catch {
      setFeedback({ type: 'error', text: 'Invalid amount.' });
      return;
    }

    const splitLegs =
      collectMethod === 'split'
        ? (() => {
            const cash = parseRupeesToPaise(collectCash || '0');
            const upi = parseRupeesToPaise(collectUpi || '0');
            return [
              ...(cash > 0 ? [{ tenderMethod: 'cash' as const, amountPaise: cash }] : []),
              ...(upi > 0
                ? [{ tenderMethod: 'upi' as const, amountPaise: upi, referenceNumber: collectRef }]
                : [])
            ];
          })()
        : undefined;

    const res = await window.menova.orders.recordPayment({
      orderId: selectedOrder.id,
      idempotencyKey: collectKey,
      method: collectMethod,
      amountPaise,
      referenceNumber: collectRef,
      splitLegs,
      markCompletedIfPaid: true,
      allowCreditDue: amountPaise < selectedOrder.duePaise
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCollectOpen(false);
    setSelectedOrder(res.data.order);
    setFeedback({ type: 'success', text: `Collected ${formatPaiseAsInr(amountPaise)}.` });
    await loadOrders();
  };

  const handleCancelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const res = await window.menova.orders.cancel({
      orderId: selectedOrder.id,
      reason: cancelReason
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCancelOpen(false);
    setCancelReason('');
    setSelectedOrder(res.data);
    setFeedback({ type: 'success', text: `Order ${res.data.orderNumber} cancelled.` });
    await loadOrders();
  };

  const handleRefundSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const res = await window.menova.orders.refund({
      orderId: selectedOrder.id,
      idempotencyKey: refundKey,
      method: refundMethod,
      amountPaise: selectedOrder.paidPaise,
      reason: refundReason
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setRefundOpen(false);
    setRefundReason('');
    setSelectedOrder(res.data.order);
    setFeedback({
      type: 'success',
      text: `Refunded ${formatPaiseAsInr(res.data.payment.amountPaise)} for ${res.data.order.orderNumber}.`
    });
    await loadOrders();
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

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, bill #, customer, table..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <select
          aria-label="Filter order status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as OrderStatus | 'all')}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-xs"
        >
          <option value="all">All Order Statuses</option>
          <option value="draft">Draft</option>
          <option value="confirmed">Confirmed</option>
          <option value="preparing">Preparing</option>
          <option value="ready">Ready</option>
          <option value="served">Served</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          aria-label="Filter payment status"
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as PaymentStatus | 'all')}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-xs"
        >
          <option value="all">All Payment Statuses</option>
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partial</option>
          <option value="paid">Paid</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className={selectedOrder ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <CardHeader
            title="Orders & Bill History"
            description="Auditable order lifecycle, billing records, and payment statuses."
          />
          <CardBody className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading orders...</div>
            ) : orders.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center">
                <ReceiptText className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No orders recorded yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Orders created in the POS will appear here with full bill and payment history.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Order / Bill</th>
                      <th className="px-4 py-3">Type / Table</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {orders.map((ord) => (
                      <tr
                        key={ord.id}
                        onClick={() => setSelectedOrder(ord)}
                        className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1f2b42] ${
                          selectedOrder?.id === ord.id ? 'bg-slate-50 dark:bg-[#1b263b]' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {ord.billNumber ?? ord.orderNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ord.customerName || 'Walk-In Guest'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          {ord.orderType === 'dine_in' ? ord.tableLabel || 'Dine-In' : 'Takeaway'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={orderStatusTone(ord.status)}>{ord.status}</StatusBadge>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge tone={paymentStatusTone(ord.paymentStatus)}>
                            {ord.paymentStatus}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatPaiseAsInr(ord.totalPaise)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                          {ord.duePaise > 0 ? formatPaiseAsInr(ord.duePaise) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        {selectedOrder ? (
          <Card className="lg:col-span-5">
            <CardHeader
              title={`${selectedOrder.billNumber ?? selectedOrder.orderNumber}`}
              description={`${cafe?.name || 'Menova Café'} · ${new Date(
                selectedOrder.createdAt
              ).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`}
              action={
                <button
                  type="button"
                  disabled={printingReprint}
                  onClick={() => void handlePhysicalReprint(selectedOrder.id)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer disabled:opacity-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {printingReprint ? 'Printing...' : 'Reprint'}
                </button>
              }
            />
            <CardBody className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={orderStatusTone(selectedOrder.status)}>
                  Order: {selectedOrder.status}
                </StatusBadge>
                <StatusBadge tone={paymentStatusTone(selectedOrder.paymentStatus)}>
                  Payment: {selectedOrder.paymentStatus}
                </StatusBadge>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3 space-y-1.5">
                {selectedOrder.items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>
                      {item.quantity}× {item.productNameSnapshot}
                      {item.variantNameSnapshot ? ` (${item.variantNameSnapshot})` : ''}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatPaiseAsInr(item.lineTotalPaise)}
                    </span>
                  </div>
                ))}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {formatPaiseAsInr(selectedOrder.subtotalPaise)}
                    </span>
                  </div>
                  {selectedOrder.discountPaise > 0 ? (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Discount</span>
                      <span className="tabular-nums">
                        -{formatPaiseAsInr(selectedOrder.discountPaise)}
                      </span>
                    </div>
                  ) : null}
                  {selectedOrder.taxPaise > 0 ? (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Tax ({(selectedOrder.taxRateBps / 100).toFixed(2)}%)</span>
                      <span className="tabular-nums">
                        {formatPaiseAsInr(selectedOrder.taxPaise)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between font-bold text-slate-900 dark:text-slate-100">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {formatPaiseAsInr(selectedOrder.totalPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Paid</span>
                    <span className="tabular-nums">{formatPaiseAsInr(selectedOrder.paidPaise)}</span>
                  </div>
                  {selectedOrder.duePaise > 0 ? (
                    <div className="flex justify-between font-bold text-rose-700 dark:text-rose-400">
                      <span>Remaining Due</span>
                      <span className="tabular-nums">
                        {formatPaiseAsInr(selectedOrder.duePaise)}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              {selectedOrder.payments.length > 0 ? (
                <div>
                  <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Payment History</h4>
                  <div className="space-y-1.5">
                    {selectedOrder.payments.map((p) => (
                      <div
                        key={p.id}
                        className="rounded border border-slate-200 dark:border-slate-800 px-3 py-2 text-[11px]"
                      >
                        <div className="flex justify-between font-semibold">
                          <span className="uppercase">
                            {p.paymentKind.replace('_', ' ')} ({p.method})
                          </span>
                          <span className="tabular-nums">{formatPaiseAsInr(p.amountPaise)}</span>
                        </div>
                        {p.allocations.length > 1 ? (
                          <div className="mt-0.5 text-slate-500 dark:text-slate-400">
                            {p.allocations
                              .map(
                                (a) =>
                                  `${a.tenderMethod.toUpperCase()}: ${formatPaiseAsInr(a.amountPaise)}`
                              )
                              .join(' + ')}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {orderTickets.length > 0 ? (
                <div>
                  <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Kitchen Tickets ({orderTickets.length})
                  </h4>
                  <div className="space-y-1.5">
                    {orderTickets.map((kt) => (
                      <div
                        key={kt.id}
                        className="flex items-center justify-between rounded border border-slate-200 dark:border-slate-800 px-3 py-2 text-[11px]"
                      >
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{kt.ticketNumber}</span>
                          <span className="ml-2 text-slate-500 dark:text-slate-400">
                            {kt.items.filter((i) => i.status === 'active').length} active items
                          </span>
                        </div>
                        <StatusBadge
                          tone={
                            kt.status === 'ready'
                              ? 'success'
                              : kt.status === 'cancelled'
                                ? 'danger'
                                : kt.status === 'served'
                                  ? 'neutral'
                                  : 'info'
                          }
                        >
                          {kt.status}
                        </StatusBadge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Lifecycle & Financial Actions */}
              <div className="flex flex-wrap gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                {!['completed', 'cancelled'].includes(selectedOrder.status) ? (
                  <button
                    type="button"
                    onClick={() => onOpenInPos(selectedOrder.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    Edit in POS
                  </button>
                ) : null}

                {selectedOrder.duePaise > 0 && selectedOrder.status !== 'cancelled' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const amt = (selectedOrder.duePaise / 100).toFixed(2);
                      setCollectMethod('cash');
                      setCollectAmount(amt);
                      setCollectCash(amt);
                      setCollectUpi('0.00');
                      setCollectRef('');
                      setCollectKey(crypto.randomUUID());
                      setCollectOpen(true);
                    }}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    Collect Balance ({formatPaiseAsInr(selectedOrder.duePaise)})
                  </button>
                ) : null}

                {selectedOrder.status === 'confirmed' ? (
                  <button
                    type="button"
                    onClick={() => void handleStatusStep(selectedOrder, 'preparing')}
                    className="rounded-lg border border-sky-300 dark:border-sky-700/70 bg-sky-50 dark:bg-sky-950/45 px-3 py-1.5 font-semibold text-sky-900 dark:text-sky-200 cursor-pointer"
                  >
                    Mark Preparing
                  </button>
                ) : null}
                {selectedOrder.status === 'preparing' ? (
                  <button
                    type="button"
                    onClick={() => void handleStatusStep(selectedOrder, 'ready')}
                    className="rounded-lg border border-sky-300 dark:border-sky-700/70 bg-sky-50 dark:bg-sky-950/45 px-3 py-1.5 font-semibold text-sky-900 dark:text-sky-200 cursor-pointer"
                  >
                    Mark Ready
                  </button>
                ) : null}
                {selectedOrder.status === 'ready' ? (
                  <button
                    type="button"
                    onClick={() => void handleStatusStep(selectedOrder, 'served')}
                    className="rounded-lg border border-sky-300 dark:border-sky-700/70 bg-sky-50 dark:bg-sky-950/45 px-3 py-1.5 font-semibold text-sky-900 dark:text-sky-200 cursor-pointer"
                  >
                    Mark Served
                  </button>
                ) : null}

                {!['completed', 'cancelled'].includes(selectedOrder.status) &&
                selectedOrder.paidPaise === 0 ? (
                  <button
                    type="button"
                    onClick={() => setCancelOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] px-3 py-1.5 font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Order
                  </button>
                ) : null}

                {selectedOrder.paidPaise > 0 && selectedOrder.paymentStatus !== 'refunded' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRefundMethod('cash');
                      setRefundReason('');
                      setRefundKey(crypto.randomUUID());
                      setRefundOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] px-3 py-1.5 font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Refund & Reverse
                  </button>
                ) : null}
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>

      {/* Collect Remaining Balance Modal */}
      {collectOpen && selectedOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Collect Balance — {selectedOrder.billNumber ?? selectedOrder.orderNumber}
              </h3>
            </div>
            <form onSubmit={handleCollectSubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'upi', 'split'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCollectMethod(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold uppercase cursor-pointer ${
                      collectMethod === m
                        ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Amount (₹)</label>
                <input
                  type="text"
                  required
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              {collectMethod === 'split' ? (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">Cash (₹)</label>
                    <input
                      type="text"
                      value={collectCash}
                      onChange={(e) => setCollectCash(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">UPI (₹)</label>
                    <input
                      type="text"
                      value={collectUpi}
                      onChange={(e) => setCollectUpi(e.target.value)}
                      className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                </div>
              ) : null}
              {collectMethod !== 'cash' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    UPI Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={collectRef}
                    onChange={(e) => setCollectRef(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              ) : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCollectOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Cancel Order Modal */}
      {cancelOpen && selectedOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cancel {selectedOrder.orderNumber}
              </h3>
            </div>
            <form onSubmit={handleCancelSubmit} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cancellation Reason *
                </label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Guest changed mind"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Confirm Cancellation
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Refund Modal */}
      {refundOpen && selectedOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Refund & Reverse — {selectedOrder.billNumber ?? selectedOrder.orderNumber}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Refunding collected amount:{' '}
                <strong>{formatPaiseAsInr(selectedOrder.paidPaise)}</strong>
              </p>
            </div>
            <form onSubmit={handleRefundSubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-2">
                {(['cash', 'upi'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRefundMethod(m)}
                    className={`rounded-lg border py-2 text-xs font-semibold uppercase cursor-pointer ${
                      refundMethod === m
                        ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Refund Reason *</label>
                <input
                  type="text"
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="e.g. Wrong order billed"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Confirm Full Refund
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
