import { useState } from "react";
import type { Product } from "../pages/customer/HomePage";
import { useCart } from "../hooks/useCart";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import api from "../api/axios";
import { ImageOff, Star, Check, Loader2, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function ProductCard({
  product,
  onClick,
}: {
  product: Product;
  onClick: () => void;
}) {
  const { add } = useCart();
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [buying, setBuying] = useState(false);
  const [err, setErr] = useState("");

  // ---------- availability ----------
  const availability = product.availability ?? {
    state: "out" as const,
    stock: 0,
    reorder_level: 0,
    can_buy: false,
  };
  const stock = availability.stock;
  const isComingSoon = availability.state === "out";
  const isLowStock = availability.state === "low";
  const canBuy = availability.can_buy;

  // ---------- Add to Cart (kept as-is) ----------
  const onAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canBuy || added || loading || buying) return;
    setLoading(true);
    setErr("");

    try {
      if (user) {
        await api.post("/store/cart/add/", {
          product: product.id,
          quantity: 1,
        });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Math.round(Number(product.current_price) * 100),
            image: product.primary_image,
            stock: stock,
          },
          1
        );
        if (addedQty === 0) {
          setErr("Max stock in cart");
          setTimeout(() => setErr(""), 2000);
          return;
        }
      }
      setAdded(true);
      setTimeout(() => setAdded(false), 1200);
    } catch (err: any) {
      setErr(err?.response?.data?.error || "Could not add");
      setTimeout(() => setErr(""), 2000);
    } finally {
      setLoading(false);
    }
  };

  // ---------- Buy Now (exactly 1 unit, straight to checkout) ----------
  const onBuyNow = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canBuy || buying) return;
    setBuying(true);
    setErr("");

    try {
      if (user) {
        await api.post("/store/cart/add/", {
          product: product.id,
          quantity: 1,
        });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Math.round(Number(product.current_price) * 100),
            image: product.primary_image,
            stock: stock,
          },
          1
        );
        if (addedQty === 0) {
          setErr("Max stock in cart");
          setTimeout(() => setErr(""), 2000);
          return;
        }
      }
      navigate("/checkout");
    } catch (err: any) {
      setErr(err?.response?.data?.error || "Could not buy now");
      setTimeout(() => setErr(""), 2000);
    } finally {
      setBuying(false);
    }
  };

  const rating = product.average_rating;

  return (
    <div
      onClick={onClick}
      className="group cursor-pointer rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:shadow-lg transition"
    >
      {/* Compact image area */}
      <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden relative">
        {product.primary_image ? (
          <img
            src={product.primary_image}
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400">
            <ImageOff className="w-10 h-10" />
          </div>
        )}

        {isComingSoon && (
          <span className="absolute top-2 left-2 bg-amber-500 text-white text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded">
            Coming Soon
          </span>
        )}
        {isLowStock && (
          <span className="absolute top-2 left-2 bg-orange-500 text-white text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded">
            Only {stock} left
          </span>
        )}
      </div>

      {/* Compact details */}
      <div className="p-3">
        <p className="text-[10px] text-gray-500 dark:text-gray-400 mb-0.5 truncate">
          {product.category || "Uncategorized"}
        </p>
        <h3 className="font-medium text-xs line-clamp-1 mb-1">{product.name}</h3>

        <div className="flex items-center gap-1 mb-1.5">
          <Stars value={rating.average} />
          <span className="text-[10px] text-gray-500">({rating.count})</span>
        </div>

        <div className="flex items-center justify-between gap-1">
          <div className="min-w-0">
            {product.discount_price ? (
              <>
                <span className="font-bold text-blue-600 text-xs">
                  {Number(product.current_price).toFixed(2)} {t("common.etb")}
                </span>
                <span className="text-[10px] line-through text-gray-400 ml-1">
                  {Number(product.price).toFixed(2)}
                </span>
              </>
            ) : (
              <span className="font-bold text-blue-600 text-xs">
                {Number(product.current_price).toFixed(2)} {t("common.etb")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Buy Now — instant single-item checkout */}
            <button
              onClick={onBuyNow}
              disabled={!canBuy || buying || loading}
              className={
                "text-[10px] px-2 py-1 rounded-md font-semibold transition flex items-center gap-0.5 " +
                (!canBuy
                  ? "bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed"
                  : "bg-emerald-600 text-white hover:bg-emerald-700")
              }
              title="Buy now"
            >
              {buying ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <>
                  <Zap className="w-3 h-3" /> Buy
                </>
              )}
            </button>

            {/* Add to Cart — unchanged */}
            <button
              onClick={onAdd}
              disabled={!canBuy || added || loading || buying}
              className={
                "text-[10px] px-2 py-1 rounded-md font-medium transition flex items-center gap-0.5 " +
                (!canBuy
                  ? "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 cursor-not-allowed"
                  : added
                  ? "bg-green-600 text-white"
                  : "bg-blue-600 text-white hover:bg-blue-700")
              }
            >
              {!canBuy ? (
                "Soon"
              ) : added ? (
                <>
                  <Check className="w-3 h-3" />
                </>
              ) : loading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                "Add"
              )}
            </button>
          </div>
        </div>
        {err && <p className="text-[10px] text-red-500 mt-1">{err}</p>}
      </div>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  const roundedValue = Math.round(value);
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`w-3 h-3 ${
            n <= roundedValue
              ? "text-amber-400 fill-amber-400"
              : "text-gray-300 dark:text-gray-700"
          }`}
        />
      ))}
    </div>
  );
}