import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useCart } from "../../hooks/useCart";
import { useAuth } from "../../context/AuthContext";
import { ImageOff, Loader2, Play, X, ChevronLeft, ChevronRight } from "lucide-react";

type Review = {
  id: string; rating: number; comment: string; created_at: string;
  user_email: string; user_name: string;
};

type Variant = {
  id: string; color: string; color_hex: string; size: string; sku: string;
  price_override: string | null; stock: number; is_active: boolean;
};

type MediaItem = {
  id: string; media_type: "image" | "video"; url: string; alt_text: string;
  is_overlay: boolean; overlay_x: number; overlay_y: number;
  overlay_width: number; is_primary: boolean; order: number;
};

type ProductDetail = {
  id: string; name: string; slug: string; description: string;
  price: string; discount_price: string | null; current_price: string;
  brand: string; category: string | null;
  images: { id: string; image: string; alt_text: string; is_primary: boolean }[];
  primary_image: string | null;
  media: MediaItem[];
  variants: Variant[];
  average_rating: { average: number; count: number };
  availability: {
    state: "in" | "low" | "out"; stock: number; reorder_level: number; can_buy: boolean;
  };
  reviews?: Review[];
};

export default function ProductDetailPage() {
  const { t } = useTranslation();
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { add } = useCart();
  const { user } = useAuth();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [myRating, setMyRating] = useState(5);
  const [myComment, setMyComment] = useState("");
  const [reviewErr, setReviewErr] = useState("");
  const [addErr, setAddErr] = useState("");

  // selection state
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);

  const load = () => {
    setLoading(true);
    api.get(`/store/products/${slug}/`)
      .then(({ data }) => {
        setProduct(data);
        setReviews(data.reviews || []);

        // init selections
        const variants: Variant[] = data.variants || [];
        const colors = Array.from(new Set(variants.map(v => v.color).filter(Boolean)));
        const sizes = Array.from(new Set(variants.map(v => v.size).filter(Boolean)));
        setSelectedColor(colors[0] || "");
        setSelectedSize(sizes[0] || "");
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [slug]);

  // Group variants
  const colors = useMemo(() => {
    if (!product?.variants) return [];
    const map = new Map<string, string>();
    product.variants.forEach(v => {
      if (v.color) map.set(v.color, v.color_hex || "#cccccc");
    });
    return Array.from(map.entries()).map(([name, hex]) => ({ name, hex }));
  }, [product]);

  const sizes = useMemo(() => {
    if (!product?.variants) return [];
    return Array.from(new Set(
      product.variants
        .filter(v => !selectedColor || v.color === selectedColor)
        .map(v => v.size)
        .filter(Boolean)
    ));
  }, [product, selectedColor]);

  const selectedVariant = useMemo(() => {
    if (!product?.variants) return null;
    return product.variants.find(v =>
      (!selectedColor || v.color === selectedColor) &&
      (!selectedSize || v.size === selectedSize)
    ) || null;
  }, [product, selectedColor, selectedSize]);

  // Media gallery – images only for the strip
  const galleryImages = useMemo(() => {
    if (!product) return [];
    const fromMedia = (product.media || [])
      .filter(m => m.media_type === "image")
      .map(m => ({
        id: m.id, url: m.url, alt: m.alt_text, isOverlay: m.is_overlay,
        overlay_x: m.overlay_x, overlay_y: m.overlay_y, overlay_width: m.overlay_width,
      }));
    const fromImages = (product.images || []).map(i => ({
      id: i.id, url: i.image, alt: i.alt_text || product.name,
      isOverlay: false, overlay_x: 0, overlay_y: 0, overlay_width: 0,
    }));
    return [...fromMedia, ...fromImages];
  }, [product]);

  const videos = useMemo(() => {
    return (product?.media || []).filter(m => m.media_type === "video");
  }, [product]);

  if (loading) return <p className="p-6 text-sm text-gray-500">{t("product.loading")}</p>;
  if (!product) return <p className="p-6 text-sm text-gray-500">{t("product.not_found")}</p>;

  // Availability: variant takes precedence
  const baseAvail = product.availability ?? { state: "out", stock: 0, reorder_level: 0, can_buy: false };
  const variantStock = selectedVariant ? selectedVariant.stock : baseAvail.stock;
  const reorder = baseAvail.reorder_level;
  const isComingSoon = variantStock === 0;
  const isLowStock = variantStock > 0 && variantStock <= reorder;
  const canBuy = variantStock > 0;

  const displayPrice = selectedVariant?.price_override ?? product.current_price;

  const activeImg = galleryImages[activeMediaIdx];
  const overlayCandidates = galleryImages.filter(i => i.isOverlay);

  const onAdd = async () => {
    if (!canBuy || adding) return;
    if (qty > variantStock) {
      setAddErr(`Only ${variantStock} available in stock.`);
      setTimeout(() => setAddErr(""), 2500);
      return;
    }
    setAdding(true);
    setAddErr("");
    try {
      if (user) {
        await api.post("/store/cart/add/", {
          product: product.id,
          variant_id: selectedVariant?.id || null,
          quantity: Math.max(1, qty),
        });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add(
          {
            productId: product.id,
            slug: product.slug,
            name: product.name + (selectedVariant ? ` (${selectedVariant.color}${selectedVariant.size ? " / " + selectedVariant.size : ""})` : ""),
            price: Math.round(Number(displayPrice) * 100),
            image: product.primary_image,
            stock: variantStock,
          },
          Math.max(1, qty)
        );
        if (addedQty === 0) {
          setAddErr("Max stock in cart.");
          setTimeout(() => setAddErr(""), 2500);
          return;
        }
      }
      navigate("/cart");
    } catch (err: any) {
      setAddErr(err?.response?.data?.error || "Could not add to cart.");
      setTimeout(() => setAddErr(""), 2500);
    } finally {
      setAdding(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewErr("");
    try {
      await api.post(`/store/products/${slug}/reviews/`, {
        rating: myRating, comment: myComment,
      });
      setMyComment("");
      load();
    } catch (e: any) {
      setReviewErr(e.response?.data?.error || "Could not submit review.");
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-6">
      <button onClick={() => navigate(-1)} className="text-xs sm:text-sm text-gray-500 hover:text-blue-600 mb-3">
        ← {t("product.back")}
      </button>

      {/* Main Container Grid: Compact & Responsive */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start bg-white dark:bg-gray-900 rounded-xl p-3 sm:p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
        
        {/* ---------- GALLERY (Col Span 5) ---------- */}
        <div className="md:col-span-5 flex flex-col sm:flex-row gap-2.5">
          {/* Thumbnails list (vertical on desktop, horizontal/vertical handled nicely) */}
          <div className="flex sm:flex-col gap-1.5 overflow-x-auto sm:overflow-y-auto max-h-[400px] shrink-0 scrollbar-hide order-2 sm:order-1">
            {galleryImages.map((img, idx) => (
              <button
                key={img.id}
                onClick={() => { setActiveMediaIdx(idx); setShowVideo(false); }}
                className={`w-12 h-12 sm:w-14 sm:h-14 rounded-md overflow-hidden border transition shrink-0 ${
                  activeMediaIdx === idx && !showVideo ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200 dark:border-gray-700 hover:border-gray-400"
                }`}
              >
                <img src={img.url} alt={img.alt} className="w-full h-full object-cover" />
              </button>
            ))}
            {videos.map(v => (
              <button
                key={v.id}
                onClick={() => setShowVideo(true)}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-md overflow-hidden border border-gray-200 dark:border-gray-700 hover:border-gray-400 relative bg-black flex items-center justify-center shrink-0"
                title="Play video"
              >
                <Play className="w-5 h-5 text-white" />
              </button>
            ))}
          </div>

          {/* Main Viewer */}
          <div className="flex-1 order-1 sm:order-2">
            <div className="aspect-square rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-800 relative border border-gray-100 dark:border-gray-800">
              {showVideo && videos[0] ? (
                <video
                  src={videos[0].url}
                  controls
                  autoPlay
                  className="w-full h-full object-contain bg-black"
                />
              ) : activeImg ? (
                <>
                  <img src={activeImg.url} alt={activeImg.alt} className="w-full h-full object-cover" />
                  {/* overlay (back view) */}
                  {overlayCandidates.length > 0 && showOverlay && (
                    <div
                      className="absolute border border-white shadow-md rounded-md overflow-hidden cursor-pointer"
                      style={{
                        left: `${(activeImg.isOverlay ? overlayCandidates.find(o => o.id !== activeImg.id)?.overlay_x ?? 0.82 : activeImg.overlay_x ?? 0.82) * 100}%`,
                        top: `${(activeImg.isOverlay ? overlayCandidates.find(o => o.id !== activeImg.id)?.overlay_y ?? 0.08 : activeImg.overlay_y ?? 0.08) * 100}%`,
                        width: `${(activeImg.isOverlay ? overlayCandidates.find(o => o.id !== activeImg.id)?.overlay_width ?? 0.16 : activeImg.overlay_width ?? 0.16) * 100}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      onClick={() => {
                        const other = overlayCandidates.find(o => o.id !== activeImg.id);
                        if (other) {
                          const idx = galleryImages.findIndex(g => g.id === other.id);
                          if (idx >= 0) setActiveMediaIdx(idx);
                        }
                      }}
                      title="View other side"
                    >
                      <img
                        src={overlayCandidates.find(o => o.id !== activeImg.id)?.url}
                        alt="other view"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400">
                  <ImageOff className="w-10 h-10" />
                </div>
              )}

              {/* Nav arrows */}
              {galleryImages.length > 1 && !showVideo && (
                <>
                  <button
                    onClick={() => setActiveMediaIdx(i => (i - 1 + galleryImages.length) % galleryImages.length)}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 bg-white/80 hover:bg-white text-gray-800 rounded-full p-1 shadow-sm"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    onClick={() => setActiveMediaIdx(i => (i + 1) % galleryImages.length)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-white/80 hover:bg-white text-gray-800 rounded-full p-1 shadow-sm"
                  >
                    <ChevronRight size={16} />
                  </button>
                </>
              )}

              {isComingSoon && (
                <span className="absolute top-2 left-2 bg-amber-500 text-white text-[10px] font-semibold uppercase px-2 py-0.5 rounded">
                  {t("product.coming_soon")}
                </span>
              )}
              {isLowStock && (
                <span className="absolute top-2 left-2 bg-orange-500 text-white text-[10px] font-semibold uppercase px-2 py-0.5 rounded">
                  Only {variantStock} left
                </span>
              )}

              {overlayCandidates.length > 0 && (
                <button
                  onClick={() => setShowOverlay(s => !s)}
                  className="absolute bottom-2 right-2 bg-white/90 dark:bg-gray-800/90 text-[10px] px-2 py-0.5 rounded shadow-sm"
                >
                  {showOverlay ? "Hide back" : "Show back"}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ---------- INFO (Col Span 7) ---------- */}
        <div className="md:col-span-7 flex flex-col">
          <p className="text-[11px] uppercase tracking-wider text-gray-400 mb-0.5">{product.category || "General"}</p>
          <h6 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 mb-1.5">{product.name}</h6>

          <div className="flex items-center gap-2 mb-3">
            <Stars value={product.average_rating.average} />
            <span className="text-xs text-gray-500">
              {product.average_rating.average} ({product.average_rating.count} {t("product.reviews").toLowerCase()})
            </span>
          </div>

          <div className="text-2xl sm:text-3xl font-extrabold text-blue-600 mb-3 flex items-baseline gap-2">
            {Number(displayPrice).toFixed(2)} ETB
            {product.discount_price && !selectedVariant?.price_override && (
              <span className="text-sm font-normal line-through text-gray-400">
                {Number(product.price).toFixed(2)}
              </span>
            )}
          </div>

          <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mb-4 line-clamp-3">
            {product.description || t("product.no_description")}
          </p>

          {/* Colors Selection */}
          {colors.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-medium mb-1.5 text-gray-700 dark:text-gray-300">
                Color: <span className="text-gray-500">{selectedColor || "—"}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {colors.map(c => (
                  <button
                    key={c.name}
                    onClick={() => { setSelectedColor(c.name); setSelectedSize(""); }}
                    className={`relative w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 transition ${
                      selectedColor === c.name ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200 dark:border-gray-700"
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                  >
                    {selectedColor === c.name && (
                      <span className="absolute inset-0 flex items-center justify-center text-white text-xs drop-shadow">✓</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sizes Selection */}
          {sizes.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-medium mb-1.5 text-gray-700 dark:text-gray-300">
                Size: <span className="text-gray-500">{selectedSize || "—"}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sizes.map(s => {
                  const v = product.variants.find(v =>
                    (!selectedColor || v.color === selectedColor) && v.size === s
                  );
                  const out = !v || v.stock === 0;
                  return (
                    <button
                      key={s}
                      disabled={out}
                      onClick={() => setSelectedSize(s)}
                      className={`px-2.5 py-1 rounded border text-xs transition ${
                        selectedSize === s
                          ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold"
                          : out
                          ? "border-gray-200 text-gray-300 line-through cursor-not-allowed"
                          : "border-gray-300 dark:border-gray-700 hover:border-gray-400"
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stock Status */}
          <div className="mb-4">
            <span className={`text-xs ${
              isComingSoon ? "text-amber-600 font-medium" :
              isLowStock ? "text-orange-600 font-medium" : "text-gray-500"
            }`}>
              {isComingSoon && t("product.coming_soon")}
              {isLowStock && `${t("product.in_stock")}: ${variantStock} (${t("product.low_stock")})`}
              {!isComingSoon && !isLowStock && `${t("product.in_stock")}: ${variantStock}`}
            </span>
          </div>

          {/* Quantity and Add to Cart Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center border border-gray-200 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800">
              <button
                onClick={() => setQty(Math.max(1, qty - 1))}
                className="px-2.5 py-1.5 text-sm disabled:opacity-40"
                disabled={!canBuy || qty <= 1}
              >−</button>
              <span className="px-3 text-xs font-semibold text-center">{qty}</span>
              <button
                onClick={() => setQty(Math.min(qty + 1, variantStock))}
                className="px-2.5 py-1.5 text-sm disabled:opacity-40"
                disabled={!canBuy || qty >= variantStock}
              >+</button>
            </div>

            <button
              onClick={onAdd}
              disabled={!canBuy || adding}
              className={`flex-1 min-w-[130px] py-2 px-4 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition ${
                !canBuy
                  ? "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 cursor-not-allowed"
                  : "bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400"
              }`}
            >
              {!canBuy ? t("product.coming_soon") : adding ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> {t("product.adding")}</>
              ) : t("product.add_to_cart")}
            </button>
          </div>
          {addErr && <p className="text-xs text-red-600 mt-2">{addErr}</p>}
        </div>
      </div>

      {/* ---------- REVIEWS SECTION ---------- */}
      <section className="mt-6 bg-white dark:bg-gray-900 rounded-xl p-4 sm:p-5 border border-gray-100 dark:border-gray-800 shadow-sm">
        <h6 className="text-base sm:text-lg font-semibold mb-3">
          {t("product.reviews")} ({reviews.length})
        </h6>

        {user && (
          <form onSubmit={submitReview} className="border border-gray-200 dark:border-gray-700 rounded-lg p-3 mb-4 space-y-2.5 bg-gray-50 dark:bg-gray-800/50">
            {reviewErr && <p className="text-red-600 text-xs">{reviewErr}</p>}
            <div className="flex items-center gap-2">
              <span className="text-xs">{t("product.your_rating")}</span>
              {[1, 2, 3, 4, 5].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setMyRating(n)}
                  className={"text-xl " + (n <= myRating ? "text-yellow-500" : "text-gray-300")}
                >★</button>
              ))}
            </div>
            <textarea
              value={myComment}
              onChange={e => setMyComment(e.target.value)}
              placeholder={t("product.write_review")}
              rows={2}
              className="w-full text-xs border rounded p-2 dark:bg-gray-800 dark:border-gray-700 outline-none"
            />
            <button className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700">
              {t("product.submit_review")}
            </button>
          </form>
        )}

        {reviews.length === 0 ? (
          <p className="text-gray-400 text-xs">{t("product.no_reviews")}</p>
        ) : (
          <div className="space-y-2.5">
            {reviews.slice(0, 5).map(r => (
              <div key={r.id} className="border border-gray-100 dark:border-gray-800 rounded-lg p-3 bg-gray-50/50 dark:bg-gray-800/30">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-xs text-gray-800 dark:text-gray-200">{r.user_name || r.user_email}</span>
                  <Stars value={r.rating} />
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400">{r.comment}</p>
              </div>
            ))}
            {reviews.length > 5 && (
              <p className="text-[11px] text-gray-400 text-center pt-1">
                Showing 5 of {reviews.length} reviews
              </p>
            )}
          </div>
        )}
      </section>

      {showVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3"
          onClick={() => setShowVideo(false)}
        >
          <button className="absolute top-4 right-4 text-white" onClick={() => setShowVideo(false)}>
            <X size={24} />
          </button>
          <video
            src={videos[0]?.url}
            controls
            autoPlay
            className="max-w-full max-h-full rounded-lg"
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <div className="flex text-yellow-500 text-xs">
      {[1, 2, 3, 4, 5].map(n => (
        <span key={n} className={n <= Math.round(value) ? "" : "opacity-30"}>★</span>
      ))}
    </div>
  );
}