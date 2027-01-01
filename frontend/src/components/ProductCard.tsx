import type { Product } from "../pages/customer/Dashboard";
import { useProductCardState } from "../hooks/useProductCardState";
import { ImageOff, Star, Check, Loader2, Zap, Clock, Truck } from "lucide-react";

export default function ProductCard({
  product,
  onClick,
}: {
  product: Product;
  onClick: () => void;
}) {
  const {
    added, loading, buying, err, timeLeft,
    isComingSoon, isLowStock, canBuy, stock,
    hasLiveDiscount, live, effectivePrice, strikePrice,
    onAdd, onBuyNow, t,
  } = useProductCardState(product);

  const rating = product.average_rating;

  const cardClasses = hasLiveDiscount
    ? "border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.3)] ring-1 ring-red-500 bg-white dark:bg-gray-900"
    : "border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:shadow-lg";

  return (
    <div
      onClick={onClick}
      className={`group cursor-pointer rounded-xl border overflow-hidden transition-all duration-300 flex flex-col h-fit relative ${cardClasses}`}
    >
      {/* IMAGE */}
      <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden relative shrink-0">
        {product.primary_image ? (
          <img
            src={product.primary_image}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400">
            <ImageOff className="w-9 h-9" />
          </div>
        )}

        {hasLiveDiscount && (
          <div className="absolute top-0 right-0 bg-red-600 text-white font-black px-2 py-1 rounded-bl-lg shadow-md z-10 flex flex-col items-center">
            <span className="text-sm leading-none">
              -{Math.round(Number(live!.percent_off))}%
            </span>
            <span className="text-[8px] uppercase tracking-wider leading-none mt-0.5 animate-pulse">
              Sale
            </span>
          </div>
        )}

        {isComingSoon && (
          <span className="absolute top-1.5 left-1.5 bg-amber-500 text-white text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded shadow">
            {t("product.coming_soon")}
          </span>
        )}

        {isLowStock && !isComingSoon && (
          <span className="absolute top-1.5 left-1.5 bg-orange-500 text-white text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded shadow">
            {t("product.only_left", { count: stock })}
          </span>
        )}

        {hasLiveDiscount && timeLeft && (
          <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg">
            <Clock className="w-3 h-3 animate-pulse" /> {timeLeft}
          </span>
        )}
      </div>

      {/* CONTENT */}
      <div className="p-2.5 sm:p-3 flex flex-col flex-1 gap-1">
        <p className="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 truncate leading-tight">
          {product.category || "Uncategorized"}
        </p>

        <h3
          className={`font-medium text-[12px] sm:text-[13px] leading-tight line-clamp-1 ${
            hasLiveDiscount ? "text-red-700 dark:text-red-400" : ""
          }`}
        >
          {product.name}
        </h3>

        <div className="flex items-center gap-1">
          <Stars value={rating.average} />
          <span className="text-[10px] text-gray-500">({rating.count})</span>
        </div>

        <div className="flex items-baseline gap-1.5 flex-wrap mt-0.5">
          <span
            className={`font-bold text-[13px] sm:text-sm ${
              hasLiveDiscount ? "text-red-600" : "text-blue-600"
            }`}
          >
            {effectivePrice.toFixed(2)}{" "}
            <span className="text-[10px]">{t("common.etb")}</span>
          </span>
          {strikePrice && strikePrice > effectivePrice && (
            <span className="text-[10px] line-through text-gray-400">
              {strikePrice.toFixed(2)}
            </span>
          )}
        </div>

        <span
          className="flex items-center gap-1 text-[10px] text-gray-400 leading-none"
          title={t("cart.shipfeedetail")}
        >
          <Truck className="w-3 h-3 shrink-0" /> + {t("cart.shipfee")}
        </span>

        <div className="flex items-center gap-1.5 mt-auto pt-1.5">
          <button
            onClick={onBuyNow}
            disabled={!canBuy || buying || loading}
            className={
              "flex-1 text-[11px] sm:text-xs px-2 py-1.5 rounded-md font-semibold transition flex items-center justify-center gap-1 shadow-sm " +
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
              "flex-1 text-[11px] sm:text-xs px-2 py-1.5 rounded-md font-medium transition flex items-center justify-center gap-1 shadow-sm " +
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

        {err && <p className="text-[10px] text-red-500">{err}</p>}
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