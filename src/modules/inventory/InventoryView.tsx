import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Boxes,
  Edit2,
  History,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2
} from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { Ingredient, MenuProduct, Recipe, StockMovement } from '@/types/models';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';
import { formatMilliQuantity, parseQuantityToMilli } from '@/utils/quantity';

type InventoryTab = 'ingredients' | 'recipes' | 'movements';

interface RecipeRowDraft {
  ingredientId: string;
  quantityText: string;
}

const COMMON_UNITS = ['g', 'kg', 'ml', 'L', 'pcs', 'pack'] as const;

export function InventoryView() {
  const [tab, setTab] = useState<InventoryTab>('ingredients');
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [products, setProducts] = useState<MenuProduct[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [showPastRecipes, setShowPastRecipes] = useState(false);
  const [movementIngredientFilter, setMovementIngredientFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Ingredient modal
  const [ingModalOpen, setIngModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [ingName, setIngName] = useState('');
  const [ingSku, setIngSku] = useState('');
  const [ingUnit, setIngUnit] = useState('g');
  const [ingOpeningQty, setIngOpeningQty] = useState('0');
  const [ingMinQty, setIngMinQty] = useState('0');
  const [ingCostRupees, setIngCostRupees] = useState('0.00');

  // Stock adjustment / wastage modal
  const [adjModalIng, setAdjModalIng] = useState<Ingredient | null>(null);
  const [adjType, setAdjType] = useState<'adjustment_in' | 'adjustment_out' | 'wastage' | 'damaged'>(
    'wastage'
  );
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjKey, setAdjKey] = useState('');

  // Recipe modal
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recProductId, setRecProductId] = useState('');
  const [recVariantId, setRecVariantId] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [recRows, setRecRows] = useState<RecipeRowDraft[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ingRes, prodRes, recRes, movRes] = await Promise.all([
        window.menova.inventory.listIngredients(showArchived),
        window.menova.menu.listProducts(false),
        window.menova.inventory.listRecipes(showPastRecipes),
        window.menova.inventory.listMovements(
          movementIngredientFilter !== 'all' ? movementIngredientFilter : undefined,
          150
        )
      ]);
      if (ingRes.ok) setIngredients(ingRes.data);
      if (prodRes.ok) setProducts(prodRes.data);
      if (recRes.ok) setRecipes(recRes.data);
      if (movRes.ok) setMovements(movRes.data);
    } finally {
      setLoading(false);
    }
  }, [showArchived, showPastRecipes, movementIngredientFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeIngredients = useMemo(
    () => ingredients.filter((i) => i.archivedAt === null),
    [ingredients]
  );

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ingredients;
    return ingredients.filter(
      (i) => i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)
    );
  }, [ingredients, search]);

  const totalValuationPaise = useMemo(
    () => activeIngredients.reduce((sum, i) => sum + i.valuationPaise, 0),
    [activeIngredients]
  );
  const outOfStockCount = useMemo(
    () => activeIngredients.filter((i) => i.currentStockMilli <= 0).length,
    [activeIngredients]
  );
  const lowStockOnlyCount = useMemo(
    () => activeIngredients.filter((i) => i.currentStockMilli > 0 && i.isLowStock).length,
    [activeIngredients]
  );

  const openIngredientForm = (ing?: Ingredient) => {
    setFeedback(null);
    if (ing) {
      setEditingIng(ing);
      setIngName(ing.name);
      setIngSku(ing.sku);
      setIngUnit(ing.unit);
      setIngOpeningQty(formatMilliQuantity(ing.currentStockMilli).replaceAll(',', ''));
      setIngMinQty(formatMilliQuantity(ing.minStockMilli).replaceAll(',', ''));
      setIngCostRupees((ing.costPerUnitPaise / 100).toFixed(2));
    } else {
      setEditingIng(null);
      setIngName('');
      setIngSku('');
      setIngUnit('g');
      setIngOpeningQty('0');
      setIngMinQty('0');
      setIngCostRupees('0.00');
    }
    setIngModalOpen(true);
  };

  const handleSaveIngredient = async (e: FormEvent) => {
    e.preventDefault();
    let openingStockMilli = 0;
    let minStockMilli = 0;
    let costPerUnitPaise = 0;
    try {
      openingStockMilli = editingIng ? 0 : parseQuantityToMilli(ingOpeningQty || '0');
      minStockMilli = parseQuantityToMilli(ingMinQty || '0');
      costPerUnitPaise = parseRupeesToPaise(ingCostRupees || '0');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid quantity or cost value.'
      });
      return;
    }

    const res = await window.menova.inventory.saveIngredient({
      id: editingIng?.id,
      name: ingName,
      sku: ingSku,
      unit: ingUnit,
      openingStockMilli,
      minStockMilli,
      costPerUnitPaise,
      isActive: true
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setIngModalOpen(false);
    setFeedback({ type: 'success', text: `Ingredient "${res.data.name}" saved.` });
    await loadData();
  };

  const handleArchiveIngredient = async (ing: Ingredient, restore = false) => {
    const res = await window.menova.inventory.archiveIngredient(ing.id, restore);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({
      type: 'success',
      text: restore ? `Restored "${ing.name}".` : `Archived "${ing.name}".`
    });
    await loadData();
  };

  const openAdjustModal = (ing: Ingredient) => {
    setAdjModalIng(ing);
    setAdjType('wastage');
    setAdjQty('');
    setAdjReason('');
    setAdjKey(crypto.randomUUID());
  };

  const handleAdjustSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjModalIng) return;
    let quantityMilli = 0;
    try {
      quantityMilli = parseQuantityToMilli(adjQty);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid quantity.'
      });
      return;
    }

    const res = await window.menova.inventory.adjustStock({
      ingredientId: adjModalIng.id,
      idempotencyKey: adjKey,
      movementType: adjType,
      quantityMilli,
      reason: adjReason
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setAdjModalIng(null);
    setFeedback({
      type: 'success',
      text: `Recorded ${adjType.replace('_', ' ')} for ${adjModalIng.name}. New stock: ${formatMilliQuantity(
        res.data.ingredient.currentStockMilli,
        res.data.ingredient.unit
      )}`
    });
    await loadData();
  };

  const openRecipeForm = (existing?: Recipe) => {
    setFeedback(null);
    if (existing) {
      setRecProductId(existing.productId);
      setRecVariantId(existing.variantId ?? '');
      setRecNotes(existing.notes);
      setRecRows(
        existing.items.map((i) => ({
          ingredientId: i.ingredientId,
          quantityText: formatMilliQuantity(i.quantityMilli).replaceAll(',', '')
        }))
      );
    } else {
      setRecProductId(products[0]?.id ?? '');
      setRecVariantId('');
      setRecNotes('');
      setRecRows(
        activeIngredients[0]
          ? [{ ingredientId: activeIngredients[0].id, quantityText: '20' }]
          : []
      );
    }
    setRecipeModalOpen(true);
  };

  const handleSaveRecipe = async (e: FormEvent) => {
    e.preventDefault();
    const items = [];
    for (const row of recRows) {
      try {
        items.push({
          ingredientId: row.ingredientId,
          quantityMilli: parseQuantityToMilli(row.quantityText)
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Invalid recipe quantity.'
        });
        return;
      }
    }

    const res = await window.menova.inventory.saveRecipe({
      productId: recProductId,
      variantId: recVariantId || null,
      notes: recNotes,
      items
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setRecipeModalOpen(false);
    setFeedback({
      type: 'success',
      text: `Saved recipe v${res.data.version} for ${res.data.productName}.`
    });
    await loadData();
  };

  const selectedProductForRecipe = products.find((p) => p.id === recProductId);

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

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Ingredients</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {activeIngredients.length}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Low / Out-of-Stock Alerts</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {lowStockOnlyCount} Low{' '}
              <span className="text-rose-700 dark:text-rose-400">· {outOfStockCount} Out</span>
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Inventory Valuation</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatPaiseAsInr(totalValuationPaise)}
            </p>
          </CardBody>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Inventory sections"
          className="inline-flex gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] p-1"
        >
          {(
            [
              { id: 'ingredients', label: 'Ingredients & Stock', icon: Boxes },
              { id: 'recipes', label: 'Recipes', icon: BookOpen },
              { id: 'movements', label: 'Stock Movement Ledger', icon: History }
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  tab === t.id
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'ingredients' ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ingredients..."
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
              />
              Show archived
            </label>
            <button
              type="button"
              onClick={() => openIngredientForm()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New Ingredient
            </button>
          </div>
        ) : tab === 'recipes' ? (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showPastRecipes}
                onChange={(e) => setShowPastRecipes(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
              />
              Show version history
            </label>
            <button
              type="button"
              disabled={products.length === 0 || activeIngredients.length === 0}
              onClick={() => openRecipeForm()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              New Recipe
            </button>
          </div>
        ) : (
          <select
            aria-label="Filter stock movements by ingredient"
            value={movementIngredientFilter}
            onChange={(e) => setMovementIngredientFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs"
          >
            <option value="all">All Ingredients</option>
            {ingredients.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.unit})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* TAB 1: INGREDIENTS */}
      {tab === 'ingredients' ? (
        <Card>
          <CardHeader
            title="Ingredients & Current Stock"
            description="Stock quantities are updated strictly through recorded stock movements, purchases, and recipe deductions."
          />
          <CardBody className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading inventory...</div>
            ) : filteredIngredients.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No ingredients recorded yet. Click "New Ingredient" to add raw materials (e.g.
                coffee beans, milk, sugar).
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Ingredient</th>
                      <th className="px-4 py-3 text-right">Current Stock</th>
                      <th className="px-4 py-3 text-right">Min Stock</th>
                      <th className="px-4 py-3 text-right">Unit Cost</th>
                      <th className="px-4 py-3 text-right">Valuation</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredIngredients.map((ing) => (
                      <tr key={ing.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{ing.name}</div>
                          {ing.sku ? (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500">SKU: {ing.sku}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatMilliQuantity(ing.currentStockMilli, ing.unit)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500 dark:text-slate-400">
                          {formatMilliQuantity(ing.minStockMilli, ing.unit)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatPaiseAsInr(ing.costPerUnitPaise)} / {ing.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatPaiseAsInr(ing.valuationPaise)}
                        </td>
                        <td className="px-4 py-3">
                          {ing.archivedAt ? (
                            <StatusBadge tone="neutral">Archived</StatusBadge>
                          ) : ing.currentStockMilli <= 0 ? (
                            <StatusBadge tone="danger">
                              <AlertTriangle className="h-3 w-3" />
                              Out of Stock
                            </StatusBadge>
                          ) : ing.isLowStock ? (
                            <StatusBadge tone="warning">
                              <AlertTriangle className="h-3 w-3" />
                              Low Stock
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="success">In Stock</StatusBadge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!ing.archivedAt ? (
                              <button
                                type="button"
                                onClick={() => openAdjustModal(ing)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                Adjust / Wastage
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openIngredientForm(ing)}
                              className="rounded border border-slate-200 dark:border-slate-800 p-1 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                              title="Edit ingredient"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            {ing.archivedAt ? (
                              <button
                                type="button"
                                onClick={() => void handleArchiveIngredient(ing, true)}
                                className="rounded border border-slate-200 dark:border-slate-800 p-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                                title="Restore ingredient"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleArchiveIngredient(ing, false)}
                                className="rounded border border-rose-200 dark:border-rose-800/70 p-1 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                                title="Archive ingredient"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            )}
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
      ) : null}

      {/* TAB 2: RECIPES */}
      {tab === 'recipes' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {recipes.length === 0 ? (
            <Card className="md:col-span-2">
              <CardBody className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No recipes configured yet. Link a menu product to its ingredients to enable
                automatic stock deduction on completed orders.
              </CardBody>
            </Card>
          ) : (
            recipes.map((rec) => (
              <Card key={rec.id}>
                <CardHeader
                  title={`${rec.productName}${rec.variantName ? ` (${rec.variantName})` : ''}`}
                  description={`Version ${rec.version} · Est. Recipe Cost: ${formatPaiseAsInr(
                    rec.totalCostPaise
                  )}`}
                  action={
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={rec.isActive ? 'success' : 'neutral'}>
                        {rec.isActive ? 'Active' : 'Superseded'}
                      </StatusBadge>
                      {rec.isActive ? (
                        <button
                          type="button"
                          onClick={() => openRecipeForm(rec)}
                          className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
                        >
                          Edit (New Version)
                        </button>
                      ) : null}
                    </div>
                  }
                />
                <CardBody>
                  <ul className="space-y-1.5 text-xs">
                    {rec.items.map((item) => (
                      <li key={item.id} className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>
                          {item.ingredientName} —{' '}
                          <strong className="tabular-nums">
                            {formatMilliQuantity(item.quantityMilli, item.unit)}
                          </strong>
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {formatPaiseAsInr(item.lineCostPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            ))
          )}
        </div>
      ) : null}

      {/* TAB 3: MOVEMENTS LEDGER */}
      {tab === 'movements' ? (
        <Card>
          <CardHeader
            title="Stock Movement Ledger"
            description="Immutable audit trail of all opening stock, purchases, wastage, adjustments, and recipe deductions."
          />
          <CardBody className="p-0">
            {movements.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No stock movements recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Timestamp (IST)</th>
                      <th className="px-4 py-2.5">Ingredient</th>
                      <th className="px-4 py-2.5">Type</th>
                      <th className="px-4 py-2.5 text-right">Delta</th>
                      <th className="px-4 py-2.5 text-right">Balance After</th>
                      <th className="px-4 py-2.5">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {movements.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {new Date(m.createdAt).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata'
                          })}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                          {m.ingredientName}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge
                            tone={
                              m.quantityDeltaMilli >= 0
                                ? 'success'
                                : m.movementType === 'wastage' || m.movementType === 'damaged'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {m.movementType.replaceAll('_', ' ')}
                          </StatusBadge>
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-semibold tabular-nums ${
                            m.quantityDeltaMilli >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {m.quantityDeltaMilli >= 0 ? '+' : ''}
                          {formatMilliQuantity(m.quantityDeltaMilli, m.unit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {formatMilliQuantity(m.balanceAfterMilli, m.unit)}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{m.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      ) : null}

      {/* Ingredient Modal */}
      {ingModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingIng ? 'Edit Ingredient' : 'New Ingredient'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingIng ? 'Edit Ingredient' : 'New Ingredient'}
              </h3>
            </div>
            <form onSubmit={handleSaveIngredient} className="space-y-4 p-5">
              <div>
                <label htmlFor="ing-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ingredient Name *
                </label>
                <input
                  id="ing-name"
                  type="text"
                  required
                  value={ingName}
                  onChange={(e) => setIngName(e.target.value)}
                  placeholder="e.g. Coffee Beans"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ing-unit" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Unit *
                  </label>
                  <select
                    id="ing-unit"
                    value={ingUnit}
                    onChange={(e) => setIngUnit(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                  >
                    {COMMON_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ing-sku" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    SKU
                  </label>
                  <input
                    id="ing-sku"
                    type="text"
                    value={ingSku}
                    onChange={(e) => setIngSku(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {!editingIng ? (
                  <div>
                    <label htmlFor="ing-open" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Opening Stock
                    </label>
                    <input
                      id="ing-open"
                      type="text"
                      value={ingOpeningQty}
                      onChange={(e) => setIngOpeningQty(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                ) : null}
                <div>
                  <label htmlFor="ing-min" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Min Stock Alert
                  </label>
                  <input
                    id="ing-min"
                    type="text"
                    value={ingMinQty}
                    onChange={(e) => setIngMinQty(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="ing-cost" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Cost / {ingUnit} (₹)
                  </label>
                  <input
                    id="ing-cost"
                    type="text"
                    value={ingCostRupees}
                    onChange={(e) => setIngCostRupees(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIngModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Save Ingredient
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Adjust Stock / Wastage Modal */}
      {adjModalIng ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Record Stock Movement"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Stock Adjustment — {adjModalIng.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Current Stock:{' '}
                <strong>
                  {formatMilliQuantity(adjModalIng.currentStockMilli, adjModalIng.unit)}
                </strong>
              </p>
            </div>
            <form onSubmit={handleAdjustSubmit} className="space-y-4 p-5">
              <div>
                <label htmlFor="adj-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Movement Type
                </label>
                <select
                  id="adj-type"
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as typeof adjType)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                >
                  <option value="wastage">Wastage (-)</option>
                  <option value="damaged">Damaged Stock (-)</option>
                  <option value="adjustment_out">Manual Reduction (-)</option>
                  <option value="adjustment_in">Manual Addition (+)</option>
                </select>
              </div>
              <div>
                <label htmlFor="adj-qty" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Quantity ({adjModalIng.unit}) *
                </label>
                <input
                  id="adj-qty"
                  type="text"
                  required
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="adj-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Reason *
                </label>
                <input
                  id="adj-reason"
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Milk spoiled, physical count correction"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjModalIng(null)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Record Movement
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Recipe Modal */}
      {recipeModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Save Recipe"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl my-8">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Configure Product Recipe
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Saving creates a new active version and preserves historical versions.
              </p>
            </div>
            <form onSubmit={handleSaveRecipe} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="rec-prod" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Menu Product *
                  </label>
                  <select
                    id="rec-prod"
                    value={recProductId}
                    onChange={(e) => {
                      setRecProductId(e.target.value);
                      setRecVariantId('');
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rec-var" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Variant (Optional)
                  </label>
                  <select
                    id="rec-var"
                    value={recVariantId}
                    onChange={(e) => setRecVariantId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-2 text-sm"
                  >
                    <option value="">Base Product (Default)</option>
                    {(selectedProductForRecipe?.variants ?? []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Ingredients</span>
                  <button
                    type="button"
                    onClick={() =>
                      setRecRows((prev) => [
                        ...prev,
                        { ingredientId: activeIngredients[0]?.id ?? '', quantityText: '1' }
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Line
                  </button>
                </div>

                {recRows.map((row, idx) => {
                  const ing = activeIngredients.find((i) => i.id === row.ingredientId);
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={row.ingredientId}
                        onChange={(e) =>
                          setRecRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, ingredientId: e.target.value } : r
                            )
                          )
                        }
                        className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
                      >
                        {activeIngredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={row.quantityText}
                        onChange={(e) =>
                          setRecRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, quantityText: e.target.value } : r
                            )
                          )
                        }
                        placeholder={`Qty (${ing?.unit ?? ''})`}
                        className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={recRows.length <= 1}
                        onClick={() => setRecRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1.5 text-rose-600 dark:text-rose-400 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div>
                <label htmlFor="rec-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Recipe Notes
                </label>
                <input
                  id="rec-notes"
                  type="text"
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setRecipeModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 cursor-pointer"
                >
                  Save Recipe
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
