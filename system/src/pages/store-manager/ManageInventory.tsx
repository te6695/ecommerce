import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Loader2,
  AlertTriangle,
  Package,
  ChevronDown,
  Check,
  X,
  ImageOff,
  Boxes,
  RefreshCw,
} from "lucide-react";
import api from "../../api/axios";

/* ============================================================
   INLINE NUMBER (Auto-save logic)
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

  // Sync from parent if not currently editing
  useEffect(() => {
    setLocalVal(value.toString());
  }, [value]);

  // Debounced auto-save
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
  color: string;
  color_hex: string;
  size: string;
  stock: number;
  reorder_level?: number;
  is_primary: boolean;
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
  primary_image?: string | null;
  images: ProductImage[];
  inventory?: ProductInventory | null;
};

const LOW_STOCK_DEFAULT = 5;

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
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  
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
        params: { page_size: 500 },
      });
      const list: Product[] = data?.results ?? data ?? [];

      const enriched = await Promise.all(
        list.map(async (p) => {
          if ((p.images?.length ?? 0) > 0) return p;
          try {
            const { data: detail } = await api.get(`/store/products/${p.slug}/`);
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
  }, []);

  /* ----------------------------------------------------------
     FILTERS
     ---------------------------------------------------------- */
  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      if (term && !p.name.toLowerCase().includes(term)) return false;
      if (!lowOnly) return true;
      const anyVariantLow = p.images?.some(
        (v) => v.stock <= (v.reorder_level ?? LOW_STOCK_DEFAULT)
      );
      return anyVariantLow || !!p.inventory?.is_low;
    });
  }, [products, search, lowOnly]);

  /* ----------------------------------------------------------
     SAVE LOGIC (Fixed URL)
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

  const saveVariant = async (product: Product, v: ProductImage, newStock: number) => {
    const key = `variant:${v.id}`;
    setSaving((s) => ({ ...s, [key]: true }));
    
    try {
      // FIXED URL: Matches the working endpoint from ManageProducts.tsx
      await api.patch(`/store/products/manage/${product.id}/images/${v.id}/`, { 
        stock: newStock 
      });

      setProducts((prev) =>
        prev.map((p) =>
          p.id !== product.id ? p : { ...p, images: p.images.map((im) => (im.id === v.id ? { ...im, stock: newStock } : im)) }
        )
      );
      flashSaved(key);
      setErr("");
    } catch (e: any) {
      setErr(e?.response?.data?.error || e?.response?.data?.detail || `Failed to update ${v.color || "variant"} stock.`);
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
          p.id !== product.id ? p : {
            ...p,
            inventory: { ...inv, stock: newStock, is_low: newStock > 0 && newStock <= inv.reorder_level },
          }
        )
      );
      flashSaved(key);
      setErr("");
    } catch (e: any) {
      setErr(e?.response?.data?.error || "Could not update fallback inventory.");
    } finally {
      setSaving((s) => ({ ...s, [key]: false }));
    }
  };

  const toggle = (pid: string) => setExpanded((e) => ({ ...e, [pid]: !e[pid] }));

  /* ----------------------------------------------------------
     RENDER
     ---------------------------------------------------------- */
  return (
    <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-6 font-sans">
      
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <Boxes className="w-6 h-6 text-blue-600" />
            Inventory Management
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Manage your product variants and global stock levels.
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

        <label className={`
          flex items-center gap-2 h-10 px-4 rounded-lg border cursor-pointer text-sm font-medium transition-colors shadow-sm
          ${lowOnly 
            ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-300" 
            : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"}
        `}>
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
        <div className="flex items-start gap-3 text-sm text-red-700 dark:text-red-300
                        bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900
                        rounded-lg p-4 mb-6 shadow-sm animate-fade-in">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span className="break-words flex-1 font-medium">{err}</span>
          <button onClick={() => setErr("")} className="text-red-400 hover:text-red-600">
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
          <span className="text-base font-medium">No products found.</span>
          <p className="text-sm mt-1">Try adjusting your search or filters.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProducts.map((p) => {
            const isExpanded = !!expanded[p.id];
            const hasVariants = (p.images?.length ?? 0) > 0;
            
            return (
              <div key={p.id} className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
                
                {/* HEADER */}
                <button
                  onClick={() => toggle(p.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors
                    ${isExpanded ? "bg-gray-50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800" : "hover:bg-gray-50 dark:hover:bg-gray-800/30"}
                  `}
                >
                  <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 shrink-0 overflow-hidden flex items-center justify-center">
                    {p.primary_image ? <img src={p.primary_image} className="w-full h-full object-cover" /> : <ImageOff className="w-4 h-4 text-gray-400" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{p.name}</h3>
                    <p className="text-xs text-gray-500">{hasVariants ? `${p.images.length} variants` : "Fallback inventory"}</p>
                  </div>
                  <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </button>

                {/* TABLE */}
                {isExpanded && (
                  <div className="bg-gray-50/30 dark:bg-gray-900/20 p-3">
                    {hasVariants ? (
                      <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-900">
                        <div className="grid grid-cols-[1fr_100px_120px_80px] gap-3 px-3 py-2 bg-gray-50 dark:bg-gray-800 border-b text-xs font-semibold text-gray-500 uppercase">
                          <span>Variant</span>
                          <span className="text-center">Status</span>
                          <span className="text-center">Stock Level</span>
                          <span className="text-right">Sync</span>
                        </div>
                        
                        <div className="divide-y divide-gray-100 dark:divide-gray-800">
                          {p.images.map((v) => {
                            const key = `variant:${v.id}`;
                            const isSaving = !!saving[key];
                            const flashed = !!savedFlash[key];
                            const isLow = v.stock !== 0 && v.stock <= (v.reorder_level ?? LOW_STOCK_DEFAULT);
                            
                            return (
                              <div key={v.id} className="grid grid-cols-[1fr_100px_120px_80px] gap-3 items-center px-3 py-2">
                                <div className="flex items-center gap-2">
                                  <div className="w-8 h-8 rounded bg-gray-100 dark:bg-gray-800 overflow-hidden shrink-0">
                                    {v.image ? <img src={v.image} className="w-full h-full object-cover" /> : <ImageOff className="w-4 h-4 m-auto mt-2 text-gray-400" />}
                                  </div>
                                  <p className="text-sm font-medium truncate">{v.color || "Default"} {v.size && `/ ${v.size}`}</p>
                                </div>

                                <div className="flex justify-center">
                                  {v.stock === 0 ? (
                                    <span className="text-xs font-bold text-red-600 bg-red-50 dark:bg-red-950/30 px-2 py-0.5 rounded">Out</span>
                                  ) : isLow ? (
                                    <span className="text-xs font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 rounded">Low</span>
                                  ) : (
                                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded">In Stock</span>
                                  )}
                                </div>

                                <div className="flex justify-center">
                                  <InlineNumber
                                    value={v.stock}
                                    onCommit={(val) => saveVariant(p, v, val)}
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
                    ) : p.inventory ? (
                      <FallbackRow 
                        inventory={p.inventory} 
                        isSaving={!!saving[`inv:${p.inventory.id}`]} 
                        flashed={!!savedFlash[`inv:${p.inventory.id}`]}
                        onCommit={(val) => saveInventory(p, val)} 
                      />
                    ) : (
                      <p className="text-sm text-gray-500 py-2">No inventory data found.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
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
  onCommit 
}: { 
  inventory: ProductInventory; 
  isSaving: boolean; 
  flashed: boolean; 
  onCommit: (val: number) => void; 
}) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Global Fallback Stock</p>
        <p className="text-xs text-gray-500 mt-0.5">This product has no variants. Stock is managed here.</p>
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