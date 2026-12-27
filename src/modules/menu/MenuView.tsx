import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Archive, Edit2, Plus, RotateCcw, Search, Tag, Trash2, Upload, UtensilsCrossed } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { MenuCategory, MenuProduct } from '@/types/models';
import type { ProductVariantInput } from '@/types/ipc';
import { formatPaiseAsInr, parseRupeesToPaise } from '@/utils/money';

interface VariantDraft {
  id?: string;
  name: string;
  priceRupees: string;
  isDefault: boolean;
}

export function MenuView() {
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [products, setProducts] = useState<MenuProduct[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Category Form State
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null);
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catSortOrder, setCatSortOrder] = useState('0');

  // Product Form State
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<MenuProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodPriceRupees, setProdPriceRupees] = useState('');
  const [prodDescription, setProdDescription] = useState('');
  const [prodAvailable, setProdAvailable] = useState(true);
  const [prodActive, setProdActive] = useState(true);
  const [prodImageDataUrl, setProdImageDataUrl] = useState<string | null>(null);
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, prodRes] = await Promise.all([
        window.menova.menu.listCategories(showArchived),
        window.menova.menu.listProducts(showArchived)
      ]);
      if (catRes.ok) setCategories(catRes.data);
      if (prodRes.ok) setProducts(prodRes.data);
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.archivedAt === null),
    [categories]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) {
        return false;
      }
      if (q) {
        const hay = `${p.name} ${p.sku} ${p.description} ${p.categoryName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, selectedCategoryId, search]);

  const openCategoryForm = (cat?: MenuCategory) => {
    setFeedback(null);
    if (cat) {
      setEditingCategory(cat);
      setCatName(cat.name);
      setCatDescription(cat.description);
      setCatSortOrder(String(cat.sortOrder));
    } else {
      setEditingCategory(null);
      setCatName('');
      setCatDescription('');
      setCatSortOrder(String(activeCategories.length));
    }
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    const res = await window.menova.menu.saveCategory({
      id: editingCategory?.id,
      name: catName,
      description: catDescription,
      sortOrder: Number.parseInt(catSortOrder, 10) || 0,
      isActive: true
    });
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setCatModalOpen(false);
    setFeedback({ type: 'success', text: `Category "${res.data.name}" saved.` });
    await loadMenu();
  };

  const handleArchiveCategory = async (cat: MenuCategory, restore = false) => {
    const res = await window.menova.menu.archiveCategory(cat.id, restore);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({
      type: 'success',
      text: restore ? `Restored category "${cat.name}".` : `Archived category "${cat.name}".`
    });
    if (selectedCategoryId === cat.id && !restore) {
      setSelectedCategoryId('all');
    }
    await loadMenu();
  };

  const openProductForm = (prod?: MenuProduct) => {
    setFeedback(null);
    if (prod) {
      setEditingProduct(prod);
      setProdName(prod.name);
      setProdCategoryId(prod.categoryId);
      setProdSku(prod.sku);
      setProdPriceRupees((prod.pricePaise / 100).toFixed(2));
      setProdDescription(prod.description);
      setProdAvailable(prod.isAvailable);
      setProdActive(prod.isActive);
      setProdImageDataUrl(prod.imageDataUrl ?? null);
      setVariantDrafts(
        prod.variants.map((v) => ({
          id: v.id,
          name: v.name,
          priceRupees: (v.pricePaise / 100).toFixed(2),
          isDefault: v.isDefault
        }))
      );
    } else {
      setEditingProduct(null);
      setProdName('');
      setProdCategoryId(
        selectedCategoryId !== 'all' ? selectedCategoryId : activeCategories[0]?.id ?? ''
      );
      setProdSku('');
      setProdPriceRupees('');
      setProdDescription('');
      setProdAvailable(true);
      setProdActive(true);
      setProdImageDataUrl(null);
      setVariantDrafts([]);
    }
    setProdModalOpen(true);
  };

  const handleProductImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback({ type: 'error', text: 'Product image must be PNG, JPEG, or WebP.' });
      return;
    }
    if (file.size > 500 * 1024) {
      setFeedback({ type: 'error', text: 'Product image must be 500 KB or smaller.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProdImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    let pricePaise = 0;
    try {
      pricePaise = parseRupeesToPaise(prodPriceRupees);
    } catch {
      setFeedback({ type: 'error', text: 'Enter a valid selling price (e.g. 120 or 120.50).' });
      return;
    }

    const variants: ProductVariantInput[] = [];
    for (const v of variantDrafts) {
      if (!v.name.trim()) {
        setFeedback({ type: 'error', text: 'All variant rows must have a name.' });
        return;
      }
      try {
        variants.push({
          id: v.id,
          name: v.name.trim(),
          pricePaise: parseRupeesToPaise(v.priceRupees),
          isDefault: v.isDefault,
          isActive: true
        });
      } catch {
        setFeedback({ type: 'error', text: `Invalid price for variant "${v.name}".` });
        return;
      }
    }

    const res = await window.menova.menu.saveProduct({
      id: editingProduct?.id,
      categoryId: prodCategoryId,
      name: prodName,
      description: prodDescription,
      sku: prodSku,
      pricePaise,
      imageDataUrl: prodImageDataUrl,
      isAvailable: prodAvailable,
      isActive: prodActive,
      variants
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }

    setProdModalOpen(false);
    setFeedback({ type: 'success', text: `Product "${res.data.name}" saved.` });
    await loadMenu();
  };

  const handleToggleAvailability = async (prod: MenuProduct) => {
    const res = await window.menova.menu.toggleAvailability(prod.id, !prod.isAvailable);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    await loadMenu();
  };

  const handleArchiveProduct = async (prod: MenuProduct, restore = false) => {
    const res = await window.menova.menu.archiveProduct(prod.id, restore);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error.message });
      return;
    }
    setFeedback({
      type: 'success',
      text: restore ? `Restored "${prod.name}".` : `Archived "${prod.name}" (preserved in order history).`
    });
    await loadMenu();
  };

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

      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search menu items or SKU..."
              aria-label="Search menu items"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
            />
            Show archived
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openCategoryForm()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer"
          >
            <Tag className="h-3.5 w-3.5" />
            New Category
          </button>
          <button
            type="button"
            disabled={activeCategories.length === 0}
            onClick={() => openProductForm()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Product
          </button>
        </div>
      </div>

      {/* Category & Product Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
        {/* Categories Panel */}
        <Card className="lg:col-span-1 h-fit">
          <CardHeader title="Categories" description={`${categories.length} total`} />
          <CardBody className="p-2.5 space-y-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium cursor-pointer ${
                selectedCategoryId === 'all'
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c]'
              }`}
            >
              <span>All Categories</span>
              <span className="tabular-nums opacity-75">{products.length}</span>
            </button>

            {categories.map((cat) => {
              const count = products.filter((p) => p.categoryId === cat.id).length;
              const isSelected = selectedCategoryId === cat.id;
              return (
                <div
                  key={cat.id}
                  className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                    isSelected ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className="flex flex-1 items-center gap-2 truncate text-left font-medium cursor-pointer"
                  >
                    <span className="truncate">{cat.name}</span>
                    {cat.archivedAt ? (
                      <span className="rounded bg-slate-200 dark:bg-slate-700 px-1 text-[10px] text-slate-700 dark:text-slate-300">
                        Archived
                      </span>
                    ) : null}
                  </button>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 tabular-nums text-[11px] opacity-75">{count}</span>
                    <button
                      type="button"
                      title="Edit category"
                      onClick={() => openCategoryForm(cat)}
                      className="rounded p-1 opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                    {cat.archivedAt ? (
                      <button
                        type="button"
                        title="Restore category"
                        onClick={() => void handleArchiveCategory(cat, true)}
                        className="rounded p-1 opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        title="Archive category"
                        onClick={() => void handleArchiveCategory(cat, false)}
                        className="rounded p-1 opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <Archive className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {categories.length === 0 && !loading ? (
              <p className="px-2 py-4 text-center text-xs text-slate-400 dark:text-slate-500">
                Create a category first (e.g. Beverages, Snacks).
              </p>
            ) : null}
          </CardBody>
        </Card>

        {/* Products Table */}
        <Card className="lg:col-span-3">
          <CardHeader
            title="Menu Products"
            description="All prices are stored in exact integer paise (INR ₹). Archived items remain intact in historical orders."
          />
          <CardBody className="p-0">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading menu...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center">
                <UtensilsCrossed className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">No menu products found</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {activeCategories.length === 0
                    ? 'Add a menu category first, then add products.'
                    : 'Click "New Product" to add items to your café menu.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Price / Variants</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredProducts.map((prod) => (
                      <tr key={prod.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {prod.imageDataUrl ? (
                              <img
                                src={prod.imageDataUrl}
                                alt={prod.name}
                                className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 dark:border-slate-800 object-cover"
                              />
                            ) : null}
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{prod.name}</div>
                              {prod.sku ? (
                                <div className="text-[11px] text-slate-400 dark:text-slate-500">SKU: {prod.sku}</div>
                              ) : null}
                              {prod.description ? (
                                <div className="mt-0.5 max-w-xs truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {prod.description}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{prod.categoryName ?? '—'}</td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatPaiseAsInr(prod.pricePaise)}
                          </div>
                          {prod.variants.length > 0 ? (
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {prod.variants
                                .map((v) => `${v.name}: ${formatPaiseAsInr(v.pricePaise)}`)
                                .join(' · ')}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          {prod.archivedAt ? (
                            <StatusBadge tone="neutral">Archived</StatusBadge>
                          ) : !prod.isActive ? (
                            <StatusBadge tone="neutral">Inactive</StatusBadge>
                          ) : prod.isAvailable ? (
                            <StatusBadge tone="success">Available</StatusBadge>
                          ) : (
                            <StatusBadge tone="warning">Out of Stock</StatusBadge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!prod.archivedAt ? (
                              <button
                                type="button"
                                onClick={() => void handleToggleAvailability(prod)}
                                className="rounded border border-slate-200 dark:border-slate-800 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                              >
                                {prod.isAvailable ? 'Mark Unavailable' : 'Mark Available'}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openProductForm(prod)}
                              className="rounded border border-slate-200 dark:border-slate-800 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#24324c] cursor-pointer"
                            >
                              Edit
                            </button>
                            {prod.archivedAt ? (
                              <button
                                type="button"
                                onClick={() => void handleArchiveProduct(prod, true)}
                                className="rounded border border-slate-200 dark:border-slate-800 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                              >
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleArchiveProduct(prod, false)}
                                className="rounded border border-rose-200 dark:border-rose-800/70 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                              >
                                Archive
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
      </div>

      {/* Category Modal */}
      {catModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingCategory ? 'Edit Category' : 'New Category'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingCategory ? 'Edit Category' : 'New Menu Category'}
              </h3>
            </div>
            <form onSubmit={handleSaveCategory} className="space-y-4 p-5">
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
                  placeholder="e.g. Hot Beverages"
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
              <div>
                <label htmlFor="cat-sort" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Sort Order
                </label>
                <input
                  id="cat-sort"
                  type="number"
                  value={catSortOrder}
                  onChange={(e) => setCatSortOrder(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                >
                  Save Category
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Product Modal */}
      {prodModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingProduct ? 'Edit Product' : 'New Product'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-slate-950/75 p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162032] shadow-xl my-8">
            <div className="border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingProduct ? 'Edit Product' : 'New Menu Product'}
              </h3>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Product Name *
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="e.g. Cappuccino"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category *
                  </label>
                  <select
                    id="prod-cat"
                    required
                    value={prodCategoryId}
                    onChange={(e) => setProdCategoryId(e.target.value)}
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
                  <label htmlFor="prod-price" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Base Selling Price (₹ INR) *
                  </label>
                  <input
                    id="prod-price"
                    type="text"
                    required
                    value={prodPriceRupees}
                    onChange={(e) => setProdPriceRupees(e.target.value)}
                    placeholder="120.00"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    SKU / Short Code
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    placeholder="COF-01"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="prod-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Description
                  </label>
                  <input
                    id="prod-desc"
                    type="text"
                    value={prodDescription}
                    onChange={(e) => setProdDescription(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodAvailable}
                    onChange={(e) => setProdAvailable(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                  />
                  Available for POS billing
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodActive}
                    onChange={(e) => setProdActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-700"
                  />
                  Active
                </label>
              </div>

              {/* Product Image Upload */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Product Image (Optional · PNG/JPEG/WebP, max 500 KB)
                  </span>
                  {prodImageDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setProdImageDataUrl(null)}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  {prodImageDataUrl ? (
                    <img
                      src={prodImageDataUrl}
                      alt="Product preview"
                      className="h-12 w-12 rounded-lg border border-slate-200 dark:border-slate-800 object-cover"
                    />
                  ) : null}
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1f2b42] cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    {prodImageDataUrl ? 'Change Image' : 'Upload Image'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleProductImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Variants */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b263b] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Size / Portion Variants (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setVariantDrafts((prev) => [
                        ...prev,
                        { name: '', priceRupees: prodPriceRupees || '0', isDefault: prev.length === 0 }
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Variant
                  </button>
                </div>

                {variantDrafts.map((v, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Variant (e.g. Large)"
                      value={v.name}
                      onChange={(e) =>
                        setVariantDrafts((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Price ₹"
                      value={v.priceRupees}
                      onChange={(e) =>
                        setVariantDrafts((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, priceRupees: e.target.value } : row
                          )
                        )
                      }
                      className="w-24 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162032] px-2.5 py-1.5 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setVariantDrafts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setProdModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 dark:bg-amber-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 cursor-pointer"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
