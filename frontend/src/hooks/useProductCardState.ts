import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "./useCart";
import { useAuth } from "../context/AuthContext";
import { useTranslation } from "react-i18next";
import api from "../api/axios";
import type { Product } from "../pages/customer/Dashboard";

export function useProductCardState(product: Product) {
  const { add } = useCart();
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [buying, setBuying] = useState(false);
  const [err, setErr] = useState("");
  const [timeLeft, setTimeLeft] = useState("");

  // ----- stock -----
  const availability = product.availability ?? {
    state: "out" as const,
    stock: 0,
    reorder_level: 0,
    can_buy: false,
  };
  const imageStocks =
    product.images?.map((image: { stock: any }) => Number(image.stock ?? 0)) ?? [];
  const imageStock = imageStocks.length > 0 ? Math.max(...imageStocks) : 0;
  const availabilityStock = Number(availability.stock ?? 0);
  const stock = imageStocks.length > 0 ? imageStock : availabilityStock;
  const reorderLevel = Number(availability.reorder_level ?? 0);
  const isComingSoon = stock === 0;
  const isLowStock = stock > 0 && stock <= reorderLevel;
  const canBuy = stock > 0;

  // ----- price -----
  const live = product.live_discount ?? null;
  const hasLiveDiscount = !!live;
  const basePrice = Number(product.current_price);
  const effectivePrice = hasLiveDiscount ? Number(live!.discounted_price) : basePrice;
  const strikePrice = hasLiveDiscount
    ? basePrice
    : product.discount_price
    ? Number(product.price)
    : null;

  // ----- timer -----
  useEffect(() => {
    if (!live?.ends_at) return;
    const updateTimer = () => {
      const ms = new Date(live.ends_at).getTime() - Date.now();
      if (ms <= 0) {
        setTimeLeft("Expired");
        return;
      }
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      if (h >= 24) setTimeLeft(`${Math.floor(h / 24)}d ${h % 24}h`);
      else
        setTimeLeft(
          `${h.toString().padStart(2, "0")}:${m
            .toString()
            .padStart(2, "0")}:${s.toString().padStart(2, "0")}`
        );
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [live?.ends_at]);

  const getPrimaryImageId = () => {
    if (product.images && product.images.length > 0) return product.images[0].id;
    return undefined;
  };

  // ----- add to cart -----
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
            price: Math.round(effectivePrice * 100),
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

  // ----- buy now -----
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
            price: Math.round(effectivePrice * 100),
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

  return {
    // state
    added, loading, buying, err, timeLeft,
    // derived
    stock, reorderLevel, isComingSoon, isLowStock, canBuy,
    live, hasLiveDiscount, basePrice, effectivePrice, strikePrice,
    // actions
    onAdd, onBuyNow,
    // i18n
    t,
  };
}