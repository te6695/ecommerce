import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Loader2,
  AlertTriangle,
  Package,
  Check,
  X,
  ImageOff,
  Boxes,
  RefreshCw,
  Eye,
  Layers,
  Tag,
} from "lucide-react";
import api from "../../api/axios";

/* ============================================================
   INLINE NUMBER
   ============================================================ */
function InlineNumber({
  value,
  onCommit,
  className,
  min = 0,
  disabled = false,
}: {
  value: number;
  onCommit: (v: number) => void;
  className?: string;
  min?: number;
  disabled?: boolean;
}) {
  const [localVal, setLocalVal] = useState(value.toString());

  useEffect(() => {
    setLocalVal(value.toString());
  }, [value]);

  useEffect(() => {
    const handler = setTimeout(() => {
      const num = parseInt(localVal, 10);
      if (!isNaN(num) && num >= min && num !== value) {
        onCommit(num);
      }
    }, 600);

    return () => clearTimeout(handler);
  }, [localVal, min, value, onCommit]);

  return (
    <input
      type="number"
      min={min}
      value={localVal}
      disabled={disabled}
      onChange={(e) => setLocalVal(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const num = parseInt(localVal, 10);
          if (!isNaN(num) && num >= min && num !== value) {
            onCommit(num);
          }
        }
      }}
      className={className}
    />
  );
}

/* ============================================================
   TYPES
   ============================================================ */
type ProductImage = {
  id: string;
  image: string | null;
  url?: string;
  alt_text?: string;
  color: string;
  color_hex: string;
  size: string;
  sku?: string;
  stock: number;
  reorder_level?: number;
  is_primary: boolean;
  availability?: "in" | "low" | "out";
  is_low?: boolean;
};

type ProductInventory = {
  id: string;
  stock: number;
  reorder_level: number;
  is_low: boolean;
};

type Product = {
  id: string;
  slug: string;
  name: string;
  category_name?: string;
  category?: string | { name?: string } | null;
  category_slug?: string | null;
  primary_image?: string | null;
  images: ProductImage[];
  inventory?: ProductInventory | null;
  source: "manual" | "supplier";
};

const LOW_STOCK_DEFAULT = 5;

function getCategoryLabel(p: Product): string {
  if (p.category_name) return p.category_name;
  if (typeof p.category === "string" && p.category) return p.category;
  if (p.category && typeof p.category === "object" && p.category.name) {
    return p.category.name;
  }
  if (p.category_slug) return p.category_slug;
  return "No category";
}

/* ============================================================
   COMPONENT
   ============================================================ */
