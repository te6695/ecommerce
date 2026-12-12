import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../hooks/useCart";
import { Image as ImageIcon, Minus, Plus, Trash2, Truck, ShieldCheck } from "lucide-react";

type CartItem = { 
  id: string; 
  product_id: string; 
  product_slug: string; 
  product_name: string; 
  brand: string; // Added
  unit_price: string; 
  image_url: string | null; 
  image_id: string | null;
  color: string;
  size: string;
  quantity: number; 
  subtotal: string; 
  stock: number; 
  availability_state?: string; // Added
};

function fmt(amount: number | string): string {
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  return (isNaN(n) ? 0 : n).toFixed(2);
}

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
          window.dispatchEvent(new Event("cart-updated"));
        } catch (err) {
          console.error("Failed to merge guest cart", err);
        }
      }
      load();
    };
    syncAndLoad();
  }, [isLoggedIn]);

  const showError = (msg: string) => { setErr(msg); setTimeout(() => setErr(""), 3000); };

  // --- UPDATE QUANTITY (PATCH) ---
  const handleQuantityChange = async (id: string, newQty: number, maxStock: number) => {
    if (!Number.isFinite(newQty) || newQty < 1) return;
    if (newQty > maxStock) {
      showError(`${t("common.max_stock")}: ${maxStock}`);
      return;
    }

    const previousItems = [...items];
    
    // Optimistic update
    setItems(prev => prev.map(p => p.id === id ? { 
      ...p, 
      quantity: newQty,
      subtotal: (Number(p.unit_price) * newQty).toFixed(2)
    } : p));

    try {
      const { data } = await api.patch(`/store/cart/item/${id}/`, { quantity: newQty });
      if (data?.items) {
        setItems(data.items);
        setTotal(Number(data.total));
      }
      window.dispatchEvent(new Event("cart-updated"));
    } catch (e: any) {
      setItems(previousItems);
      showError(e?.response?.data?.error || t("common.failed_to_update"));
    }
  };

  // --- DELETE ITEM (DELETE) ---
  const handleDelete = async (id: string) => {
    const previousItems = [...items];
    setItems((prev) => prev.filter((i) => i.id !== id));
    
    try {
      const { data } = await api.delete(`/store/cart/item/${id}/`);
      if (data?.items) {
        setItems(data.items);
        setTotal(Number(data.total));
      } else {
        await load();
      }
      window.dispatchEvent(new Event("cart-updated"));
    } catch (e: any) {
      setItems(previousItems);
      showError(e?.response?.data?.error || "Failed to remove item");
    }
  };

  // ==========================================
  // GUEST CART VIEW
  // ==========================================
  if (!isLoggedIn) {
    const g = guestCart.items;
    const gTotal = guestCart.total / 100;

    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white">{t("cart.title", "Shopping Cart")}</h1>
        {err && <div className="text-sm text-red-600 bg-red-50 p-3 rounded-lg mb-4">{err}</div>}
        
        {g.length === 0 ? <EmptyCart /> : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-4">
              {g.map((it) => {
                const maxStock = it.stock ?? Infinity;
                return (
                  <div key={`${it.productId}-${it.imageId}`} className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900 shadow-sm">
                    <div className="w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                      {it.image ? (
                        <img src={it.image} alt={it.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-400">
                          <ImageIcon className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <Link to={`/product/${it.slug}`} className="font-semibold text-sm text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 line-clamp-2">
                        {it.name}
                      </Link>
                      <p className="text-xs text-gray-500 mt-1">{fmt(it.price / 100)} {t("common.etb")}</p>
                    </div>

                    <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                      <div className="flex items-center border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800">
                        <button 
                          onClick={() => guestCart.setQty(it.productId, Math.max(1, it.quantity - 1))}
                          disabled={it.quantity <= 1}
                          className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-l-lg disabled:opacity-40 transition"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-8 text-center text-sm font-medium">{it.quantity}</span>
                        <button 
                          onClick={() => {
                            const next = it.quantity + 1;
                            if (next > maxStock) { showError(`${t("common.max_stock")}: ${maxStock}`); return; }
                            guestCart.setQty(it.productId, next);
                          }}
                          disabled={it.quantity >= maxStock}
                          className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-r-lg disabled:opacity-40 transition"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      
                      <div className="w-20 text-right font-bold text-sm text-gray-900 dark:text-gray-100">
                        {fmt((it.price * it.quantity) / 100)} <span className="text-xs font-normal text-gray-500">{t("common.etb")}</span>
                      </div>
                      
                      <button 
                        onClick={() => guestCart.remove(it.productId)} 
                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition"
                        title="Remove item"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="lg:col-span-1">
              <Summary total={gTotal} onCheckout={() => navigate("/checkout")} />
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // LOGGED IN CART VIEW
  // ==========================================
  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold mb-6 text-gray-900 dark:text-white">{t("cart.title", "Shopping Cart")}</h1>
      {err && <div className="text-sm text-red-600 bg-red-50 p-3 rounded-lg mb-4">{err}</div>}
      
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map(i => <div key={i} className="h-28 bg-gray-100 dark:bg-gray-800 animate-pulse rounded-xl" />)}
        </div>
      ) : items.length === 0 ? <EmptyCart /> : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-4">
            {items.map((it) => {
              const maxStock = it.stock ?? Infinity;
              const isLowStock = maxStock > 0 && maxStock <= 5;
              
              return (
                <div key={it.id} className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 border border-gray-200 dark:border-gray-800 rounded-xl bg-white dark:bg-gray-900 shadow-sm">
                  {/* Image */}
                  <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                    {it.image_url ? (
                      <img src={it.image_url} alt={it.product_name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400">
                        <ImageIcon className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  
                  {/* Details */}
                  <div className="flex-1 min-w-0">
                    <Link to={`/product/${it.product_slug}`} className="font-semibold text-sm sm:text-base text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 line-clamp-2">
                      {it.product_name}
                    </Link>
                    
                    {/* Meta Data */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                      {it.brand && <span className="font-medium text-gray-700 dark:text-gray-300">{it.brand}</span>}
                      {it.color && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-300"></span>{it.color}</span>}
                      {it.size && <span className="bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded text-[10px] font-medium uppercase">{it.size}</span>}
                    </div>

                    {/* Stock Status */}
                    <p className={`text-[11px] mt-1.5 font-medium ${isLowStock ? "text-orange-500" : "text-green-600"}`}>
                      {isLowStock ? `${t("product.only_left", { count: maxStock })}` : t("product.in_stock")}
                    </p>
                  </div>
                  
                  {/* Actions */}
                  <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end mt-3 sm:mt-0">
                    {/* Quantity */}
                    <div className="flex items-center border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800">
                      <button 
                        onClick={() => handleQuantityChange(it.id, it.quantity - 1, maxStock)}
                        disabled={it.quantity <= 1}
                        className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-l-lg disabled:opacity-40 transition"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-medium">{it.quantity}</span>
                      <button 
                        onClick={() => handleQuantityChange(it.id, it.quantity + 1, maxStock)}
                        disabled={it.quantity >= maxStock}
                        className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-r-lg disabled:opacity-40 transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    
                    {/* Price */}
                    <div className="w-24 text-right">
                      <p className="font-bold text-sm text-gray-900 dark:text-gray-100">
                        {fmt(it.subtotal)} <span className="text-[10px] font-normal text-gray-500">{t("common.etb")}</span>
                      </p>
                      {it.quantity > 1 && (
                        <p className="text-[10px] text-gray-400 mt-0.5">{fmt(it.unit_price)} each</p>
                      )}
                    </div>
                    
                    {/* Delete */}
                    <button 
                      onClick={() => handleDelete(it.id)} 
                      className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition"
                      title="Remove item"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          
          {/* Order Summary Sidebar */}
          <div className="lg:col-span-1">
            <Summary total={total} onCheckout={() => navigate("/checkout")} />
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// SUMMARY COMPONENT
// ==========================================
function Summary({ total, onCheckout }: { total: number; onCheckout: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-xl p-6 sticky top-24 shadow-sm">
      <h2 className="text-lg font-bold mb-4 text-gray-900 dark:text-white">{t("cart.summary")}</h2>
      
      <div className="space-y-3 text-sm mb-6">
        <div className="flex justify-between text-gray-600 dark:text-gray-400">
          <span>{t("cart.subtotal")}</span>
          <span className="font-medium text-gray-900 dark:text-gray-100">{total.toFixed(2)} {t("common.etb")}</span>
        </div>
        
        <div className="flex justify-between text-gray-600 dark:text-gray-400">
          <span>{t("cart.shipfee")}</span>
          <span className="text-xs italic text-gray-500">{t("cart.calculated_at_checkout")}</span>
        </div>
        
        <div className="border-t border-gray-200 dark:border-gray-700 pt-3 mt-3 flex justify-between items-center">
          <span className="text-base font-bold text-gray-900 dark:text-white">{t("cart.total", "Total")}</span>
          <div className="text-xl font-bold text-blue-600 dark:text-blue-400">
            {total.toFixed(2)} <span className="text-xs text-gray-500 font-normal">{t("common.etb")}</span>
          </div>
        </div>
      </div>

      <button 
        onClick={onCheckout} 
        className="w-full bg-blue-600 text-white py-3 rounded-lg text-sm font-bold hover:bg-blue-700 transition shadow-sm flex items-center justify-center gap-2"
      >
        <ShieldCheck className="w-4 h-4" />
        {t("cart.checkout", "Proceed to Checkout")}
      </button>
      
      <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-gray-500">
        <Truck className="w-3.5 h-3.5" />
        {t("cart.shipfeedetail")}
      </div>
    </div>
  );
}

function EmptyCart() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-16 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-xl">
      <div className="w-16 h-16 bg-gray-100 dark:bg-gray-800 rounded-full flex items-center justify-center mx-auto mb-4">
        <ImageIcon className="w-8 h-8 text-gray-400" />
      </div>
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">{t("cart.empty", "Your cart is empty")}</h3>
      <p className="text-gray-500 text-sm mb-6 max-w-sm mx-auto">{t("cart.empty_desc", "Looks like you haven't added anything to your cart yet.")}</p>
      <Link to="/" className="inline-flex items-center justify-center px-6 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition">
        {t("cart.browse_products", "Start Shopping")}
      </Link>
    </div>
  );
}