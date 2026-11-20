import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../hooks/useCart";
import { Image as ImageIcon } from "lucide-react";

// ============================================================
// TYPES
// ============================================================
type CartItem = { 
  id: string; 
  product_id: string; 
  product_slug: string; 
  product_name: string; 
  unit_price: string; 
  image_url: string | null; // <--- FIXED: matches backend
  image_id: string | null;
  color: string;
  size: string;
  quantity: number; 
  subtotal: string; 
  stock: number; 
};

function fmt(amount: number | string): string {
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  return (isNaN(n) ? 0 : n).toFixed(2);
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function CartPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const guestCart = useCart();
  const navigate = useNavigate();

  const [items, setItems] = useState<CartItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const isLoggedIn = !!user;

  // ============================================================
  // LOAD (Logged-in users only)
  // ============================================================
  const load = async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    try {
      const { data } = await api.get("/store/cart/");
      setItems(data.items);
      setTotal(Number(data.total));
    } catch { 
      setErr(t("common.could_not_load_cart")); 
    } finally { 
      setLoading(false); 
    }
  };

  // ============================================================
  // SYNC GUEST CART ON LOGIN
  // ============================================================
  useEffect(() => {
    const syncAndLoad = async () => {
      if (!isLoggedIn) { setLoading(false); return; }
      
      if (guestCart.items.length > 0) {
        try {
          await api.post("/store/cart/", { 
            items: guestCart.items.map((i) => ({ 
              productId: i.productId, 
              imageId: i.imageId, 
              quantity: i.quantity 
            })) 
          });
          guestCart.clear();
        } catch (err) {
          console.error("Failed to merge guest cart", err);
        }
      }
      load();
    };
    syncAndLoad();
  }, [isLoggedIn]);

  const showError = (msg: string) => { setErr(msg); setTimeout(() => setErr(""), 2500); };

  // ============================================================
  // RENDER: GUEST CART (LOCAL STORAGE)
  // ============================================================
  if (!isLoggedIn) {
    const g = guestCart.items;
    const gTotal = guestCart.total / 100; // cents to ETB

    return (
      <div className="p-4 max-w-3xl mx-auto">
        <h3 className="text-xl font-bold mb-4">{t("cart.title")}</h3>
        {err && <p className="text-xs text-red-600 mb-3">{err}</p>}
        
        {g.length === 0 ? <EmptyCart /> : (
          <>
            <div className="space-y-2 mb-4">
              {g.map((it) => {
                const maxStock = it.stock ?? Infinity;
                return (
                  <div key={`${it.productId}-${it.imageId}`} className="flex items-center gap-3 p-2.5 border rounded-lg bg-white dark:bg-gray-900 dark:border-gray-800">
                    
                    {/* GUEST CART IMAGE (Uses it.image from local storage) */}
                    {it.image ? (
                      <img 
                        src={it.image} 
                        alt={it.name} 
                        className="w-14 h-14 object-cover rounded bg-gray-100 dark:bg-gray-800 border dark:border-gray-700" 
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <div className="w-14 h-14 rounded bg-gray-100 dark:bg-gray-800 border dark:border-gray-700 flex items-center justify-center">
                        <ImageIcon className="w-6 h-6 text-gray-400" />
                      </div>
                    )}
                    
                    <div className="flex-1 min-w-0">
                      <Link to={`/product/${it.slug}`} className="font-medium text-sm hover:text-blue-600 truncate block">{it.name}</Link>
                      <p className="text-[11px] text-gray-500">{fmt(it.price / 100)} {t("common.etb")}</p>
                    </div>

                    <input 
                      type="number" 
                      min={1} 
                      max={maxStock} 
                      value={it.quantity} 
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (!Number.isFinite(next) || next < 1) return;
                        if (next > maxStock) { 
                          showError(`${t("common.max_stock")}: ${maxStock}`); 
                          guestCart.setQty(it.productId, maxStock); 
                          return; 
                        }
                        guestCart.setQty(it.productId, next);
                      }} 
                      className="w-12 h-8 border rounded px-1 text-center text-xs dark:bg-gray-800 dark:border-gray-700" 
                    />

                    <div className="w-16 text-right font-semibold text-sm">
                      {fmt((it.price * it.quantity) / 100)} <span className="text-[10px] text-gray-500">{t("common.etb")}</span>
                    </div>
                    
                    <button onClick={() => guestCart.remove(it.productId)} className="text-red-500 hover:bg-red-50 p-1 rounded text-xs ml-1">×</button>
                  </div>
                );
              })}
            </div>
            <Summary total={gTotal} onCheckout={() => navigate("/?auth=login")} />
          </>
        )}
      </div>
    );
  }

  // ============================================================
  // RENDER: LOGGED IN CART (BACKEND)
  // ============================================================
  return (
    <div className="p-4 max-w-3xl mx-auto">
      <h3 className="text-xl font-bold mb-4">{t("cart.title")}</h3>
      {err && <p className="text-xs text-red-600 mb-3">{err}</p>}
      
      {loading ? <p className="text-xs text-gray-500">{t("cart.loading")}</p> : items.length === 0 ? <EmptyCart /> : (
        <>
          <div className="space-y-2 mb-4">
            {items.map((it) => {
              const maxStock = it.stock ?? Infinity;
              return (
                <div key={it.id} className="flex items-center gap-3 p-2.5 border rounded-lg bg-white dark:bg-gray-900 dark:border-gray-800">
                  
                  {/* LOGGED IN CART IMAGE (Uses it.image_url from backend) */}
                  {it.image_url ? (
                    <img 
                      src={it.image_url} 
                      alt={it.product_name} 
                      className="w-14 h-14 object-cover rounded bg-gray-100 dark:bg-gray-800 border dark:border-gray-700" 
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-14 h-14 rounded bg-gray-100 dark:bg-gray-800 border dark:border-gray-700 flex items-center justify-center">
                      <ImageIcon className="w-6 h-6 text-gray-400" />
                    </div>
                  )}
                  
                  <div className="flex-1 min-w-0">
                    <Link to={`/product/${it.product_slug}`} className="font-medium text-sm hover:text-blue-600 truncate block">
                      {it.product_name} {it.color ? `(${it.color})` : ""}
                    </Link>
                    <p className="text-[11px] text-gray-500">
                      {fmt(it.unit_price)} {t("common.etb")} 
                      {it.size && <span className="ml-1 text-gray-400">| {it.size}</span>}
                    </p>
                  </div>
                  
                  <input 
                    type="number" 
                    min={1} 
                    max={maxStock} 
                    value={it.quantity} 
                    onChange={async (e) => {
                      const q = Number(e.target.value);
                      if (!Number.isFinite(q) || q < 1) return;
                      if (q > maxStock) { showError(`${t("common.max_stock")}: ${maxStock}`); return; }
                      try { 
                        await api.patch(`/store/cart/item/${it.id}/`, { quantity: q }); 
                        load(); 
                      } catch (e: any) { 
                        showError(t("common.failed_to_update")); 
                      }
                    }} 
                    className="w-12 h-8 border rounded px-1 text-center text-xs dark:bg-gray-800 dark:border-gray-700" 
                  />
                  
                  <div className="w-16 text-right font-semibold text-sm">
                    {fmt(it.subtotal)} <span className="text-[10px] text-gray-500">{t("common.etb")}</span>
                  </div>
                  
                  <button onClick={async () => { await api.delete(`/store/cart/item/${it.id}/`); load(); }} className="text-red-500 hover:bg-red-50 p-1 rounded text-xs ml-1">×</button>
                </div>
              );
            })}
          </div>
          <Summary total={total} onCheckout={() => navigate("/checkout")} />
        </>
      )}
    </div>
  );
}

// ============================================================
// HELPERS
// ============================================================
function Summary({ total, onCheckout }: { total: number; onCheckout: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="border-t pt-4 flex flex-col sm:flex-row justify-between items-center gap-3">
      <span className="text-sm text-gray-500">{t("cart.total")}</span>
      <div className="w-full sm:w-auto text-right flex items-center justify-between sm:justify-end gap-4">
        <div className="text-xl font-bold">{total.toFixed(2)} <span className="text-xs">{t("common.etb")}</span></div>
        <button onClick={onCheckout} className="bg-blue-600 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700 transition">
          {t("cart.checkout")}
        </button>
      </div>
    </div>
  );
}

function EmptyCart() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-12 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-xl">
      <p className="text-gray-500 text-sm mb-3">{t("cart.empty")}</p>
      <Link to="/" className="text-blue-600 hover:underline text-sm font-medium">{t("cart.browse_products")}</Link>
    </div>
  );
}