import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Archive,
  Armchair,
  ArrowRightLeft,
  CheckCircle2,
  Edit2,
  GitMerge,
  Plus,
  ShoppingBag
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { DiningTable, Hall, Order } from '@/types/models';
import { formatPaiseAsInr } from '@/utils/money';

export function TablesView({
  onStartOrderForTable,
  onOpenExistingOrder
}: {
  onStartOrderForTable: (tableId: string) => void;
  onOpenExistingOrder: (orderId: string) => void;
}) {
  const [halls, setHalls] = useState<Hall[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [openOrders, setOpenOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Hall Modal
  const [hallModalOpen, setHallModalOpen] = useState(false);
  const [editingHall, setEditingHall] = useState<Hall | null>(null);
  const [hallName, setHallName] = useState('');
  const [hallDesc, setHallDesc] = useState('');

  // Table Modal
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<DiningTable | null>(null);
  const [tableHallId, setTableHallId] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [tableName, setTableName] = useState('');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [tableReservedAllowed, setTableReservedAllowed] = useState(true);

  // Transfer / Merge Modal
  const [transferSourceOrder, setTransferSourceOrder] = useState<Order | null>(null);
  const [transferTargetTableId, setTransferTargetTableId] = useState('');
  const [mergeSourceOrder, setMergeSourceOrder] = useState<Order | null>(null);
  const [mergeTargetOrderId, setMergeTargetOrderId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, tRes, oRes] = await Promise.all([
        window.menova.tables.listHalls(false),
        window.menova.tables.listTables(false),
        window.menova.orders.list({ status: 'all', limit: 100 })
      ]);
      if (hRes.ok) setHalls(hRes.data);
      if (tRes.ok) setTables(tRes.data);
      if (oRes.ok) {
        setOpenOrders(oRes.data.filter((o) => !['completed', 'cancelled'].includes(o.status)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const orderById = new Map(openOrders.map((o) => [o.id, o]));

  const openHallForm = (hall?: Hall) => {
    setFeedback(null);
    if (hall) {
      setEditingHall(hall);
      setHallName(hall.name);
      setHallDesc(hall.description);
    } else {
      setEditingHall(null);
      setHallName('');
      setHallDesc('');
    }
    setHallModalOpen(true);
  };

  const handleSaveHall = async (e: FormEvent) => {
    e.preventDefault();
    const res = await window.menova.tables.saveHall({
      id: editingHall?.id,
      name: hallName,
      description: hallDesc,
      sortOrder: editingHall?.sortOrder ?? halls.length
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setHallModalOpen(false);
    setFeedback({ type: 'success', text: `Hall "${res.data.name}" saved.` });
    await loadData();
  };

  const handleArchiveHall = async (hall: Hall) => {
    const res = await window.menova.tables.archiveHall(hall.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({ type: 'success', text: `Archived hall "${hall.name}".` });
    await loadData();
  };

  const openTableForm = (hallId?: string, tbl?: DiningTable) => {
    setFeedback(null);
    if (tbl) {
      setEditingTable(tbl);
      setTableHallId(tbl.hallId);
      setTableNumber(tbl.tableNumber);
      setTableName(tbl.name);
      setTableCapacity(String(tbl.capacity));
      setTableReservedAllowed(tbl.reservedAllowed);
    } else {
      setEditingTable(null);
      setTableHallId(hallId ?? halls[0]?.id ?? '');
      setTableNumber('');
      setTableName('');
      setTableCapacity('4');
      setTableReservedAllowed(true);
    }
    setTableModalOpen(true);
  };

  const handleSaveTable = async (e: FormEvent) => {
    e.preventDefault();
    const res = await window.menova.tables.saveTable({
      id: editingTable?.id,
      hallId: tableHallId,
      tableNumber,
      name: tableName,
      capacity: Number.parseInt(tableCapacity, 10) || 4,
      reservedAllowed: tableReservedAllowed
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setTableModalOpen(false);
    setFeedback({ type: 'success', text: `Table ${res.data.tableNumber} saved.` });
    await loadData();
  };

  const handleToggleReserve = async (tbl: DiningTable) => {
    const next = tbl.status === 'reserved' ? 'available' : 'reserved';
    const res = await window.menova.tables.setStatus(tbl.id, next);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    await loadData();
  };

  const handleCloseTable = async (tbl: DiningTable) => {
    const res = await window.menova.tables.closeTable(tbl.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({ type: 'success', text: `Table ${tbl.tableNumber} marked available.` });
    await loadData();
  };

  const handleArchiveTable = async (tbl: DiningTable) => {
    const res = await window.menova.tables.archiveTable(tbl.id);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({
      type: 'success',
      text: `Archived Table ${tbl.tableNumber} (historical orders preserved).`
    });
    await loadData();
  };

  const handleTransferSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!transferSourceOrder || !transferTargetTableId) return;
    const res = await window.menova.orders.transferTable(
      transferSourceOrder.id,
      transferTargetTableId
    );
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setTransferSourceOrder(null);
    setFeedback({ type: 'success', text: `Order ${res.data.orderNumber} transferred.` });
    await loadData();
  };

  const handleMergeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!mergeSourceOrder || !mergeTargetOrderId) return;
    const res = await window.menova.orders.mergeTables(mergeSourceOrder.id, mergeTargetOrderId);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setMergeSourceOrder(null);
    setFeedback({ type: 'success', text: `Merged items into ${res.data.orderNumber}.` });
    await loadData();
  };

  const freeTables = tables.filter((t) => t.status !== 'occupied' && t.activeOrderId === null);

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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
          <StatusBadge tone="success">
            Available: {tables.filter((t) => t.status === 'available').length}
          </StatusBadge>
          <StatusBadge tone="warning">
            Occupied: {tables.filter((t) => t.status === 'occupied').length}
          </StatusBadge>
          <StatusBadge tone="info">
            Reserved: {tables.filter((t) => t.status === 'reserved').length}
          </StatusBadge>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openHallForm()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Hall
          </button>
          <button
            type="button"
            disabled={halls.length === 0}
            onClick={() => openTableForm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Table
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading halls & tables...</div>
      ) : halls.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center justify-center py-12 text-center">
            <Armchair className="h-9 w-9 text-slate-300" />
            <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">No dining halls created yet</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create your first hall (e.g. Main Floor, Garden Patio) to add dining tables.
            </p>
            <button
              type="button"
              onClick={() => openHallForm()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Create First Hall
            </button>
          </CardBody>
        </Card>
      ) : (
        halls.map((hall) => {
          const hallTables = tables.filter((t) => t.hallId === hall.id);
          return (
            <Card key={hall.id}>
              <CardHeader
                title={hall.name}
                description={hall.description || `${hallTables.length} tables`}
                action={
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openTableForm(hall.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Add Table
                    </button>
                    <button
                      type="button"
                      onClick={() => openHallForm(hall)}
                      className="rounded border border-slate-200 dark:border-slate-800 p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                      title="Edit hall"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleArchiveHall(hall)}
                      className="rounded border border-rose-200 dark:border-rose-800/70 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                      title="Archive hall"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                  </div>
                }
              />
              <CardBody>
                {hallTables.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No tables in this hall yet.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {hallTables.map((tbl) => {
                      const activeOrder = tbl.activeOrderId
                        ? orderById.get(tbl.activeOrderId)
                        : undefined;
                      const isOccupied = tbl.status === 'occupied';
                      const otherActiveOrders = openOrders.filter(
                        (o) => o.id !== activeOrder?.id && o.paidPaise === 0
                      );

                      return (
                        <div
                          key={tbl.id}
                          className={`flex flex-col justify-between rounded-xl border p-4 ${
                            isOccupied
                              ? 'border-amber-300 dark:border-amber-700/70 bg-amber-50/40 dark:bg-amber-950/30'
                              : tbl.status === 'reserved'
                                ? 'border-sky-300 dark:border-sky-700/70 bg-sky-50/40 dark:bg-sky-950/30'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                  Table {tbl.tableNumber}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  {tbl.name || `${tbl.capacity} Seats`}
                                </div>
                              </div>
                              <StatusBadge
                                tone={
                                  isOccupied
                                    ? 'warning'
                                    : tbl.status === 'reserved'
                                      ? 'info'
                                      : 'success'
                                }
                              >
                                {tbl.status}
                              </StatusBadge>
                            </div>

                            {activeOrder ? (
                              <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-[#162032] p-2.5 text-xs">
                                <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100">
                                  <span>{activeOrder.orderNumber}</span>
                                  <span className="tabular-nums">
                                    {formatPaiseAsInr(activeOrder.totalPaise)}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {activeOrder.items.length} items · {activeOrder.status}
                                </div>
                              </div>
                            ) : (
                              <div className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">
                                Capacity: {tbl.capacity} guests
                              </div>
                            )}
                          </div>

                          <div className="mt-4 flex flex-wrap gap-1.5">
                            {activeOrder ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onOpenExistingOrder(activeOrder.id)}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                                >
                                  <ShoppingBag className="h-3 w-3" />
                                  Open / Bill
                                </button>
                                <button
                                  type="button"
                                  disabled={freeTables.length === 0}
                                  onClick={() => {
                                    setTransferSourceOrder(activeOrder);
                                    setTransferTargetTableId(freeTables[0]?.id ?? '');
                                  }}
                                  title="Transfer to another table"
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] disabled:opacity-40 cursor-pointer"
                                >
                                  <ArrowRightLeft className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    otherActiveOrders.length === 0 || activeOrder.paidPaise > 0
                                  }
                                  onClick={() => {
                                    setMergeSourceOrder(activeOrder);
                                    setMergeTargetOrderId(otherActiveOrders[0]?.id ?? '');
                                  }}
                                  title="Merge into another open table order"
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] disabled:opacity-40 cursor-pointer"
                                >
                                  <GitMerge className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : isOccupied ? (
                              <button
                                type="button"
                                onClick={() => void handleCloseTable(tbl)}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-700/70 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Close Table
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onStartOrderForTable(tbl.id)}
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                                >
                                  Start Order
                                </button>
                                {tbl.reservedAllowed ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleReserve(tbl)}
                                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                                  >
                                    {tbl.status === 'reserved' ? 'Unreserve' : 'Reserve'}
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => openTableForm(hall.id, tbl)}
                                  title="Edit table"
                                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleArchiveTable(tbl)}
                                  title="Archive table"
                                  className="rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#162032] p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                                >
                                  <Archive className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardBody>
            </Card>
          );
        })
      )}

      {/* Hall Modal */}
      {hallModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingHall ? 'Edit Hall' : 'New Dining Hall'}
              </h3>
            </div>
            <form onSubmit={handleSaveHall} className="space-y-4 p-5">
              <div>
                <label htmlFor="hall-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hall Name *
                </label>
                <input
                  id="hall-name"
                  type="text"
                  required
                  value={hallName}
                  onChange={(e) => setHallName(e.target.value)}
                  placeholder="e.g. Main Floor"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="hall-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  id="hall-desc"
                  type="text"
                  value={hallDesc}
                  onChange={(e) => setHallDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHallModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Save Hall
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Table Modal */}
      {tableModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingTable ? 'Edit Table' : 'New Dining Table'}
              </h3>
            </div>
            <form onSubmit={handleSaveTable} className="space-y-4 p-5">
              <div>
                <label htmlFor="tbl-hall" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hall *
                </label>
                <select
                  id="tbl-hall"
                  required
                  value={tableHallId}
                  onChange={(e) => setTableHallId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                >
                  {halls.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tbl-num" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Table Number *
                  </label>
                  <input
                    id="tbl-num"
                    type="text"
                    required
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="1"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="tbl-cap" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Capacity *
                  </label>
                  <input
                    id="tbl-cap"
                    type="number"
                    min="1"
                    max="99"
                    required
                    value={tableCapacity}
                    onChange={(e) => setTableCapacity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="tbl-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Table Name (Optional)
                </label>
                <input
                  id="tbl-name"
                  type="text"
                  value={tableName}
                  onChange={(e) => setTableName(e.target.value)}
                  placeholder="e.g. Window Booth"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tableReservedAllowed}
                  onChange={(e) => setTableReservedAllowed(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                />
                Allow reservation status on this table
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTableModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Save Table
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Transfer Modal */}
      {transferSourceOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Transfer {transferSourceOrder.orderNumber}
              </h3>
            </div>
            <form onSubmit={handleTransferSubmit} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Select Available Destination Table
                </label>
                <select
                  value={transferTargetTableId}
                  onChange={(e) => setTransferTargetTableId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                >
                  {freeTables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.hallName} · Table {t.tableNumber}
                      {t.name ? ` (${t.name})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferSourceOrder(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Merge Modal */}
      {mergeSourceOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Merge {mergeSourceOrder.orderNumber} Into Open Order
              </h3>
            </div>
            <form onSubmit={handleMergeSubmit} className="space-y-4 p-5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Open Order
                </label>
                <select
                  value={mergeTargetOrderId}
                  onChange={(e) => setMergeTargetOrderId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                >
                  {openOrders
                    .filter((o) => o.id !== mergeSourceOrder.id && o.paidPaise === 0)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} ({o.tableLabel || 'Takeaway'}) —{' '}
                        {formatPaiseAsInr(o.totalPaise)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMergeSourceOrder(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Merge Orders
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
