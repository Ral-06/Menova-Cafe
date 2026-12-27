import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  AppSetting,
  CafeProfile,
  Customer,
  DiningTable,
  DiscountType,
  MenuCategory,
  MenuProduct,
  Order,
  OrderType,
  PaymentMethod
} from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise, summarizeOrderPaymentMethod } from '@/utils/money';

interface CartLine {
  key: string;
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string;
  unitPricePaise: number;
  quantity: number;
  notes: string;
}

type CheckoutMode = 'cash' | 'upi' | 'split' | 'credit';

export function PosView({
  cafe,
  settings,
  initialTableId,
  initialOrderId,
  onOrderCompletedOrSaved,
  onClearPreselection
}: {
  cafe: CafeProfile | null;
  settings: AppSetting[];
  initialTableId: string | null;
  initialOrderId: string | null;
  onOrderCompletedOrSaved: () => void;
  onClearPreselection: () => void;
}) {
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<MenuProduct[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Active Cart / Order state
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingOrderNumber, setEditingOrderNumber] = useState<string | null>(null);
  const [alreadyPaidPaise, setAlreadyPaidPaise] = useState(0);
  const [orderType, setOrderType] = useState<OrderType>('takeaway');
  const [tableId, setTableId] = useState<string>('');
  const [customerId, setCustomerId] = useState<string>('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('none');
  const [discountInput, setDiscountInput] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Quick Add Customer
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');

  // Checkout Modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<CheckoutMode>('cash');
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [splitCashRupees, setSplitCashRupees] = useState('');
  const [splitUpiRupees, setSplitUpiRupees] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Completed Bill Receipt Modal
  const [completedBill, setCompletedBill] = useState<Order | null>(null);
  const [printingReceipt, setPrintingReceipt] = useState(false);
  const [printStatus, setPrintStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const handlePhysicalReceiptPrint = async (orderId: string) => {
    setPrintingReceipt(true);
    setPrintStatus(null);
    try {
      const res = await window.menova.printing.printOrderReceipt(orderId);
      if (!res.ok) {
        setPrintStatus({ type: 'error', text: res.error.message });
        return;
      }
      setPrintStatus({ type: 'success', text: res.data.message });
    } finally {
      setPrintingReceipt(false);
    }
  };

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, pRes, tRes, custRes] = await Promise.all([
        window.menova.menu.listCategories(false),
        window.menova.menu.listProducts(false),
        window.menova.tables.listTables(false),
        window.menova.customers.list('', false)
      ]);
      if (cRes.ok) setCategories(cRes.data.filter((c) => c.isActive));
      if (pRes.ok) setProducts(pRes.data.filter((p) => p.isActive));
      if (tRes.ok) setTables(tRes.data);
      if (custRes.ok) setCustomers(custRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  // Apply preselected table or existing order when coming from Tables / Orders
  useEffect(() => {
    if (initialOrderId) {
      void (async () => {
        const res = await window.menova.orders.getById(initialOrderId);
        if (res.ok) {
          const ord = res.data;
          setEditingOrderId(ord.id);
          setEditingOrderNumber(ord.orderNumber);
          setAlreadyPaidPaise(ord.paidPaise);
          setOrderType(ord.orderType);
          setTableId(ord.tableId ?? '');
          setCustomerId(ord.customerId ?? '');
          setDiscountType(ord.discountType);
          setDiscountInput(
            ord.discountType === 'flat'
              ? (ord.discountValue / 100).toFixed(2)
              : ord.discountType === 'percent'
                ? (ord.discountValue / 100).toString()
                : ''
          );
          setOrderNotes(ord.notes);
          setCart(
            ord.items.map((item) => ({
              key: `${item.productId}::${item.variantId ?? 'base'}`,
              productId: item.productId,
              variantId: item.variantId,
              productName: item.productNameSnapshot,
              variantName: item.variantNameSnapshot,
              unitPricePaise: item.unitPricePaise,
              quantity: item.quantity,
              notes: item.notes
            }))
          );
        }
        onClearPreselection();
      })();
    } else if (initialTableId) {
      setOrderType('dine_in');
      setTableId(initialTableId);
      onClearPreselection();
    }
  }, [initialOrderId, initialTableId, onClearPreselection]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.categoryName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, selectedCategoryId, search]);

  const taxConfig = useMemo(() => {
    const enabled = settings.find((s) => s.key === 'tax.enabled')?.value === 'true';
    const label = settings.find((s) => s.key === 'tax.label')?.value ?? 'GST';
    const bps = Number.parseInt(
      settings.find((s) => s.key === 'tax.default_rate_bps')?.value ?? '0',
      10
    );
    return {
      enabled: enabled && Number.isInteger(bps) && bps > 0,
      label,
      bps: enabled && Number.isInteger(bps) && bps > 0 ? bps : 0
    };
  }, [settings]);

  const totals = useMemo(() => {
    const subtotalPaise = cart.reduce((sum, l) => sum + l.unitPricePaise * l.quantity, 0);
    let discountValue = 0;
    let discountPaise = 0;

    if (discountType === 'flat' && discountInput.trim()) {
      try {
        discountValue = Math.max(0, parseRupeesToPaise(discountInput));
        discountPaise = Math.min(discountValue, subtotalPaise);
      } catch {
        discountPaise = 0;
      }
    } else if (discountType === 'percent' && discountInput.trim()) {
      const pct = Number(discountInput);
      if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        discountValue = Math.round(pct * 100);
        discountPaise = Math.round((subtotalPaise * discountValue) / 10000);
      }
    }

    const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
    const taxPaise = taxConfig.enabled
      ? Math.round((taxablePaise * taxConfig.bps) / 10000)
      : 0;
    const totalPaise = taxablePaise + taxPaise;
    const duePaise = Math.max(0, totalPaise - alreadyPaidPaise);

    return { subtotalPaise, discountValue, discountPaise, taxPaise, totalPaise, duePaise };
  }, [cart, discountType, discountInput, taxConfig, alreadyPaidPaise]);

  const addToCart = (product: MenuProduct, variantId: string | null = null) => {
    if (!product.isAvailable) return;
    const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
    const unitPricePaise = variant ? variant.pricePaise : product.pricePaise;
    const key = `${product.id}::${variant?.id ?? 'base'}`;

    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          variantId: variant?.id ?? null,
          productName: product.name,
          variantName: variant?.name ?? '',
          unitPricePaise,
          quantity: 1,
          notes: ''
        }
      ];
    });
    setFeedback(null);
  };

  const resetCart = () => {
    setEditingOrderId(null);
    setEditingOrderNumber(null);
    setAlreadyPaidPaise(0);
    setOrderType('takeaway');
    setTableId('');
    setCustomerId('');
    setCart([]);
    setDiscountType('none');
    setDiscountInput('');
    setOrderNotes('');
  };

  const persistOrder = async (confirmOrder: boolean): Promise<Order | null> => {
    if (cart.length === 0) {
      setFeedback({ type: 'error', text: 'Add at least one item to the cart.' });
      return null;
    }
    if (orderType === 'dine_in' && !tableId) {
      setFeedback({ type: 'error', text: 'Please select a dining table for Dine-In order.' });
      return null;
    }

    const res = await window.menova.orders.save({
      orderId: editingOrderId ?? undefined,
      orderType,
      tableId: orderType === 'dine_in' ? tableId : null,
      customerId: customerId || null,
      discountType,
      discountValue: totals.discountValue,
      notes: orderNotes,
      confirmOrder,
      items: cart.map((l) => ({
        productId: l.productId,
        variantId: l.variantId,
        quantity: l.quantity,
        notes: l.notes
      }))
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return null;
    }

    setEditingOrderId(res.data.id);
    setEditingOrderNumber(res.data.orderNumber);
    setAlreadyPaidPaise(res.data.paidPaise);
    onOrderCompletedOrSaved();
    void loadPosData();
    return res.data;
  };

  const handleSaveOpenOrder = async () => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const saved = await persistOrder(true);
      if (saved) {
        setFeedback({
          type: 'success',
          text: `Saved open order ${saved.orderNumber} (${formatPaiseAsInr(
            saved.totalPaise
          )}) & synced Kitchen Ticket.`
        });
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleOpenCheckout = async () => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const saved = await persistOrder(true);
      if (!saved) return;

      const dueRupees = (saved.duePaise / 100).toFixed(2);
      setPendingOrder(saved);
      setCheckoutMode('cash');
      setPayAmountRupees(dueRupees);
      setSplitCashRupees(dueRupees);
      setSplitUpiRupees('0.00');
      setUpiRef('');
      setPaymentNotes('');
      setCheckoutError(null);
      setIdempotencyKey(crypto.randomUUID());
      setCheckoutOpen(true);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleCompletePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingOrder || submitLockRef.current) return;
    setCheckoutError(null);

    const isCreditMode = checkoutMode === 'credit';
    let amountPaise = 0;

    if (!isCreditMode) {
      try {
        amountPaise = parseRupeesToPaise(payAmountRupees);
      } catch {
        setCheckoutError('Enter a valid payment amount.');
        return;
      }
    }

    const method: PaymentMethod =
      checkoutMode === 'credit' ? 'cash' : (checkoutMode as PaymentMethod);

    let splitLegs: Array<{ tenderMethod: 'cash' | 'upi'; amountPaise: number; referenceNumber?: string }> | undefined;
    if (checkoutMode === 'split') {
      try {
        const cash = parseRupeesToPaise(splitCashRupees || '0');
        const upi = parseRupeesToPaise(splitUpiRupees || '0');
        splitLegs = [
          ...(cash > 0 ? [{ tenderMethod: 'cash' as const, amountPaise: cash }] : []),
          ...(upi > 0
            ? [{ tenderMethod: 'upi' as const, amountPaise: upi, referenceNumber: upiRef }]
            : [])
        ];
      } catch {
        setCheckoutError('Enter valid split Cash and UPI rupee amounts.');
        return;
      }
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await window.menova.orders.recordPayment({
        orderId: pendingOrder.id,
        idempotencyKey,
        method,
        amountPaise,
        referenceNumber: upiRef,
        notes: paymentNotes,
        splitLegs,
        markCompletedIfPaid: true,
        allowCreditDue: isCreditMode || amountPaise < pendingOrder.duePaise
      });

      if (!res.ok) {
        setCheckoutError(res.error.message);
        return;
      }

      setCheckoutOpen(false);
      setCompletedBill(res.data.order);
      resetCart();
      onOrderCompletedOrSaved();
      void loadPosData();
      setFeedback({
        type: 'success',
        text: `Bill ${res.data.order.billNumber ?? res.data.order.orderNumber} finalized (${
          res.data.order.paymentStatus
        }).`
      });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleQuickCreateCustomer = async (e: FormEvent) => {
    e.preventDefault();
    const res = await window.menova.customers.save({
      name: quickCustName,
      phone: quickCustPhone
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCustomers((prev) => [...prev, res.data]);
    setCustomerId(res.data.id);
    setQuickCustName('');
    setQuickCustPhone('');
    setQuickCustOpen(false);
  };

  const selectableTables = tables.filter(
    (t) => t.status !== 'occupied' || t.activeOrderId === editingOrderId
  );

  return (
    <div className="mx-auto max-w-7xl space-y-4">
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT: Menu Catalog */}
        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardBody className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search menu item by name or SKU..."
                  aria-label="Search POS menu"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    selectedCategoryId === 'all'
                      ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-[#202e47] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      selectedCategoryId === cat.id
                        ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                        : 'bg-slate-100 dark:bg-[#202e47] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </CardBody>
          </Card>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading menu items...</div>
          ) : filteredProducts.length === 0 ? (
            <Card>
              <CardBody className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No active menu items match. Add categories & products in the Menu module.
              </CardBody>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((prod) => (
                <div
                  key={prod.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white dark:bg-[#162032] p-3.5 shadow-xs ${
                    prod.isAvailable ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200 dark:border-slate-800 opacity-60'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        {prod.imageDataUrl ? (
                          <img
                            src={prod.imageDataUrl}
                            alt={prod.name}
                            className="h-9 w-9 shrink-0 rounded-md border border-slate-200 dark:border-slate-800 object-cover"
                          />
                        ) : null}
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{prod.name}</h3>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatPaiseAsInr(prod.pricePaise)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{prod.categoryName}</p>
                  </div>

                  <div className="mt-3">
                    {!prod.isAvailable ? (
                      <span className="inline-block rounded bg-amber-50 dark:bg-amber-950/40 px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        Out of stock
                      </span>
                    ) : prod.variants.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {prod.variants.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => addToCart(prod, v.id)}
                            className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1b263b] px-2 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-900 hover:text-white dark:hover:bg-amber-500 dark:hover:text-slate-950 cursor-pointer"
                          >
                            {v.name} · {formatPaiseAsInr(v.pricePaise)}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(prod, null)}
                        className="w-full rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                      >
                        + Add to Cart
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Order Cart & Billing */}
        <div className="lg:col-span-5">
          <Card className="sticky top-0">
            <CardHeader
              title={editingOrderNumber ? `Order ${editingOrderNumber}` : 'Current Order Cart'}
              description={
                editingOrderId ? 'Editing active open order' : 'Select items to start billing'
              }
              action={
                cart.length > 0 || editingOrderId ? (
                  <button
                    type="button"
                    onClick={resetCart}
                    className="rounded border border-slate-200 dark:border-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                  >
                    Clear / New
                  </button>
                ) : null
              }
            />
            <CardBody className="space-y-4">
              {/* Order Type & Table */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOrderType('takeaway');
                    setTableId('');
                  }}
                  className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                    orderType === 'takeaway'
                      ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Takeaway
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType('dine_in')}
                  className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                    orderType === 'dine_in'
                      ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Dine-In
                </button>
              </div>

              {orderType === 'dine_in' ? (
                <div>
                  <label htmlFor="pos-table" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Dining Table *
                  </label>
                  <select
                    id="pos-table"
                    value={tableId}
                    onChange={(e) => setTableId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs"
                  >
                    <option value="">-- Select Table --</option>
                    {selectableTables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.hallName} · Table {t.tableNumber}
                        {t.name ? ` (${t.name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {/* Customer Picker */}
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="pos-customer" className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Customer (Required for Partial / Credit Due)
                  </label>
                  <button
                    type="button"
                    onClick={() => setQuickCustOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    <UserPlus className="h-3 w-3" />
                    Quick Add
                  </button>
                </div>
                <select
                  id="pos-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  disabled={alreadyPaidPaise > 0}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs disabled:bg-slate-100 dark:disabled:bg-slate-800/70"
                >
                  <option value="">Walk-In Guest</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone})
                      {c.outstandingBalancePaise > 0
                        ? ` · Due: ${formatPaiseAsInr(c.outstandingBalancePaise)}`
                        : ''}
                    </option>
                  ))}
                </select>

                {quickCustOpen ? (
                  <form
                    onSubmit={handleQuickCreateCustomer}
                    className="mt-2 flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-2"
                  >
                    <input
                      type="text"
                      required
                      placeholder="Name"
                      value={quickCustName}
                      onChange={(e) => setQuickCustName(e.target.value)}
                      className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-xs"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Phone"
                      value={quickCustPhone}
                      onChange={(e) => setQuickCustPhone(e.target.value)}
                      className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded bg-slate-900 dark:bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                    >
                      Add
                    </button>
                  </form>
                ) : null}
              </div>

              {/* Cart Items */}
              <div className="max-h-64 space-y-2 overflow-y-auto border-y border-slate-100 dark:border-slate-800 py-2">
                {cart.length === 0 ? (
                  <div className="flex flex-col items-center py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                    <ShoppingBag className="h-6 w-6 mb-1" />
                    Cart is empty. Click a menu item to add.
                  </div>
                ) : (
                  cart.map((line) => (
                    <div
                      key={line.key}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#1b263b]/90 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {line.productName}
                            {line.variantName ? ` (${line.variantName})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatPaiseAsInr(line.unitPricePaise)} each
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Decrease ${line.productName}`}
                            onClick={() =>
                              setCart((prev) =>
                                prev
                                  .map((l) =>
                                    l.key === line.key ? { ...l, quantity: l.quantity - 1 } : l
                                  )
                                  .filter((l) => l.quantity > 0)
                              )
                            }
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] p-1 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-6 text-center text-xs font-bold tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase ${line.productName}`}
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, quantity: l.quantity + 1 } : l
                                )
                              )
                            }
                            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] p-1 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${line.productName}`}
                            onClick={() =>
                              setCart((prev) => prev.filter((l) => l.key !== line.key))
                            }
                            className="rounded p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={line.notes}
                          onChange={(e) =>
                            setCart((prev) =>
                              prev.map((l) =>
                                l.key === line.key ? { ...l, notes: e.target.value } : l
                              )
                            )
                          }
                          placeholder="Item note (e.g. less sugar)"
                          className="flex-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] px-2 py-1 text-[11px]"
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatPaiseAsInr(line.unitPricePaise * line.quantity)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Discount & Notes (both remain accessible when applying a discount) */}
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <select
                    aria-label="Discount type"
                    value={discountType}
                    onChange={(e) => {
                      setDiscountType(e.target.value as DiscountType);
                      setDiscountInput('');
                    }}
                    className={`${
                      discountType !== 'none' ? 'col-span-1' : 'col-span-3'
                    }rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1.5 text-xs`}
                  >
                    <option value="none">No Discount</option>
                    <option value="flat">Flat (₹)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                  {discountType !== 'none' ? (
                    <input
                      type="text"
                      aria-label="Discount amount"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      placeholder={discountType === 'flat' ? 'Amount ₹' : 'Percent %'}
                      className="col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  ) : null}
                </div>
                <input
                  type="text"
                  aria-label="Order note"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Order note / special instructions (optional)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs"
                />
              </div>

              {/* Totals Summary */}
              <dl className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums">{formatPaiseAsInr(totals.subtotalPaise)}</dd>
                </div>
                {totals.discountPaise > 0 ? (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <dt>Discount</dt>
                    <dd className="tabular-nums">-{formatPaiseAsInr(totals.discountPaise)}</dd>
                  </div>
                ) : null}
                {taxConfig.enabled ? (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <dt>
                      {taxConfig.label} ({(taxConfig.bps / 100).toFixed(2)}%)
                    </dt>
                    <dd className="tabular-nums">{formatPaiseAsInr(totals.taxPaise)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <dt>Grand Total</dt>
                  <dd className="tabular-nums">{formatPaiseAsInr(totals.totalPaise)}</dd>
                </div>
                {alreadyPaidPaise > 0 ? (
                  <div className="flex justify-between text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <dt>Balance Due (Paid {formatPaiseAsInr(alreadyPaidPaise)})</dt>
                    <dd className="tabular-nums">{formatPaiseAsInr(totals.duePaise)}</dd>
                  </div>
                ) : null}
              </dl>

              {/* Actions */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => void handleSaveOpenOrder()}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1f2b42] disabled:opacity-50 cursor-pointer"
                >
                  Save Open Order
                </button>
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => void handleOpenCheckout()}
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-2.5 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  Checkout & Pay
                </button>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Checkout / Payment Modal */}
      {checkoutOpen && pendingOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Checkout and Payment"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Bill Checkout — {pendingOrder.billNumber ?? pendingOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Remaining Due: <strong>{formatPaiseAsInr(pendingOrder.duePaise)}</strong>
                  {pendingOrder.customerName ? ` · ${pendingOrder.customerName}` : ' · Walk-In Guest'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCompletePayment} className="space-y-4 p-5">
              {checkoutError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-800 dark:text-rose-300"
                >
                  {checkoutError}
                </div>
              ) : null}
              <div className="grid grid-cols-4 gap-2">
                {(['cash', 'upi', 'split', 'credit'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={mode === 'credit' && !pendingOrder.customerId}
                    onClick={() => setCheckoutMode(mode)}
                    className={`rounded-lg border py-2 text-xs font-semibold uppercase disabled:opacity-40 cursor-pointer ${
                      checkoutMode === mode
                        ? 'border-slate-900 dark:border-amber-500 bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {mode === 'credit' ? 'Due' : mode}
                  </button>
                ))}
              </div>

              {checkoutMode === 'credit' ? (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
                  Full balance of <strong>{formatPaiseAsInr(pendingOrder.duePaise)}</strong> will be
                  recorded on <strong>{pendingOrder.customerName}</strong>’s due ledger.
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="pay-amt" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Amount Paying Now (₹ INR) — enter less for Partial Payment
                    </label>
                    <input
                      id="pay-amt"
                      type="text"
                      required
                      value={payAmountRupees}
                      onChange={(e) => setPayAmountRupees(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>

                  {checkoutMode === 'split' ? (
                    <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3">
                      <div>
                        <label htmlFor="split-cash" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          Cash Amount (₹)
                        </label>
                        <input
                          id="split-cash"
                          type="text"
                          value={splitCashRupees}
                          onChange={(e) => setSplitCashRupees(e.target.value)}
                          className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label htmlFor="split-upi" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          UPI Amount (₹)
                        </label>
                        <input
                          id="split-upi"
                          type="text"
                          value={splitUpiRupees}
                          onChange={(e) => setSplitUpiRupees(e.target.value)}
                          className="mt-1 w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  ) : null}

                  {checkoutMode === 'upi' || checkoutMode === 'split' ? (
                    <div>
                      <label htmlFor="upi-ref" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        UPI Reference / UTR (Optional)
                      </label>
                      <input
                        id="upi-ref"
                        type="text"
                        value={upiRef}
                        onChange={(e) => setUpiRef(e.target.value)}
                        placeholder="e.g. UTR123456789"
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                      />
                    </div>
                  ) : null}
                </>
              )}

              <div>
                <label htmlFor="pay-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Payment Note (Optional)
                </label>
                <input
                  id="pay-notes"
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {submitting
                    ? 'Processing...'
                    : checkoutMode === 'credit'
                      ? 'Confirm Credit Bill'
                      : 'Confirm Payment & Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Completed Bill Modal */}
      {completedBill ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bill Receipt"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 dark:bg-slate-950/80 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Bill Generated
              </div>
              <StatusBadge
                tone={
                  completedBill.paymentStatus === 'paid'
                    ? 'success'
                    : completedBill.paymentStatus === 'partial'
                      ? 'warning'
                      : 'danger'
                }
              >
                {completedBill.paymentStatus}
              </StatusBadge>
            </div>
            <div className="p-5">
              <div className="menova-receipt-paper rounded-lg border border-slate-200 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-800">
                <div className="text-center">
                  <div className="text-xs font-bold uppercase">
                    {cafe?.name || 'Menova Café'}
                  </div>
                  {cafe?.address ? <div className="text-[10px] text-slate-500">{cafe.address}</div> : null}
                  {cafe?.phone ? <div className="text-[10px] text-slate-500">Tel: {cafe.phone}</div> : null}
                </div>
                <div className="my-2 border-t border-dashed border-slate-300" />
                <div className="flex justify-between">
                  <span>Bill: {completedBill.billNumber}</span>
                  <span>{completedBill.orderType === 'dine_in' ? 'Dine-In' : 'Takeaway'}</span>
                </div>
                <div className="text-[10px] text-slate-600">
                  Date:{' '}
                  {new Date(completedBill.billedAt ?? completedBill.createdAt).toLocaleString(
                    'en-IN',
                    { timeZone: 'Asia/Kolkata' }
                  )}
                </div>
                <div className="text-[10px] text-slate-600">
                  Method: {summarizeOrderPaymentMethod(completedBill)}
                </div>
                {completedBill.customerName ? (
                  <div>Customer: {completedBill.customerName}</div>
                ) : null}
                <div className="my-2 border-t border-dashed border-slate-300" />
                {completedBill.items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>
                      {item.quantity}x {item.productNameSnapshot}
                      {item.variantNameSnapshot ? ` (${item.variantNameSnapshot})` : ''}
                    </span>
                    <span>{formatPaiseAsInr(item.lineTotalPaise)}</span>
                  </div>
                ))}
                <div className="my-2 border-t border-dashed border-slate-300" />
                <div className="flex justify-between font-bold">
                  <span>TOTAL</span>
                  <span>{formatPaiseAsInr(completedBill.totalPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span>PAID</span>
                  <span>{formatPaiseAsInr(completedBill.paidPaise)}</span>
                </div>
                {completedBill.duePaise > 0 ? (
                  <div className="flex justify-between font-bold text-rose-700">
                    <span>DUE BALANCE</span>
                    <span>{formatPaiseAsInr(completedBill.duePaise)}</span>
                  </div>
                ) : null}
                <div className="mt-3 text-center text-[10px] text-slate-500">
                  {cafe?.receiptFooter || 'Thank you for visiting!'}
                </div>
              </div>
              {printStatus ? (
                <div
                  role="status"
                  className={`mt-3 rounded-lg border px-3 py-2 font-sans text-[11px] ${
                    printStatus.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200'
                  }`}
                >
                  {printStatus.text}
                </div>
              ) : (
                <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-sans text-[10px] text-slate-600 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-300">
                  On-screen preview only — click Print Receipt to send to your thermal/OS printer.
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                disabled={printingReceipt}
                onClick={() => void handlePhysicalReceiptPrint(completedBill.id)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1b263b] dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {printingReceipt ? 'Printing...' : 'Print Receipt'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrintStatus(null);
                  setCompletedBill(null);
                }}
                className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
