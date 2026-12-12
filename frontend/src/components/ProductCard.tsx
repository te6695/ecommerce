import { useState, useEffect } from "react";
import type { Product } from "../pages/customer/Dashboard";
import { useCart } from "../hooks/useCart";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import api from "../api/axios";
import { ImageOff, Star, Check, Loader2, Zap, Clock, Truck } from "lucide-react";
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
  const [timeLeft, setTimeLeft] = useState("");

  const availability = product.availability ?? { state: "out" as const, stock: 0, reorder_level: 0, can_buy: false };
  const imageStocks = product.images?.map((image: { stock: any }) => Number(image.stock ?? 0)) ?? [];
  const imageStock = imageStocks.length > 0 ? Math.max(...imageStocks) : 0;
  const availabilityStock = Number(availability.stock ?? 0);
  const stock = imageStocks.length > 0 ? imageStock : availabilityStock;
  const reorderLevel = Number(availability.reorder_level ?? 0);

  const isComingSoon = stock === 0;
  const isLowStock = stock > 0 && stock <= reorderLevel;
  const canBuy = stock > 0;

  const live = product.live_discount ?? null;
  const hasLiveDiscount = !!live;
  const basePrice = Number(product.current_price);
  const effectivePrice = hasLiveDiscount ? Number(live!.discounted_price) : basePrice;
  
  const strikePrice = hasLiveDiscount
    ? basePrice
    : product.discount_price
    ? Number(product.price)
    : null;

  useEffect(() => {
    if (!live?.ends_at) return;
    const updateTimer = () => {
      const ms = new Date(live.ends_at).getTime() - Date.now();
      if (ms <= 0) { setTimeLeft("Expired"); return; }
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      if (h >= 24) setTimeLeft(`${Math.floor(h / 24)}d ${h % 24}h`);
      else setTimeLeft(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`);
    };
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [live?.ends_at]);

  const getPrimaryImageId = () => {
    if (product.images && product.images.length > 0) return product.images[0].id;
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
        await api.post("/store/cart/add/", { product: product.id, quantity: 1 });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Math.round(effectivePrice * 100), // Uses discounted price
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
      setErr(err?.response?.data?.error || t("product.could_not_add"));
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
        await api.post("/store/cart/add/", { product: product.id, quantity: 1 });
        window.dispatchEvent(new Event("cart-updated"));
        navigate("/checkout");
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name,
            price: Math.round(effectivePrice * 100), // Uses discounted price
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
        sessionStorage.setItem("buy_now_guest", "true");
        navigate("/checkout");
      }
    } catch (err: any) {
      setErr(err?.response?.data?.error || t("product.could_not_buy"));
      setTimeout(() => setErr(""), 2000);
    } finally {
      setBuying(false);
    }
  };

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
            <ImageOff className="w-8 h-8" />
          </div>
        )}

        {/* BIG FLASHY DISCOUNT BADGE */}
        {hasLiveDiscount && (
          <div className="absolute top-0 right-0 bg-red-600 text-white font-black px-2 py-1 rounded-bl-lg shadow-md z-10 flex flex-col items-center">
            <span className="text-sm leading-none">-{Math.round(Number(live!.percent_off))}%</span>
            <span className="text-[8px] uppercase tracking-wider mt-0.5 animate-pulse">Sale</span>
          </div>
        )}

        {isComingSoon && (
          <span className="absolute top-2 left-2 bg-amber-500 text-white text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded shadow">
            {t("product.coming_soon")}
          </span>
        )}

        {isLowStock && !isComingSoon && (
          <span className="absolute top-2 left-2 bg-orange-500 text-white text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded shadow">
            {t("product.only_left", { count: stock })}
          </span>
        )}

        {/* TIMER OVERLAY */}
        {hasLiveDiscount && timeLeft && (
          <span className="absolute bottom-2 left-2 flex items-center gap-1 bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg">
            <Clock className="w-3 h-3 animate-pulse" /> {timeLeft}
          </span>
        )}
      </div>

      {/* CONTENT */}
      <div className="p-2.5 flex flex-col flex-1">
        <p className="text-[9px] text-gray-500 dark:text-gray-400 truncate">
          {product.category || "Uncategorized"}
        </p>

        <h3 className={`font-medium text-[11px] line-clamp-1 mt-0.5 ${hasLiveDiscount ? 'text-red-700 dark:text-red-400' : ''}`}>
          {product.name}
        </h3>

        <div className="flex items-center gap-1 mt-0.5">
          <Stars value={rating.average} />
          <span className="text-[9px] text-gray-500">({rating.count})</span>
        </div>

        {/* PRICE + BUTTONS */}
        <div className="flex items-center justify-between gap-1 mt-auto pt-2">
          <div className="min-w-0 flex flex-col">
            <span className={`font-bold text-[12px] ${hasLiveDiscount ? "text-red-600" : "text-blue-600"}`}>
              {effectivePrice.toFixed(2)} <span className="text-[9px]">{t("common.etb")}</span>
            </span>
            {/* Shipping Tooltip Notice */}
            <span className="flex items-center gap-0.5 text-[8px] text-gray-400 mt-0.5" title={t("cart.shipfeedetail")}>
              <Truck className="w-2.5 h-2.5" /> + {t("cart.shipfee")}
            </span>
            {strikePrice && strikePrice > effectivePrice && (
              <span className="text-[9px] line-through text-gray-400">
                {strikePrice.toFixed(2)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onBuyNow}
              disabled={!canBuy || buying || loading}
              className={
                "text-[9px] px-1.5 py-1 rounded-md font-semibold transition flex items-center gap-0.5 shadow-sm " +
                (isComingSoon
                  ? "bg-gray-200 dark:bg-gray-800 text-gray-400 cursor-not-allowed"
                  : "bg-emerald-600 text-white hover:bg-emerald-700")
              }
              title={isComingSoon ? t("product.coming_soon") : t("product.buy")}
            >
              {buying ? <Loader2 className="w-3 h-3 animate-spin" /> : <><Zap className="w-3 h-3" /> {t("product.buy")}</>}
            </button>

            <button
              onClick={onAdd}
              disabled={!canBuy || added || loading || buying}
              className={
                "text-[9px] px-1.5 py-1 rounded-md font-medium transition flex items-center gap-0.5 shadow-sm " +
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
        {err && <p className="text-[9px] text-red-500 mt-1">{err}</p>}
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