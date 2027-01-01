import { useNavigate } from "react-router-dom";
import type { Product } from "../pages/customer/Dashboard";
import { useProductCardState } from "../hooks/useProductCardState";
import { ImageOff, Star, Check, Loader2, Zap, Clock, Truck } from "lucide-react";

export default function RecommendationCard({
  product,
  onClick,
}: {
  product: Product;
  onClick?: () => void;
}) {
  const navigate = useNavigate();
  const {
    added, loading, buying, err, timeLeft,
    isComingSoon, isLowStock, canBuy, stock,
    hasLiveDiscount, live, effectivePrice, strikePrice,
    onAdd, onBuyNow, t,
  } = useProductCardState(product);

  const rating = product.average_rating;
  const go = onClick ?? (() => navigate(`/product/${product.slug}`));

  return (
    <div
      onClick={go}
      className={`group cursor-pointer rounded-lg border overflow-hidden transition-all duration-300 flex flex-col relative ${
        hasLiveDiscount
          ? "border-red-500 ring-1 ring-red-500 bg-white dark:bg-gray-900"
          : "border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:shadow-md"
      }`}
    >
      {/* IMAGE — 4:3 to save height */}
      <div className="aspect-[4/3] bg-gray-100 dark:bg-gray-800 overflow-hidden relative shrink-0">
        {product.primary_image ? (
          <img
            src={product.primary_image}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-400 ease-out"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400">
            <ImageOff className="w-8 h-8" />
          </div>
        )}

        {/* Discount pill with timer merged */}
        {hasLiveDiscount && (
          <span className="absolute top-1.5 right-1.5 bg-red-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded shadow flex items-center gap-1">
            -{Math.round(Number(live!.percent_off))}%
            {timeLeft && (
              <span className="flex items-center gap-0.5 font-bold">
                <Clock className="w-2.5 h-2.5 animate-pulse" />
                {timeLeft}
              </span>
            )}
          </span>
        )}

        {isComingSoon && (
          <span className="absolute top-1.5 left-1.5 bg-amber-500 text-white text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded shadow">
            {t("product.coming_soon")}
          </span>
        )}

        {isLowStock && !isComingSoon && (
          <span className="absolute top-1.5 left-1.5 bg-orange-500 text-white text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded shadow">
            {t("product.only_left", { count: stock })}
          </span>
        )}
      </div>

      {/* CONTENT */}
      <div className="p-2 flex flex-col gap-0.5 flex-1">
        <p className="text-[9px] text-gray-500 dark:text-gray-400 truncate leading-tight">
          {product.category || "Uncategorized"}
        </p>

        <h3
          className={`font-medium text-[12px] leading-tight line-clamp-1 ${
            hasLiveDiscount ? "text-red-700 dark:text-red-400" : ""
          }`}
        >
          {product.name}
        </h3>

        <div className="flex items-center gap-1">
          <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
          <span className="text-[10px] text-gray-500">
            {rating.average.toFixed(1)} ({rating.count})
          </span>
        </div>

        {/* PRICE + strike + ship inline */}
        <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5 mt-0.5 leading-none">
          <span
            className={`font-bold text-[13px] ${
              hasLiveDiscount ? "text-red-600" : "text-blue-600"
            }`}
          >
            {effectivePrice.toFixed(2)}{" "}
            <span className="text-[9px]">{t("common.etb")}</span>
          </span>
          {strikePrice && strikePrice > effectivePrice && (
            <span className="text-[10px] line-through text-gray-400">
              {strikePrice.toFixed(2)}
            </span>
          )}
          <span
            className="flex items-center gap-0.5 text-[9px] text-gray-400"
            title={t("cart.shipfeedetail")}
          >
            <Truck className="w-2.5 h-2.5 shrink-0" /> + {t("cart.shipfee")}
          </span>
        </div>

        {/* BUTTONS */}
        <div className="flex items-center gap-1 mt-auto pt-1.5">
          <button
            onClick={onBuyNow}
            disabled={!canBuy || buying || loading}
            className={
              "flex-1 text-[10px] px-1.5 py-1 rounded-md font-semibold transition flex items-center justify-center gap-0.5 " +
              (isComingSoon
                ? "bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed"
                : "bg-emerald-600 text-white hover:bg-emerald-700")
            }
            title={isComingSoon ? t("product.coming_soon") : t("product.buy")}
          >
            {buying ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <>
                <Zap className="w-3 h-3" /> {t("product.buy")}
              </>
            )}
          </button>

          <button
            onClick={onAdd}
            disabled={!canBuy || added || loading || buying}
            className={
              "flex-1 text-[10px] px-1.5 py-1 rounded-md font-medium transition flex items-center justify-center gap-0.5 " +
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

        {err && <p className="text-[9px] text-red-500">{err}</p>}
      </div>
    </div>
  );
}