export default function ManageInventory() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState("");

  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<string>("");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [showOutOfStockVariants, setShowOutOfStockVariants] = useState(false);

  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [savedFlash, setSavedFlash] = useState<Record<string, boolean>>({});

  /* ----------------------------------------------------------
     LOAD
     ---------------------------------------------------------- */
  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const { data } = await api.get("/store/products/", {
        params: {
          page_size: 500,
          source: sourceFilter || undefined,
        },
        headers: { "Accept-Language": "en" },
      });
      const list: Product[] = data?.results ?? data ?? [];

      // Fetch full detail for every product so we always have
      // complete images + category + inventory
      const enriched = await Promise.all(
        list.map(async (p) => {
          try {
            const { data: detail } = await api.get(`/store/products/${p.slug}/`, {
              headers: { "Accept-Language": "en" },
            });
            return { ...p, ...detail };
          } catch {
            return p;
          }
        })
      );

      setProducts(enriched);
      setErr("");
    } catch (e: any) {
      setErr(e?.response?.data?.error || "Could not load inventory.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    /* eslint-disable-next-line */
  }, [sourceFilter]);

  /* ----------------------------------------------------------
     STOCK HELPERS
     ---------------------------------------------------------- */
  const variantReorder = (v: ProductImage) => v.reorder_level ?? LOW_STOCK_DEFAULT;

  const isVariantInStock = (v: ProductImage) => (v.stock ?? 0) > 0;

  const isVariantLow = (v: ProductImage) =>
    (v.stock ?? 0) > 0 && (v.stock ?? 0) <= variantReorder(v);

  const productHasVariants = (p: Product) => (p.images?.length ?? 0) > 0;

  const productInStockVariants = (p: Product) =>
    (p.images || []).filter(isVariantInStock);

  const isProductInStock = (p: Product) => {
    if (productHasVariants(p)) {
      return productInStockVariants(p).length > 0;
    }
    return (p.inventory?.stock ?? 0) > 0;
  };

  const productTotalStock = (p: Product) => {
    if (productHasVariants(p)) {
      return productInStockVariants(p).reduce((sum, v) => sum + (v.stock ?? 0), 0);
    }
    return p.inventory?.stock ?? 0;
  };

  const productIsLow = (p: Product) => {
    if (productHasVariants(p)) {
      return productInStockVariants(p).some(isVariantLow);
    }
    return !!p.inventory?.is_low;
  };

  const productLowCount = (p: Product) => {
    if (productHasVariants(p)) {
      return productInStockVariants(p).filter(isVariantLow).length;
    }
    return p.inventory?.is_low ? 1 : 0;
  };

  /* ----------------------------------------------------------
     FILTERS
     ---------------------------------------------------------- */
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!isProductInStock(p)) return false;
      if (term && !p.name.toLowerCase().includes(term)) return false;
      if (lowOnly && !productIsLow(p)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, search, lowOnly]);

  /* ----------------------------------------------------------
     SAVE LOGIC
     ---------------------------------------------------------- */
  const flashSaved = (key: string) => {
    setSavedFlash((s) => ({ ...s, [key]: true }));
    setTimeout(() => {
      setSavedFlash((s) => {
        const { [key]: _, ...rest } = s;
        return rest;
      });
    }, 1500);
  };

  const saveVariant = async (
    product: Product,
    v: ProductImage,
    newStock: number
  ) => {
    const key = `variant:${v.id}`;
    setSaving((s) => ({ ...s, [key]: true }));

    try {
      await api.patch(`/store/products/manage/${product.id}/images/${v.id}/`, {
        stock: newStock,
      });

      setProducts((prev) =>
        prev.map((p) =>
          p.id !== product.id
            ? p
            : {
                ...p,
                images: p.images.map((im) =>
                  im.id === v.id ? { ...im, stock: newStock } : im
                ),
              }
        )
      );
      flashSaved(key);
      setErr("");
    } catch (e: any) {
      setErr(
        e?.response?.data?.error ||
          e?.response?.data?.detail ||
          `Failed to update ${v.color || "variant"} stock.`
      );
    } finally {
      setSaving((s) => ({ ...s, [key]: false }));
    }
  };

  const saveInventory = async (product: Product, newStock: number) => {
    if (!product.inventory) return;
    const inv = product.inventory;
    const key = `inv:${inv.id}`;

    setSaving((s) => ({ ...s, [key]: true }));
    try {
      await api.patch(`/store/inventory/${inv.id}/`, { stock: newStock });
      setProducts((prev) =>
        prev.map((p) =>
          p.id !== product.id
            ? p
            : {
                ...p,
                inventory: {
                  ...inv,
                  stock: newStock,
                  is_low: newStock > 0 && newStock <= inv.reorder_level,
                },
              }
        )
      );
      flashSaved(key);
      setErr("");
    } catch (e: any) {
      setErr(
        e?.response?.data?.error || "Could not update fallback inventory."
      );
    } finally {
      setSaving((s) => ({ ...s, [key]: false }));
    }
  };

  const selectedProduct =
    products.find((p) => p.id === selectedProductId) || null;

  const selectedVariants = selectedProduct
    ? showOutOfStockVariants
      ? selectedProduct.images
      : selectedProduct.images.filter(isVariantInStock)
    : [];

  /* ----------------------------------------------------------
     RENDER
     ---------------------------------------------------------- */
  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6 font-sans">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <Boxes className="w-6 h-6 text-blue-600" />
            Inventory
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            In-stock products only. Click View to manage variants and stock.
          </p>
        </div>

        <button
          onClick={() => load(true)}
          disabled={refreshing || loading}
          className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg text-sm font-medium
                     bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700
                     text-gray-700 dark:text-gray-200 shadow-sm
                     hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products by name…"
            className="w-full h-10 rounded-lg pl-9 pr-9 text-sm
                       border border-gray-200 dark:border-gray-700
                       bg-white dark:bg-gray-900 shadow-sm
                       focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500
                       transition-all"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-700
                     bg-white dark:bg-gray-900 text-sm shadow-sm
                     focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        >
          <option value="">All sources</option>
          <option value="manual">Manual</option>
          <option value="supplier">Supplier</option>
        </select>

        <label
          className={`
          flex items-center gap-2 h-10 px-4 rounded-lg border cursor-pointer text-sm font-medium transition-colors shadow-sm
          ${
            lowOnly
              ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300"
              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
          }
        `}
        >
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(e) => setLowOnly(e.target.checked)}
            className="rounded border-gray-300 text-amber-500 focus:ring-amber-500"
          />
          <AlertTriangle className="w-4 h-4" />
          Low Stock Only
        </label>
      </div>

      {/* ERROR */}
      {err && (
        <div
          className="flex items-start gap-3 text-sm text-red-700 dark:text-red-300
                        bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900
                        rounded-lg p-4 mb-6 shadow-sm animate-fade-in"
        >
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span className="break-words flex-1 font-medium">{err}</span>
          <button
            onClick={() => setErr("")}
            className="text-red-400 hover:text-red-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* LOADING / EMPTY */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 text-gray-500">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500 mb-4" />
          <span className="text-sm font-medium">Loading inventory…</span>
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-gray-500">
          <Package className="w-12 h-12 text-gray-300 dark:text-gray-700 mb-4" />
          <span className="text-base font-medium">No in-stock products found.</span>
          <p className="text-sm mt-1">Try adjusting your search or filters.</p>
        </div>
      ) : (
        /* ===================== INVENTORY TABLE ===================== */
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-600 dark:text-gray-300 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Product</th>
                <th className="text-left px-4 py-3">Source</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Total Stock</th>
                <th className="text-left px-4 py-3">Stock Status</th>
                <th className="text-left px-4 py-3">Variants</th>
                <th className="text-right px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((p) => {
                const hasVariants = productHasVariants(p);
                const inStockVariants = productInStockVariants(p);
                const totalStock = productTotalStock(p);
                const low = productIsLow(p);
                const lowCount = productLowCount(p);

                return (
                  <tr
                    key={p.id}
                    className="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 shrink-0 overflow-hidden flex items-center justify-center">
                          {p.primary_image ? (
                            <img
                              src={p.primary_image}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageOff className="w-4 h-4 text-gray-400" />
                          )}
                        </div>
                        <span className="font-semibold text-gray-900 dark:text-gray-100 truncate max-w-[220px]">
                          {p.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {p.source === "supplier" ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 font-semibold">
                          Supplier
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 font-semibold">
                          Manual
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {getCategoryLabel(p)}
                    </td>
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-gray-100">
                      {totalStock}
                    </td>
                    <td className="px-4 py-3">
                      {low ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300 px-2 py-0.5 rounded-full">
                          <AlertTriangle className="w-3 h-3" />
                          Low Stock {hasVariants && lowCount > 0 ? `(${lowCount})` : ""}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 px-2 py-0.5 rounded-full">
                          <Check className="w-3 h-3" />
                          In Stock
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {hasVariants ? (
                        <span className="inline-flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5" />
                          {inStockVariants.length} in stock / {p.images.length} total
                        </span>
                      ) : (
                        <span className="text-gray-400">Fallback</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProductId(p.id);
                          setShowOutOfStockVariants(false);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold py-1.5 px-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <Eye size={13} />
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================== DETAILS MODAL ===================== */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setSelectedProductId(null)}
        >
          <div
            className="bg-white dark:bg-gray-900 w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* HEADER */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white/90 px-5 py-4 backdrop-blur dark:border-gray-800 dark:bg-gray-900/90">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-800 shrink-0 overflow-hidden flex items-center justify-center">
                  {selectedProduct.primary_image ? (
                    <img
                      src={selectedProduct.primary_image}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageOff className="w-4 h-4 text-gray-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <h5 className="text-base font-bold text-gray-900 dark:text-white truncate">
                    {selectedProduct.name}
                  </h5>
                  <p className="text-[11px] text-gray-500">
                    {getCategoryLabel(selectedProduct)} ·{" "}
                    {selectedProduct.source === "supplier" ? "Supplier" : "Manual"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedProductId(null)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* BODY */}
            <div className="p-5 space-y-5 text-sm">
              {/* SUMMARY TILES */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <InfoTile
                  label="Total Stock"
                  value={productTotalStock(selectedProduct).toString()}
                />
                <InfoTile
                  label="In-stock Variants"
                  value={
                    productHasVariants(selectedProduct)
                      ? productInStockVariants(selectedProduct).length.toString()
                      : "—"
                  }
                />
                <InfoTile
                  label="Total Variants"
                  value={
                    productHasVariants(selectedProduct)
                      ? selectedProduct.images.length.toString()
                      : "Fallback"
                  }
                />
                <InfoTile
                  label="Status"
                  value={
                    productIsLow(selectedProduct) ? "Low Stock" : "In Stock"
                  }
                />
              </div>

              {/* VARIANTS TABLE */}
              {productHasVariants(selectedProduct) ? (
                <section>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                      <Layers className="w-4 h-4" /> Variant Stock
                    </h4>
                    <label className="flex items-center gap-1.5 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showOutOfStockVariants}
                        onChange={(e) => setShowOutOfStockVariants(e.target.checked)}
                      />
                      Show out-of-stock
                    </label>
                  </div>
                  <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900">
                    <div className="grid grid-cols-[1fr_100px_100px_100px_110px_70px] gap-2 px-3 py-2 bg-gray-50 dark:bg-gray-800 border-b text-[10px] font-semibold text-gray-500 uppercase">
                      <span>Variant</span>
                      <span>SKU</span>
                      <span className="text-center">Reorder</span>
                      <span className="text-center">Status</span>
                      <span className="text-center">Stock</span>
                      <span className="text-right">Sync</span>
                    </div>

                    <div className="divide-y divide-gray-100 dark:divide-gray-800">
                      {selectedVariants.map((v) => {
                        const key = `variant:${v.id}`;
                        const isSaving = !!saving[key];
                        const flashed = !!savedFlash[key];
                        const low = isVariantLow(v);
                        const reorder = variantReorder(v);
                        const out = (v.stock ?? 0) === 0;

                        return (
                          <div
                            key={v.id}
                            className="grid grid-cols-[1fr_100px_100px_100px_110px_70px] gap-2 items-center px-3 py-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-8 h-8 rounded bg-gray-100 dark:bg-gray-800 overflow-hidden shrink-0">
                                {v.image || v.url ? (
                                  <img
                                    src={(v.image || v.url) as string}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <ImageOff className="w-4 h-4 m-auto mt-2 text-gray-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">
                                  {v.color || "Default"}
                                  {v.size && ` / ${v.size}`}
                                </p>
                              </div>
                            </div>

                            <span className="text-[11px] font-mono text-gray-600 dark:text-gray-400 truncate">
                              {v.sku || "—"}
                            </span>

                            <span className="text-center text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                              {reorder}
                            </span>

                            <div className="flex justify-center">
                              {out ? (
                                <span className="text-[10px] font-bold text-red-600 bg-red-50 dark:bg-red-950/30 px-2 py-0.5 rounded">
                                  Out
                                </span>
                              ) : low ? (
                                <span className="text-[10px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 rounded">
                                  Low
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded">
                                  In Stock
                                </span>
                              )}
                            </div>

                            <div className="flex justify-center">
                              <InlineNumber
                                value={v.stock}
                                onCommit={(val) =>
                                  saveVariant(selectedProduct, v, val)
                                }
                                disabled={isSaving}
                                className="w-20 h-8 text-center text-sm font-semibold rounded-md border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500/20"
                              />
                            </div>

                            <div className="flex justify-end pr-2">
                              {isSaving ? (
                                <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                              ) : flashed ? (
                                <Check className="w-4 h-4 text-emerald-500" />
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              ) : selectedProduct.inventory ? (
                <section>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2 flex items-center gap-1.5">
                    <Tag className="w-4 h-4" /> Fallback Inventory
                  </h4>
                  <FallbackRow
                    inventory={selectedProduct.inventory}
                    isSaving={
                      !!saving[`inv:${selectedProduct.inventory.id}`]
                    }
                    flashed={
                      !!savedFlash[`inv:${selectedProduct.inventory.id}`]
                    }
                    onCommit={(val) => saveInventory(selectedProduct, val)}
                  />
                </section>
              ) : (
                <p className="text-sm text-gray-500">
                  No inventory data found.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// INFO TILE
// ------------------------------------------------------------
function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 p-3">
      <p className="text-[10px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
        {label}
      </p>
      <p className="text-sm font-bold text-gray-900 dark:text-gray-100 mt-1">
        {value}
      </p>
    </div>
  );
}

// ------------------------------------------------------------
// FALLBACK ROW
// ------------------------------------------------------------
function FallbackRow({
  inventory,
  isSaving,
  flashed,
  onCommit,
}: {
  inventory: ProductInventory;
  isSaving: boolean;
  flashed: boolean;
  onCommit: (val: number) => void;
}) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
          Global Fallback Stock
        </p>
        <p className="text-xs text-gray-500 mt-0.5">
          This product has no variants. Stock is managed here.
        </p>
        <p className="text-[11px] text-gray-500 mt-1">
          Reorder level:{" "}
          <b className="text-gray-700 dark:text-gray-300">
            {inventory.reorder_level}
          </b>{" "}
          · Status:{" "}
          <b
            className={
              inventory.is_low
                ? "text-amber-600"
                : "text-emerald-600"
            }
          >
            {inventory.is_low ? "Low" : "In Stock"}
          </b>
        </p>
      </div>
      <div className="flex items-center gap-2">
        <InlineNumber
          value={inventory.stock}
          onCommit={onCommit}
          disabled={isSaving}
          className="w-20 h-8 text-center text-sm font-semibold rounded-md border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500/20"
        />
        <div className="w-5 flex justify-center">
          {isSaving ? (
            <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
          ) : flashed ? (
            <Check className="w-4 h-4 text-emerald-500" />
          ) : null}
        </div>
      </div>
    </div>
  );
}