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

  const availability = product.availability ?? {
    state: "out" as const,
    stock: 0,
    reorder_level: 0,
    can_buy: false,
  };

  const imageStocks =
    product.images?.map((image: { stock: any; }) => Number(image.stock ?? 0)) ?? [];

  const imageStock =
    imageStocks.length > 0
      ? Math.max(...imageStocks)
      : 0;

  const availabilityStock = Number(
    availability.stock ?? 0
  );

  const stock =
    imageStocks.length > 0
      ? imageStock
      : availabilityStock;

  const reorderLevel = Number(
    availability.reorder_level ?? 0
  );

  // ONLY zero stock means unavailable.
  const isComingSoon = stock === 0;

  // Low stock is only a visual indication.
  const isLowStock =
    stock > 0 && stock <= reorderLevel;

  const canBuy = stock > 0;

  const getPrimaryImageId = () => {
    if (product.images && product.images.length > 0) {
      return product.images[0].id;
    }

    return undefined;
  };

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
            price: Math.round(
              Number(product.current_price) * 100
            ),
            image: product.primary_image,
            imageId: getPrimaryImageId(),
            stock: stock,
          },
          1
        );

        if (addedQty === 0) {
          setErr(t("product.max_stock_cart"));
          setTimeout(() => setErr(""), 2000);
          return;
        }
      }

      setAdded(true);
      setTimeout(() => setAdded(false), 1200);
    } catch (err: any) {
      setErr(
        err?.response?.data?.error ||
          t("product.could_not_add")
      );

      setTimeout(() => setErr(""), 2000);
    } finally {
      setLoading(false);
    }
  };

  const onBuyNow = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!canBuy || buying || loading) return;

    setBuying(true);
    setErr("");

    try {
      if (user) {
        await api.post("/store/cart/add/", {
          product: product.id,
          quantity: 1,
        });

        window.dispatchEvent(new Event("cart-updated"));
        navigate("/checkout");
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Math.round(
              Number(product.current_price) * 100
            ),
            image: product.primary_image,
            imageId: getPrimaryImageId(),
            stock: stock,
          },
          1
        );

        if (addedQty === 0) {
          setErr(t("product.max_stock_cart"));
          setTimeout(() => setErr(""), 2000);
          return;
        }

        sessionStorage.setItem(
          "buy_now_guest",
          "true"
        );

        navigate("/checkout");
      }
    } catch (err: any) {
      setErr(
        err?.response?.data?.error ||
          t("product.could_not_buy")
      );

      setTimeout(() => setErr(""), 2000);
    } finally {
      setBuying(false);
    }
  };

  const rating = product.average_rating;

  return (
    <div
      onClick={onClick}
      className="group cursor-pointer rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:shadow-lg transition flex flex-col h-fit"
    >
      {/* IMAGE */}
      <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden relative shrink-0">
        {product.primary_image ? (
          <img
            src={product.primary_image}
            alt={product.name}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400">
            <ImageOff className="w-8 h-8" />
          </div>
        )}

        {/* STOCK 0 */}
        {isComingSoon && (
          <span className="absolute top-2 left-2 bg-amber-500 text-white text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded">
            {t("product.coming_soon")}
          </span>
        )}

        {/* LOW STOCK */}
        {isLowStock && (
          <span className="absolute top-2 left-2 bg-orange-500 text-white text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded">
            {t("product.only_left", {
              count: stock,
            })}
          </span>
        )}
      </div>

      {/* CONTENT */}
      <div className="p-2.5 flex flex-col">
        <p className="text-[9px] text-gray-500 dark:text-gray-400 truncate">
          {product.category || "Uncategorized"}
        </p>

        <h3 className="font-medium text-[11px] line-clamp-1 mt-0.5">
          {product.name}
        </h3>

        <div className="flex items-center gap-1 mt-0.5">
          <Stars value={rating.average} />

          <span className="text-[9px] text-gray-500">
            ({rating.count})
          </span>
        </div>

        {/* PRICE + BUTTONS */}
        <div className="flex items-center justify-between gap-1 mt-2">
          <div className="min-w-0">
            {product.discount_price ? (
              <>
                <span className="font-bold text-blue-600 text-[11px]">
                  {Number(
                    product.current_price
                  ).toFixed(2)}{" "}
                  {t("common.etb")}
                </span>

                <span className="text-[9px] line-through text-gray-400 ml-1">
                  {Number(product.price).toFixed(2)}
                </span>
              </>
            ) : (
              <span className="font-bold text-blue-600 text-[11px]">
                {Number(
                  product.current_price
                ).toFixed(2)}{" "}
                {t("common.etb")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* BUY */}
            <button
              onClick={onBuyNow}
              disabled={
                !canBuy ||
                buying ||
                loading
              }
              className={
                "text-[9px] px-1.5 py-1 rounded-md font-semibold transition flex items-center gap-0.5 " +
                (isComingSoon
                  ? "bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed"
                  : "bg-emerald-600 text-white hover:bg-emerald-700")
              }
              title={
                isComingSoon
                  ? t("product.coming_soon")
                  : t("product.buy")
              }
            >
              {buying ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <>
                  <Zap className="w-3 h-3" />

                  {isComingSoon
                    ? t("product.coming_soon")
                    : t("product.buy")}
                </>
              )}
            </button>

            {/* ADD */}
            <button
              onClick={onAdd}
              disabled={
                !canBuy ||
                added ||
                loading ||
                buying
              }
              className={
                "text-[9px] px-1.5 py-1 rounded-md font-medium transition flex items-center gap-0.5 " +
                (isComingSoon
                  ? "bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed"
                  : added
                  ? "bg-green-600 text-white"
                  : "bg-blue-600 text-white hover:bg-blue-700")
              }
            >
              {isComingSoon ? (
                t("product.coming_soon")
              ) : added ? (
                <Check className="w-3 h-3" />
              ) : loading ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                t("product.add")
              )}
            </button>
          </div>
        </div>

        {err && (
          <p className="text-[9px] text-red-500 mt-1">
            {err}
          </p>
        )}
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
          className={`w-2.5 h-2.5 ${
            n <= roundedValue
              ? "text-amber-400 fill-amber-400"
              : "text-gray-300 dark:text-gray-700"
          }`}
        />
      ))}
    </div>
  );
}