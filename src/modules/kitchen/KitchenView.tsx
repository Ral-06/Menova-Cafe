import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Ban,
  ChefHat,
  Clock,
  Printer,
  RefreshCw,
  Search,
  X,
  XCircle
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import type {
  CafeProfile,
  DiningTable,
  KitchenTicket,
  KitchenTicketItem,
  KitchenTicketStatus
} from '@/types/models';

type KitchenTab = 'active_queue' | 'history';

function ticketStatusTone(status: KitchenTicketStatus): BadgeTone {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'preparing':
      return 'info';
    case 'ready':
      return 'success';
    case 'served':
      return 'neutral';
    case 'cancelled':
      return 'danger';
  }
}

function nextTicketTransition(
  status: KitchenTicketStatus
): { next: KitchenTicketStatus; label: string } | null {
  switch (status) {
    case 'pending':
      return { next: 'preparing', label: 'Start Preparing' };
    case 'preparing':
      return { next: 'ready', label: 'Mark Ready' };
    case 'ready':
      return { next: 'served', label: 'Mark Served' };
    default:
      return null;
  }
}

function formatIstTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

export function KitchenView({ cafe }: { cafe: CafeProfile | null }) {
  const [tab, setTab] = useState<KitchenTab>('active_queue');
  const [statusFilter, setStatusFilter] = useState<KitchenTicketStatus | 'all'>('all');
  const [tableFilter, setTableFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [tickets, setTickets] = useState<KitchenTicket[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [printingKot, setPrintingKot] = useState(false);
  const [kotPrintStatus, setKotPrintStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const handlePhysicalKotPrint = async (ticketId: string) => {
    setPrintingKot(true);
    setKotPrintStatus(null);
    try {
      const res = await window.menova.printing.printKitchenTicket(ticketId);
      if (!res.ok) {
        setKotPrintStatus({ type: 'error', text: res.error.message });
        return;
      }
      setKotPrintStatus({ type: 'success', text: res.data.message });
    } finally {
      setPrintingKot(false);
    }
  };

  // Cancel Ticket Modal
  const [cancelTicketTarget, setCancelTicketTarget] = useState<KitchenTicket | null>(null);
  const [cancelTicketReason, setCancelTicketReason] = useState('');

  // Cancel Item Modal
  const [cancelItemTarget, setCancelItemTarget] = useState<{
    ticket: KitchenTicket;
    item: KitchenTicketItem;
  } | null>(null);
  const [cancelItemReason, setCancelItemReason] = useState('');

  // Reprint Slip Modal
  const [printSlipTicket, setPrintSlipTicket] = useState<KitchenTicket | null>(null);

  const loadKitchen = useCallback(async () => {
    setLoading(true);
    try {
      const effectiveStatus =
        tab === 'history'
          ? 'history'
          : statusFilter === 'all'
            ? 'active_queue'
            : statusFilter;

      const [kotRes, tblRes] = await Promise.all([
        window.menova.kitchen.listTickets({
          status: effectiveStatus,
          tableId: tableFilter !== 'all' ? tableFilter : undefined,
          search,
          limit: 100
        }),
        window.menova.tables.listTables(false)
      ]);

      if (kotRes.ok) setTickets(kotRes.data);
      if (tblRes.ok) setTables(tblRes.data);
    } finally {
      setLoading(false);
    }
  }, [tab, statusFilter, tableFilter, search]);

  useEffect(() => {
    void loadKitchen();
  }, [loadKitchen]);

  const counts = useMemo(() => {
    return {
      pending: tickets.filter((t) => t.status === 'pending').length,
      preparing: tickets.filter((t) => t.status === 'preparing').length,
      ready: tickets.filter((t) => t.status === 'ready').length
    };
  }, [tickets]);

  const handleAdvanceStatus = async (ticket: KitchenTicket, nextStatus: KitchenTicketStatus) => {
    const res = await window.menova.kitchen.updateStatus({
      ticketId: ticket.id,
      nextStatus
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({
      type: 'success',
      text: `${res.data.ticketNumber} updated to ${res.data.status}.`
    });
    await loadKitchen();
  };

  const handleCancelTicketSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTicketTarget) return;
    const res = await window.menova.kitchen.cancelTicket({
      ticketId: cancelTicketTarget.id,
      reason: cancelTicketReason
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCancelTicketTarget(null);
    setCancelTicketReason('');
    setFeedback({
      type: 'success',
      text: `Cancelled ${res.data.ticketNumber}.`
    });
    await loadKitchen();
  };

  const handleCancelItemSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelItemTarget) return;
    const res = await window.menova.kitchen.cancelItem({
      ticketId: cancelItemTarget.ticket.id,
      ticketItemId: cancelItemTarget.item.id,
      reason: cancelItemReason
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCancelItemTarget(null);
    setCancelItemReason('');
    setFeedback({
      type: 'success',
      text: `Cancelled "${cancelItemTarget.item.productNameSnapshot}" on ${res.data.ticket.ticketNumber}${
        res.data.orderUpdated ? ' and updated order totals.' : '.'
      }`
    });
    await loadKitchen();
  };

  const handleReprint = async (ticket: KitchenTicket) => {
    const res = await window.menova.kitchen.recordReprint(ticket.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setPrintSlipTicket(res.data);
    await loadKitchen();
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {feedback ? (
        <div
          role="status"
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Kitchen views"
          className="inline-flex gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] p-1"
        >
          <button
            role="tab"
            aria-selected={tab === 'active_queue'}
            type="button"
            onClick={() => {
              setTab('active_queue');
              setStatusFilter('all');
            }}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'active_queue'
                ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
            }`}
          >
            Active Kitchen Queue
          </button>
          <button
            role="tab"
            aria-selected={tab === 'history'}
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'history'
                ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
            }`}
          >
            Kitchen History
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search KOT #, Order #, Table..."
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-1.5 pl-8 pr-3 text-xs"
            />
          </div>

          <select
            aria-label="Filter by table"
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Tables & Takeaway</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.hallName} · T{t.tableNumber}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadKitchen()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Queue Status Filter Bar */}
      {tab === 'active_queue' ? (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'All Active' },
              { id: 'pending', label: `Pending (${counts.pending})` },
              { id: 'preparing', label: `Preparing (${counts.preparing})` },
              { id: 'ready', label: `Ready (${counts.ready})` }
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                statusFilter === f.id
                  ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      ) : null}

      {/* Ticket Grid */}
      {loading ? (
        <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">Loading kitchen tickets...</div>
      ) : tickets.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center justify-center py-12 text-center">
            <ChefHat className="h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
              {tab === 'active_queue'
                ? 'No active tickets in the kitchen queue'
                : 'No completed or cancelled tickets in history yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Kitchen Order Tickets are automatically generated when confirmed orders are placed in
              the POS.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((ticket) => {
            const transition = nextTicketTransition(ticket.status);
            const isEditable = !['served', 'cancelled'].includes(ticket.status);

            return (
              <Card
                key={ticket.id}
                className={`flex flex-col justify-between ${
                  ticket.status === 'ready'
                    ? 'border-emerald-300 dark:border-emerald-700/70'
                    : ticket.status === 'preparing'
                      ? 'border-sky-300 dark:border-sky-700/70'
                      : ticket.status === 'pending'
                        ? 'border-amber-300 dark:border-amber-700/70'
                        : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <CardHeader
                    title={ticket.ticketNumber}
                    description={`${ticket.orderNumberSnapshot} · ${
                      ticket.orderType === 'dine_in'
                        ? ticket.tableLabelSnapshot || 'Dine-In'
                        : 'Takeaway'
                    }`}
                    action={
                      <div className="flex items-center gap-1.5">
                        {ticket.reprintCount > 0 ? (
                          <StatusBadge tone="neutral">
                            Reprint #{ticket.reprintCount}
                          </StatusBadge>
                        ) : null}
                        <StatusBadge tone={ticketStatusTone(ticket.status)}>
                          {ticket.status}
                        </StatusBadge>
                      </div>
                    }
                  />
                  <CardBody className="space-y-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5" />
                      <span>{formatIstTime(ticket.createdAt)}</span>
                    </div>

                    <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#1b263b]/80">
                      {ticket.items.map((item) => {
                        const cancelled = item.status === 'cancelled';
                        return (
                          <li
                            key={item.id}
                            className="flex items-start justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className={cancelled ? 'line-through text-slate-400' : ''}>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                <span className="tabular-nums">{item.quantity}×</span>{' '}
                                {item.productNameSnapshot}
                                {item.variantNameSnapshot
                                  ? ` (${item.variantNameSnapshot})`
                                  : ''}
                              </div>
                              {item.instructions ? (
                                <div className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                                  Note: {item.instructions}
                                </div>
                              ) : null}
                              {cancelled && item.cancellationReason ? (
                                <div className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400 no-underline">
                                  Cancelled: {item.cancellationReason}
                                </div>
                              ) : null}
                            </div>

                            {isEditable && !cancelled ? (
                              <button
                                type="button"
                                title={`Cancel ${item.productNameSnapshot}`}
                                onClick={() => {
                                  setCancelItemTarget({ ticket, item });
                                  setCancelItemReason('');
                                }}
                                className="shrink-0 rounded p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>

                    {ticket.notes ? (
                      <div className="rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-amber-200">
                        Order Note: {ticket.notes}
                      </div>
                    ) : null}

                    {ticket.cancellationReason ? (
                      <div className="rounded border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1.5 text-[11px] text-rose-800 dark:text-rose-300">
                        Cancelled: {ticket.cancellationReason}
                      </div>
                    ) : null}
                  </CardBody>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 px-5 py-3">
                  {transition ? (
                    <button
                      type="button"
                      onClick={() => void handleAdvanceStatus(ticket, transition.next)}
                      className="flex-1 rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                    >
                      {transition.label}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void handleReprint(ticket)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Reprint
                  </button>

                  {isEditable ? (
                    <button
                      type="button"
                      title="Cancel entire KOT"
                      onClick={() => {
                        setCancelTicketTarget(ticket);
                        setCancelTicketReason('');
                      }}
                      className="rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] p-2 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Cancel Ticket Modal */}
      {cancelTicketTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cancel Kitchen Ticket"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cancel {cancelTicketTarget.ticketNumber}
              </h3>
            </div>
            <form onSubmit={handleCancelTicketSubmit} className="space-y-4 p-5">
              <div>
                <label htmlFor="kot-cancel-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Cancellation Reason *
                </label>
                <input
                  id="kot-cancel-reason"
                  type="text"
                  required
                  value={cancelTicketReason}
                  onChange={(e) => setCancelTicketReason(e.target.value)}
                  placeholder="e.g. Duplicate or guest walked out"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTicketTarget(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Keep Ticket
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Confirm Ticket Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Cancel Item Modal */}
      {cancelItemTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cancel Kitchen Item"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cancel Item — {cancelItemTarget.item.quantity}×{' '}
                {cancelItemTarget.item.productNameSnapshot}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Updates {cancelItemTarget.ticket.ticketNumber} and recalculates open order totals.
              </p>
            </div>
            <form onSubmit={handleCancelItemSubmit} className="space-y-4 p-5">
              <div>
                <label htmlFor="kot-item-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason *
                </label>
                <input
                  id="kot-item-reason"
                  type="text"
                  required
                  value={cancelItemReason}
                  onChange={(e) => setCancelItemReason(e.target.value)}
                  placeholder="e.g. Ingredient out of stock"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelItemTarget(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Cancel Item
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Reprint KOT Slip Modal */}
      {printSlipTicket ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="KOT Reprint Slip"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Kitchen Ticket Slip
              </span>
              <StatusBadge tone="info">Reprint #{printSlipTicket.reprintCount}</StatusBadge>
            </div>
            <div className="p-5">
              <div className="menova-receipt-paper rounded-lg border border-slate-200 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-900">
                <div className="text-center">
                  <div className="text-xs font-bold uppercase">
                    {cafe?.name || 'MENOVA CAFÉ'} — KOT
                  </div>
                  <div className="font-bold">*** REPRINT #{printSlipTicket.reprintCount} ***</div>
                </div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between">
                  <span>KOT: {printSlipTicket.ticketNumber}</span>
                  <span>{printSlipTicket.orderType === 'dine_in' ? 'DINE-IN' : 'TAKEAWAY'}</span>
                </div>
                <div>Order: {printSlipTicket.orderNumberSnapshot}</div>
                {printSlipTicket.tableLabelSnapshot ? (
                  <div className="font-bold">Table: {printSlipTicket.tableLabelSnapshot}</div>
                ) : null}
                <div>Time: {formatIstTime(printSlipTicket.createdAt)}</div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                {printSlipTicket.items.map((item) => (
                  <div key={item.id} className={item.status === 'cancelled' ? 'line-through' : ''}>
                    <div className="font-bold">
                      {item.quantity}x {item.productNameSnapshot}
                      {item.variantNameSnapshot ? ` (${item.variantNameSnapshot})` : ''}
                    </div>
                    {item.instructions ? (
                      <div className="pl-3 text-[10px]">* {item.instructions}</div>
                    ) : null}
                  </div>
                ))}
                {printSlipTicket.notes ? (
                  <>
                    <div className="my-2 border-t border-dashed border-slate-400" />
                    <div>Note: {printSlipTicket.notes}</div>
                  </>
                ) : null}
              </div>
              {kotPrintStatus ? (
                <div
                  role="status"
                  className={`mt-3 rounded-lg border px-3 py-2 font-sans text-[11px] ${
                    kotPrintStatus.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200'
                  }`}
                >
                  {kotPrintStatus.text}
                </div>
              ) : (
                <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-sans text-[10px] text-slate-600 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-300">
                  KOT preview only — click Print KOT to send to your thermal/OS printer.
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                disabled={printingKot}
                onClick={() => void handlePhysicalKotPrint(printSlipTicket.id)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {printingKot ? 'Printing...' : 'Print KOT'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setKotPrintStatus(null);
                  setPrintSlipTicket(null);
                }}
                className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
