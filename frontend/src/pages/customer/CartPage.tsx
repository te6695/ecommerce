import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../hooks/useCart";

type CartItem = {
  id: string;
  product_id: string;
  product_slug: string;
  product_name: string;
  unit_price: string;
  image: string | null;
  quantity: number;
  subtotal: string;
  stock: number;               // ← NEW: from serializer (see backend fix below)
};

/** Format a currency amount (in ETB units) to 2 decimals. */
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
      setErr("Could not load cart.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const syncAndLoad = async () => {
      if (!isLoggedIn) {
        setLoading(false);
        return;
      }

      if (guestCart.items.length > 0) {
        try {
          const mergePayload = guestCart.items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
          }));
          await api.post("/store/cart/", { items: mergePayload });
          guestCart.clear();
        } catch (err) {
          console.error("Failed to merge guest cart", err);
        }
      }
      load();
    };
    syncAndLoad();
    // eslint-disable-next-line
  }, [isLoggedIn]);

  const showError = (msg: string) => {
    setErr(msg);
    setTimeout(() => setErr(""), 2500);
  };

  // ----- Guest view -----
  if (!isLoggedIn) {
    const g = guestCart.items;
    const gTotal = guestCart.total / 100;      // ← cents → ETB

    return (
      <div className="p-8 max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold mb-6">{t("cart.title")}</h1>
        {err && <p className="text-sm text-red-600 mb-4">{err}</p>}

        {g.length === 0 ? (
          <EmptyCart />
        ) : (
          <>
            <div className="space-y-3 mb-6">
              {g.map((it) => {
                const maxStock = it.stock ?? Infinity;
                const unitPrice = it.price / 100;              // cents → ETB
                const lineTotal = (it.price * it.quantity) / 100;

                return (
                  <div
                    key={it.productId}
                    className="flex items-center gap-4 p-3 border rounded-lg bg-white dark:bg-gray-900 dark:border-gray-800"
                  >
                    <img
                      src={it.image || ""}
                      alt={it.name}
                      className="w-16 h-16 object-cover rounded bg-gray-100 dark:bg-gray-800"
                    />
                    <div className="flex-1">
                      <Link
                        to={`/product/${it.slug}`}
                        className="font-medium hover:text-blue-600"
                      >
                        {it.name}
                      </Link>
                      <p className="text-sm text-gray-500">
                        {fmt(unitPrice)} ETB {t("cart.each")}
                      </p>
                      {Number.isFinite(maxStock) && it.quantity >= maxStock && (
                        <p className="text-xs text-amber-600">
                          Max stock reached ({maxStock})
                        </p>
                      )}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={Number.isFinite(maxStock) ? maxStock : undefined}
                      value={it.quantity}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (!Number.isFinite(next) || next < 1) return;
                        if (Number.isFinite(maxStock) && next > maxStock) {
                          showError(`Only ${maxStock} available in stock.`);
                          guestCart.setQty(it.productId, maxStock);
                          return;
                        }
                        guestCart.setQty(it.productId, next);
                      }}
                      className="w-16 border rounded px-2 py-1 text-right dark:bg-gray-800 dark:border-gray-700"
                    />
                    <div className="w-24 text-right font-semibold">
                      {fmt(lineTotal)} ETB
                    </div>
                    <button
                      onClick={() => guestCart.remove(it.productId)}
                      className="text-red-600 hover:underline text-sm"
                    >
                      {t("cart.remove")}
                    </button>
                  </div>
                );
              })}
            </div>

            <Summary
              total={gTotal}
              onCheckout={() => navigate("/?auth=login")}
            />
          </>
        )}
      </div>
    );
  }

  // ----- Logged-in view -----
  return (
    <div className="p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">{t("cart.title")}</h1>
      {err && <p className="text-sm text-red-600 mb-4">{err}</p>}

      {loading ? (
        <p className="text-gray-500">{t("cart.loading")}</p>
      ) : items.length === 0 ? (
        <EmptyCart />
      ) : (
        <>
          <div className="space-y-3 mb-6">
            {items.map((it) => {
              const maxStock = it.stock ?? Infinity;
              return (
                <div
                  key={it.id}
                  className="flex items-center gap-4 p-3 border rounded-lg bg-white dark:bg-gray-900 dark:border-gray-800"
                >
                  <img
                    src={it.image || ""}
                    alt={it.product_name}
                    className="w-16 h-16 object-cover rounded bg-gray-100 dark:bg-gray-800"
                  />
                  <div className="flex-1">
                    <Link
                      to={`/product/${it.product_slug}`}
                      className="font-medium hover:text-blue-600"
                    >
                      {it.product_name}
                    </Link>
                    <p className="text-sm text-gray-500">
                      {fmt(it.unit_price)} ETB {t("cart.each")}
                    </p>
                    {Number.isFinite(maxStock) && it.quantity >= maxStock && (
                      <p className="text-xs text-amber-600">
                        Max stock reached ({maxStock})
                      </p>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={Number.isFinite(maxStock) ? maxStock : undefined}
                    value={it.quantity}
                    onChange={async (e) => {
                      const q = Number(e.target.value);
                      if (!Number.isFinite(q) || q < 1) return;
                      if (Number.isFinite(maxStock) && q > maxStock) {
                        showError(`Only ${maxStock} available in stock.`);
                        return;
                      }
                      try {
                        await api.patch(`/store/cart/item/${it.id}/`, {
                          quantity: q,
                        });
                        load();
                      } catch (e: any) {
                        showError(
                          e?.response?.data?.error || "Could not update quantity."
                        );
                      }
                    }}
                    className="w-16 border rounded px-2 py-1 text-right dark:bg-gray-800 dark:border-gray-700"
                  />
                  <div className="w-24 text-right font-semibold">
                    {fmt(it.subtotal)} ETB
                  </div>
                  <button
                    onClick={async () => {
                      await api.delete(`/store/cart/item/${it.id}/`);
                      load();
                    }}
                    className="text-red-600 hover:underline text-sm"
                  >
                    {t("cart.remove")}
                  </button>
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

function Summary({
  total,
  onCheckout,
}: {
  total: number;
  onCheckout: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="border-t pt-6 flex justify-between items-center">
      <span className="text-lg">{t("cart.total")}</span>
      <div className="text-right">
        <div className="text-2xl font-bold mb-2">{total.toFixed(2)} ETB</div>
        <button
          onClick={onCheckout}
          className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
        >
          {t("cart.checkout")}
        </button>
      </div>
    </div>
  );
}

function EmptyCart() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-16">
      <p className="text-gray-500 mb-4">{t("cart.empty")}</p>
      <Link to="/" className="text-blue-600 hover:underline font-medium">
        {t("cart.browse_products")}
      </Link>
    </div>
  );
}