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
        const variants: Variant[] = data.variants || [];
        const colors = Array.from(new Set(variants.map(v => v.color).filter(Boolean)));
        const sizes = Array.from(new Set(variants.map(v => v.size).filter(Boolean)));
        setSelectedColor(colors[0] || "");
        setSelectedSize(sizes[0] || "");
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [slug]);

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
      product.variants.filter(v => !selectedColor || v.color === selectedColor).map(v => v.size).filter(Boolean)
    ));
  }, [product, selectedColor]);

  const selectedVariant = useMemo(() => {
    if (!product?.variants) return null;
    return product.variants.find(v =>
      (!selectedColor || v.color === selectedColor) && (!selectedSize || v.size === selectedSize)
    ) || null;
  }, [product, selectedColor, selectedSize]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const fromMedia = (product.media || []).filter(m => m.media_type === "image").map(m => ({
      id: m.id, url: m.url, alt: m.alt_text, isOverlay: m.is_overlay,
      overlay_x: m.overlay_x, overlay_y: m.overlay_y, overlay_width: m.overlay_width,
    }));
    const fromImages = (product.images || []).map(i => ({
      id: i.id, url: i.image, alt: i.alt_text || product.name,
      isOverlay: false, overlay_x: 0, overlay_y: 0, overlay_width: 0,
    }));
    return [...fromMedia, ...fromImages];
  }, [product]);

  const videos = useMemo(() => (product?.media || []).filter(m => m.media_type === "video"), [product]);

  if (loading) return <p className="p-4 text-xs text-center text-gray-500">{t("product.loading")}</p>;
  if (!product) return <p className="p-4 text-xs text-center text-gray-500">{t("product.not_found")}</p>;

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
      setAddErr(`Only ${variantStock} available.`);
      setTimeout(() => setAddErr(""), 2500);
      return;
    }
    setAdding(true);
    setAddErr("");
    try {
      if (user) {
        await api.post("/store/cart/add/", {
          product: product.id, variant_id: selectedVariant?.id || null, quantity: Math.max(1, qty),
        });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add({
            productId: product.id, slug: product.slug,
            name: product.name + (selectedVariant ? ` (${selectedVariant.color})` : ""),
            price: Math.round(Number(displayPrice) * 100), image: product.primary_image, stock: variantStock,
          }, Math.max(1, qty));
        if (addedQty === 0) {
          setAddErr("Max stock in cart."); setTimeout(() => setAddErr(""), 2500); return;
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
      await api.post(`/store/products/${slug}/reviews/`, { rating: myRating, comment: myComment });
      setMyComment("");
      load();
    } catch (e: any) {
      setReviewErr(e.response?.data?.error || "Could not submit review.");
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-3 py-4">
      <button onClick={() => navigate(-1)} className="text-xs text-gray-500 hover:text-blue-600 mb-3 flex items-center gap-1">
        ← {t("product.back")}
      </button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white dark:bg-gray-900 rounded-xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800 shadow-sm">
        
        {/* GALLERY */}
        <div className="flex flex-col-reverse sm:flex-row gap-3">
          <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto max-h-[350px] shrink-0 scrollbar-hide">
            {galleryImages.map((img, idx) => (
              <button key={img.id} onClick={() => { setActiveMediaIdx(idx); setShowVideo(false); }}
                className={`w-12 h-12 rounded border transition shrink-0 ${activeMediaIdx === idx && !showVideo ? "border-blue-600 ring-1 ring-blue-600" : "border-gray-200 dark:border-gray-700"}`}>
                <img src={img.url} alt={img.alt} className="w-full h-full object-cover" />
              </button>
            ))}
            {videos.map(v => (
              <button key={v.id} onClick={() => setShowVideo(true)}
                className="w-12 h-12 rounded border border-gray-200 dark:border-gray-700 relative bg-black flex items-center justify-center shrink-0">
                <Play className="w-4 h-4 text-white" />
              </button>
            ))}
          </div>

          <div className="flex-1">
            <div className="aspect-square rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-800 relative border border-gray-100 dark:border-gray-800">
              {showVideo && videos[0] ? (
                <video src={videos[0].url} controls autoPlay className="w-full h-full object-contain bg-black" />
              ) : activeImg ? (
                <>
                  <img src={activeImg.url} alt={activeImg.alt} className="w-full h-full object-cover" />
                  {overlayCandidates.length > 0 && showOverlay && (
                    <div className="absolute border border-white shadow-md rounded-md overflow-hidden cursor-pointer"
                      style={{
                        left: `${(activeImg.isOverlay ? overlayCandidates.find(o => o.id !== activeImg.id)?.overlay_x ?? 0.82 : activeImg.overlay_x ?? 0.82) * 100}%`,
                        top: `${(activeImg.isOverlay ? overlayCandidates.find(o => o.id !== activeImg.id)?.overlay_y ?? 0.08 : activeImg.overlay_y ?? 0.08) * 100}%`,
                        width: `${(activeImg.isOverlay ? overlayCandidates.find(o => o.id !== activeImg.id)?.overlay_width ?? 0.16 : activeImg.overlay_width ?? 0.16) * 100}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      onClick={() => { const other = overlayCandidates.find(o => o.id !== activeImg.id); if (other) { const idx = galleryImages.findIndex(g => g.id === other.id); if (idx >= 0) setActiveMediaIdx(idx); } }}
                    >
                      <img src={overlayCandidates.find(o => o.id !== activeImg.id)?.url} alt="other" className="w-full h-full object-cover" />
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400"><ImageOff className="w-8 h-8" /></div>
              )}

              {galleryImages.length > 1 && !showVideo && (
                <>
                  <button onClick={() => setActiveMediaIdx(i => (i - 1 + galleryImages.length) % galleryImages.length)} className="absolute left-1.5 top-1/2 -translate-y-1/2 bg-white/80 text-gray-800 rounded-full p-1 shadow-sm"><ChevronLeft size={16} /></button>
                  <button onClick={() => setActiveMediaIdx(i => (i + 1) % galleryImages.length)} className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-white/80 text-gray-800 rounded-full p-1 shadow-sm"><ChevronRight size={16} /></button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* INFO */}
        <div className="flex flex-col">
          <p className="text-[10px] uppercase tracking-wider text-gray-400 mb-0.5">{product.category || "General"}</p>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 mb-1">{product.name}</h1>
          <div className="flex items-center gap-2 mb-3 text-xs text-gray-500">
            <Stars value={product.average_rating.average} />
            <span>{product.average_rating.average} ({product.average_rating.count})</span>
          </div>
          <div className="text-2xl font-extrabold text-blue-600 mb-2 flex items-baseline gap-2">
            {Number(displayPrice).toFixed(2)} ETB
            {product.discount_price && !selectedVariant?.price_override && (
              <span className="text-xs font-normal line-through text-gray-400">{Number(product.price).toFixed(2)}</span>
            )}
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-400 mb-4 line-clamp-3">{product.description || t("product.no_description")}</p>

          {colors.length > 0 && (
            <div className="mb-3">
              <p className="text-[11px] font-medium mb-1.5 text-gray-700 dark:text-gray-300">Color: <span className="text-gray-500">{selectedColor}</span></p>
              <div className="flex flex-wrap gap-1.5">
                {colors.map(c => (
                  <button key={c.name} onClick={() => { setSelectedColor(c.name); setSelectedSize(""); }}
                    className={`w-6 h-6 rounded-full border-2 transition ${selectedColor === c.name ? "border-blue-600 ring-1" : "border-gray-200"}`}
                    style={{ backgroundColor: c.hex }} />
                ))}
              </div>
            </div>
          )}

          {sizes.length > 0 && (
            <div className="mb-4">
              <p className="text-[11px] font-medium mb-1.5 text-gray-700 dark:text-gray-300">Size: <span className="text-gray-500">{selectedSize}</span></p>
              <div className="flex flex-wrap gap-1.5">
                {sizes.map(s => {
                  const out = !product.variants.find(v => (!selectedColor || v.color === selectedColor) && v.size === s)?.stock;
                  return (
                    <button key={s} disabled={out} onClick={() => setSelectedSize(s)}
                      className={`px-2 py-1 rounded border text-xs ${selectedSize === s ? "border-blue-600 bg-blue-50 text-blue-700 font-semibold" : out ? "border-gray-200 text-gray-300 cursor-not-allowed" : "border-gray-300 hover:border-gray-400"}`}>
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mb-4 text-xs">
            <span className={isComingSoon ? "text-amber-600 font-medium" : isLowStock ? "text-orange-600 font-medium" : "text-gray-500"}>
              {isComingSoon ? t("product.coming_soon") : `${t("product.in_stock")}: ${variantStock}`}
            </span>
          </div>

          <div className="flex items-center gap-2 mt-auto">
            <div className="flex items-center border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800 h-10">
              <button onClick={() => setQty(Math.max(1, qty - 1))} disabled={!canBuy || qty <= 1} className="px-2.5 text-sm disabled:opacity-40">−</button>
              <span className="w-8 text-center text-xs font-semibold">{qty}</span>
              <button onClick={() => setQty(Math.min(qty + 1, variantStock))} disabled={!canBuy || qty >= variantStock} className="px-2.5 text-sm disabled:opacity-40">+</button>
            </div>
            <button onClick={onAdd} disabled={!canBuy || adding} className="flex-1 h-10 rounded-lg text-xs sm:text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 transition flex items-center justify-center gap-1.5">
              {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : !canBuy ? t("product.coming_soon") : t("product.add_to_cart")}
            </button>
          </div>
          {addErr && <p className="text-xs text-red-600 mt-2">{addErr}</p>}
        </div>
      </div>

      {/* REVIEWS */}
      <section className="mt-5 bg-white dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-800 shadow-sm">
        <h2 className="text-sm font-bold mb-3">{t("product.reviews")} ({reviews.length})</h2>
        {user && (
          <form onSubmit={submitReview} className="mb-4 space-y-2">
            {reviewErr && <p className="text-red-600 text-xs">{reviewErr}</p>}
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" onClick={() => setMyRating(n)} className={`text-lg ${n <= myRating ? "text-yellow-500" : "text-gray-300"}`}>★</button>)}
            </div>
            <textarea value={myComment} onChange={e => setMyComment(e.target.value)} placeholder={t("product.write_review")} rows={2} className="w-full text-xs border rounded p-2 dark:bg-gray-800 dark:border-gray-700 outline-none" />
            <button className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700">{t("product.submit_review")}</button>
          </form>
        )}
        {reviews.length === 0 ? <p className="text-gray-400 text-xs">{t("product.no_reviews")}</p> : (
          <div className="space-y-2">
            {reviews.map(r => (
              <div key={r.id} className="border border-gray-100 dark:border-gray-800 rounded p-2.5 bg-gray-50/50 dark:bg-gray-800/30">
                <div className="flex justify-between items-center mb-1"><span className="font-medium text-[11px]">{r.user_name || r.user_email}</span><Stars value={r.rating} /></div>
                <p className="text-xs text-gray-600 dark:text-gray-400">{r.comment}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return <div className="flex text-yellow-500 text-[10px]">{[1, 2, 3, 4, 5].map(n => <span key={n} className={n <= Math.round(value) ? "" : "opacity-30"}>★</span>)}</div>;
}