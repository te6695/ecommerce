import { useState } from "react";
import type { Product } from "../pages/customer/HomePage";
import { useCart } from "../hooks/useCart";
import { useAuth } from "../context/AuthContext";
import api from "../api/axios";
import { ImageOff, Star, Check, Loader2 } from "lucide-react";
import { t } from "i18next";

export default function ProductCard({
  product,
  onClick,
}: {
  product: Product;
  onClick: () => void;
}) {
  const { add } = useCart();
  const { user } = useAuth();
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(false);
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

  const onAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canBuy || added || loading) return;
    setLoading(true);
    setErr("");

    try {
      if (user) {
        await api.post("/store/cart/add/", {
          product: product.id,
          quantity: 1,
        });
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Math.round(Number(product.current_price) * 100), // cents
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
      // Backend may return { error: "Only N available in stock." }
      setErr(err?.response?.data?.error || "Could not add");
      setTimeout(() => setErr(""), 2000);
    } finally {
      setLoading(false);
    }
  };

  const rating = product.average_rating;

  return (
    <div
      onClick={onClick}
      className="group cursor-pointer rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:shadow-lg transition"
    >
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

      <div className="p-4">
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">
          {product.category || "Uncategorized"}
        </p>
        <h3 className="font-medium text-sm line-clamp-2 mb-2">{product.name}</h3>

        <div className="flex items-center gap-1 mb-3">
          <Stars value={rating.average} />
          <span className="text-xs text-gray-500">({rating.count})</span>
        </div>

        <div className="flex items-center justify-between">
          <div>
            {product.discount_price ? (
              <>
                <span className="font-bold text-blue-600">
                  {Number(product.current_price).toFixed(2)} {t("common.etb")}
                </span>
                <span className="text-xs line-through text-gray-400 ml-2">
                  {Number(product.price).toFixed(2)}
                </span>
              </>
            ) : (
              <span className="font-bold text-blue-600">
                {Number(product.current_price).toFixed(2)}{t("common.etb")}
              </span>
            )}
          </div>

          <button
            onClick={onAdd}
            disabled={!canBuy || added || loading}
            className={
              "text-xs px-3 py-1.5 rounded-lg font-medium transition flex items-center gap-1 " +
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
                <Check className="w-3 h-3" /> {t("product.added")}
              </>
            ) : loading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              "Add"
            )}
          </button>
        </div>
        {err && <p className="text-xs text-red-500 mt-2">{err}</p>}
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
          className={`w-3.5 h-3.5 ${
            n <= roundedValue
              ? "text-amber-400 fill-amber-400"
              : "text-gray-300 dark:text-gray-700"
          }`}
        />
      ))}
    </div>
  );
}