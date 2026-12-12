import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useCart } from "../../hooks/useCart";
import { useAuth } from "../../context/AuthContext";
import { ImageOff, Loader2, Play, ChevronLeft, ChevronRight, Zap, Clock, Truck, MapPin } from "lucide-react";

// ============================================================
// TYPES
// ============================================================
type Review = { 
  id: string; rating: number; comment: string; created_at: string; user_email: string; user_name: string; 
};

type ProductImage = {
  id: string; image: string; url: string; alt_text: string; is_primary: boolean; order: number;
  color: string; size: string; sku: string; stock: number; reorder_level: number; is_low: boolean;
  availability: "in" | "low" | "out";
};

type MediaItem = { 
  id: string; media_type: "image" | "video"; url: string; alt_text: string; is_overlay: boolean;
  overlay_x: number; overlay_y: number; overlay_width: number; is_primary: boolean; order: number; image: string | null;
};

type ProductDetail = {
  id: string; name: string; slug: string; description: string; price: string; discount_price: string | null;
  current_price: string; brand: string; category: string | null; images: ProductImage[]; media: MediaItem[];
  primary_image: string | null; average_rating: { average: number; count: number };
  availability: { state: "in" | "low" | "out"; stock: number; reorder_level: number; can_buy: boolean; };
  reviews?: Review[];
  live_discount?: { percent_off: string; discounted_price: string; ends_at: string; } | null;
};

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function ProductDetailPage() {
  const { t, i18n } = useTranslation();
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { add } = useCart();
  const { user } = useAuth();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [myRating, setMyRating] = useState(5);
  const [myComment, setMyComment] = useState("");
  const [reviewErr, setReviewErr] = useState("");
  const [addErr, setAddErr] = useState("");
  
  const [timeLeft, setTimeLeft] = useState("");

  const [selectedImageId, setSelectedImageId] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  
  // Zoom state
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomStyle, setZoomStyle] = useState({ transformOrigin: "center center", transform: "scale(1)" });

  // ============================================================
  // LOAD PRODUCT
  // ============================================================
  const load = () => {
    setLoading(true);
    const currentLang = i18n.language.startsWith("am") ? "am" : "en";
    
    api.get(`/store/products/${slug}/`, { headers: { "Accept-Language": currentLang } })
      .then(({ data }) => {
        setProduct(data);
        setReviews(data.reviews || []);
        const primary = data.images.find((img: ProductImage) => img.is_primary) || data.images[0];
        if (primary) {
          setSelectedImageId(primary.id);
          setSelectedSize(primary.size || "");
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(load, [slug, i18n.language]);

  // ============================================================
  // COUNTDOWN TIMER LOGIC
  // ============================================================
  useEffect(() => {
    if (!product?.live_discount?.ends_at) return;
    const updateTimer = () => {
      const ms = new Date(product.live_discount!.ends_at).getTime() - Date.now();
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
  }, [product?.live_discount?.ends_at]);

  // ============================================================
  // DERIVED STATE
  // ============================================================
  const selectedImage = useMemo(() => {
    if (!product) return null;
    return product.images.find(img => img.id === selectedImageId) || product.images[0] || null;
  }, [product, selectedImageId]);

  const availableSizes = useMemo(() => {
    if (!product) return [];
    const sizes = product.images.map(img => img.size).filter(Boolean);
    return Array.from(new Set(sizes)) as string[];
  }, [product]);

  const galleryImages = useMemo(() => {
    if (!product) return [];
    const fromImages = product.images.map(i => ({
      id: i.id, url: i.image, alt: i.alt_text || product.name, isOverlay: false,
      overlay_x: 0, overlay_y: 0, overlay_width: 0, stock: i.stock, size: i.size, color: i.color
    }));
    const fromMedia = (product.media || []).filter(m => m.media_type === "image").map(m => ({
      id: m.id, url: m.url, alt: m.alt_text || product.name, isOverlay: m.is_overlay,
      overlay_x: m.overlay_x, overlay_y: m.overlay_y, overlay_width: m.overlay_width, stock: 0, size: "", color: ""
    }));
    return [...fromImages, ...fromMedia];
  }, [product]);

  const videos = useMemo(() => (product?.media || []).filter(m => m.media_type === "video"), [product]);

  const activeOverlay = useMemo(() => {
    if (!product || !selectedImageId) return null;
    const applicableOverlays = product.media.filter(
      m => m.media_type === "image" && m.is_overlay && (!m.image || m.image === selectedImageId)
    );
    return applicableOverlays.find(m => m.image === selectedImageId) || applicableOverlays[0] || null;
  }, [product, selectedImageId]);

  const currentStock = selectedImage ? selectedImage.stock : (product?.availability?.stock || 0);
  const reorderLevel = selectedImage ? selectedImage.reorder_level : (product?.availability?.reorder_level || 0);
  const isOutOfStock = currentStock === 0;
  const isLowStock = currentStock > 0 && currentStock <= reorderLevel;
  const canBuy = currentStock > 0;

  const hasLiveDiscount = !!product?.live_discount;
  const basePrice = Number(product?.current_price || 0);
  const effectivePrice = hasLiveDiscount ? Number(product!.live_discount!.discounted_price) : basePrice;
  
  let strikePrice = null;
  if (hasLiveDiscount) strikePrice = basePrice;
  else if (product?.discount_price) strikePrice = Number(product.price);

  const activeImg = galleryImages[activeMediaIdx];

  // ============================================================
  // ZOOM HANDLERS
  // ============================================================
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canBuy || showVideo) return; // Disable zoom if out of stock or video
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
    setZoomStyle({
      transformOrigin: `${x}% ${y}%`,
      transform: "scale(2.5)" // Zoom level
    });
  };

  const handleMouseEnter = () => {
    if (!canBuy || showVideo) return;
    setIsZoomed(true);
  };

  const handleMouseLeave = () => {
    setIsZoomed(false);
    setZoomStyle({ transformOrigin: "center center", transform: "scale(1)" });
  };

  // ============================================================
  // ACTIONS
  // ============================================================
  const handleSizeSelect = (size: string) => {
    setSelectedSize(size);
    if (!product) return;
    const currentIsCompatible = selectedImage?.size === size || !selectedImage?.size;
    if (!currentIsCompatible) {
      const compatibleImg = product.images.find(img => img.size === size && img.stock > 0) 
                         || product.images.find(img => img.size === size);
      if (compatibleImg) {
        setSelectedImageId(compatibleImg.id);
        const idx = galleryImages.findIndex(g => g.id === compatibleImg.id);
        if (idx !== -1) setActiveMediaIdx(idx);
      }
    }
  };

  const onAdd = async () => {
    if (!canBuy || adding) return;
    if (qty > currentStock) {
      setAddErr(t("common.only_available", { count: currentStock }));
      setTimeout(() => setAddErr(""), 2500);
      return;
    }
    
    setAdding(true); setAddErr("");
    try {
      if (user) {
        await api.post("/store/cart/add/", { 
          product: product!.id, image: selectedImage?.id || null, size: selectedSize || "", quantity: Math.max(1, qty) 
        });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add({
            productId: product!.id, slug: product!.slug,
            name: product!.name + (selectedImage?.color ? ` (${selectedImage.color})` : ""),
            price: Math.round(effectivePrice * 100), image: selectedImage?.url || product!.primary_image, 
            stock: currentStock, imageId: selectedImage?.id
          }, Math.max(1, qty));
        if (addedQty === 0) {
          setAddErr(t("common.max_stock_cart")); setTimeout(() => setAddErr(""), 2500); return;
        }
      }
      navigate("/cart");
    } catch (err: any) {
      setAddErr(err?.response?.data?.error || t("common.could_not_add_cart"));
      setTimeout(() => setAddErr(""), 2500);
    } finally { setAdding(false); }
  };

  const onBuyNow = async () => {
    if (!canBuy || buying || adding) return;
    setBuying(true); setAddErr("");
    try {
      if (user) {
        await api.post("/store/cart/add/", { product: product!.id, image: selectedImage?.id || null, size: selectedSize || "", quantity: 1 });
        window.dispatchEvent(new Event("cart-updated"));
      } else {
        const addedQty = add({
            productId: product!.id, slug: product!.slug,
            name: product!.name + (selectedImage?.color ? ` (${selectedImage.color})` : ""),
            price: Math.round(effectivePrice * 100), image: selectedImage?.url || product!.primary_image,
            stock: currentStock, imageId: selectedImage?.id,
          }, 1);
        if (addedQty === 0) {
          setAddErr(t("common.max_stock_cart")); setTimeout(() => setAddErr(""), 2500); return;
        }
      }
      navigate("/checkout");
    } catch (err: any) {
      setAddErr(err?.response?.data?.error || t("common.could_not_add_cart"));
      setTimeout(() => setAddErr(""), 2500);
    } finally { setBuying(false); }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewErr("");
    try {
      await api.post(`/store/products/${slug}/reviews/`, { rating: myRating, comment: myComment });
      setMyComment("");
      load();
    } catch (e: any) {
      setReviewErr(e.response?.data?.error || t("common.could_not_submit_review"));
    }
  };

  // ============================================================
  // EARLY RETURNS
  // ============================================================
  if (loading) return <p className="p-4 text-xs text-center text-gray-500">{t("product.loading")}</p>;
  if (!product) return <p className="p-4 text-xs text-center text-gray-500">{t("product.not_found")}</p>;

  return (
    <div className="max-w-4xl mx-auto px-3 py-4">
      <button onClick={() => navigate(-1)} className="text-xs text-gray-500 hover:text-blue-600 mb-3 flex items-center gap-1">← {t("product.back")}</button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-white dark:bg-gray-900 rounded-xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800 shadow-sm relative">
        
        {hasLiveDiscount && (
          <div className="absolute top-0 right-0 z-20 bg-red-600 text-white px-4 py-2 rounded-bl-xl font-bold flex flex-col items-center shadow-lg border-b border-l border-red-500">
            <span className="text-xl">-{Math.round(Number(product.live_discount!.percent_off))}%</span>
            <span className="text-[10px] tracking-wider uppercase animate-pulse">Sale</span>
            {timeLeft && <span className="text-[10px] flex items-center gap-1 mt-1 bg-red-800 px-2 py-0.5 rounded-full"><Clock size={10}/> {timeLeft}</span>}
          </div>
        )}

        {/* ======================= LEFT: GALLERY ======================= */}
        <div className="flex flex-col-reverse sm:flex-row gap-3">
          <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto max-h-[350px] shrink-0 scrollbar-hide">
            {galleryImages.map((img, idx) => (
              <button key={img.id} onClick={() => { 
                  setActiveMediaIdx(idx); 
                  setShowVideo(false);
                  if (img.stock !== undefined) setSelectedImageId(img.id);
                }}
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
            {/* ZOOM CONTAINER */}
            <div 
              className="aspect-square rounded-lg overflow-hidden bg-gray-50 dark:bg-gray-800 relative border border-gray-100 dark:border-gray-800"
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              onMouseMove={handleMouseMove}
            >
              {showVideo && videos[0] ? (
                <video src={videos[0].url} controls autoPlay className="w-full h-full object-contain bg-black" />
              ) : activeImg ? (
                <>
                  <img 
                    src={activeImg.url} 
                    alt={activeImg.alt} 
                    className="w-full h-full object-cover transition-transform duration-100 ease-out cursor-zoom-in"
                    style={isZoomed ? zoomStyle : {}}
                  />
                  
                  {activeOverlay && !isZoomed && (
                    <div 
                      className="absolute border-2 border-white shadow-xl rounded-md overflow-hidden cursor-pointer z-10 hover:scale-105 transition-transform bg-white"
                      style={{
                        left: `${activeOverlay.overlay_x * 100}%`,
                        top: `${activeOverlay.overlay_y * 100}%`,
                        width: `${(activeOverlay.overlay_width || 0.16) * 100}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      onClick={() => {
                        const idx = galleryImages.findIndex(g => g.id === activeOverlay.id);
                        if (idx !== -1) setActiveMediaIdx(idx);
                      }}
                      title="View alternate angle"
                    >
                      <img src={activeOverlay.url} alt="alternate view" className="w-full h-full object-cover" />
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-400"><ImageOff className="w-8 h-8" /></div>
              )}
              
              {galleryImages.length > 1 && !showVideo && !isZoomed && (
                <>
                  <button onClick={(e) => { e.stopPropagation(); setActiveMediaIdx(i => (i - 1 + galleryImages.length) % galleryImages.length); }} className="absolute left-1.5 top-1/2 -translate-y-1/2 bg-white/80 text-gray-800 rounded-full p-1 shadow-sm"><ChevronLeft size={16} /></button>
                  <button onClick={(e) => { e.stopPropagation(); setActiveMediaIdx(i => (i + 1) % galleryImages.length); }} className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-white/80 text-gray-800 rounded-full p-1 shadow-sm"><ChevronRight size={16} /></button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ======================= RIGHT: DETAILS ======================= */}
        <div className="flex flex-col pt-2">
          <p className="text-[10px] uppercase tracking-wider text-gray-400 mb-0.5">{product.category || t("common.general")}</p>
          <h4 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 mb-1">{product.name}</h4>
          
          <div className="flex items-center gap-2 mb-3 text-xs text-gray-500">
            <Stars value={product.average_rating.average} />
            <span>{product.average_rating.average} ({product.average_rating.count})</span>
          </div>
          
          <div className="mb-4">
            <div className={`text-2xl font-extrabold flex items-baseline gap-2 ${hasLiveDiscount ? 'text-red-600' : 'text-blue-600'}`}>
              {effectivePrice.toFixed(2)} {t("common.etb")}
              {strikePrice && (
                <span className="text-sm font-normal line-through text-gray-400">
                  {strikePrice.toFixed(2)}
                </span>
              )}
            </div>
            {hasLiveDiscount && (
              <p className="text-xs text-red-600 font-semibold mt-1 flex items-center gap-1">
                <Clock size={12} className="animate-pulse" />
                Offer ends in {timeLeft}!
              </p>
            )}
          </div>

          {/* SHIPPING INFO */}
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-lg p-3 mb-4 flex items-start gap-3">
            <div className="bg-blue-100 dark:bg-blue-800/50 p-1.5 rounded-full shrink-0">
              <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-xs font-semibold text-blue-800 dark:text-blue-300">{t("cart.shipfee")}</p>
              <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5 flex items-center gap-1">
                <MapPin className="w-3 h-3" /> {t("cart.shipfeedetail")}
              </p>
            </div>
          </div>

          <p className="text-xs text-gray-600 dark:text-gray-400 mb-4 line-clamp-3">{product.description || t("product.no_description")}</p>

          {product.images.length > 0 && (
            <div className="mb-4">
              <p className="text-[11px] font-medium mb-1.5 text-gray-700 dark:text-gray-300">
                {t("common.color")}: <span className="text-gray-500">{selectedImage?.color || t("common.default")}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.images.map(img => (
                  <button 
                    key={img.id} 
                    onClick={() => { 
                      setSelectedImageId(img.id); 
                      setSelectedSize(img.size || ""); 
                      const idx = galleryImages.findIndex(g => g.id === img.id);
                      if (idx !== -1) setActiveMediaIdx(idx);
                    }}
                    className={`w-12 h-12 rounded-lg border-2 overflow-hidden transition ${selectedImageId === img.id ? "border-blue-600 ring-2 ring-blue-100" : "border-gray-200 hover:border-gray-300"}`}
                    title={img.color}
                  >
                    <img src={img.image} alt={img.color} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {availableSizes.length > 0 && (
            <div className="mb-4">
              <p className="text-[11px] font-medium mb-1.5 text-gray-700 dark:text-gray-300">
                {t("common.size")}: <span className="text-gray-500">{selectedSize || t("common.default")}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableSizes.map(s => {
                  const hasStock = product.images.some(img => img.size === s && img.stock > 0);
                  return (
                    <button 
                      key={s} 
                      disabled={!hasStock} 
                      onClick={() => handleSizeSelect(s)}
                      className={`px-3 py-1 rounded border text-xs transition
                        ${selectedSize === s 
                          ? "border-blue-600 bg-blue-50 text-blue-700 font-semibold" 
                          : !hasStock 
                            ? "border-gray-200 text-gray-300 cursor-not-allowed line-through" 
                            : "border-gray-300 hover:border-gray-400"}`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mb-4 text-xs font-medium">
            <span className={isOutOfStock ? "text-red-500" : isLowStock ? "text-orange-500" : "text-green-600"}>
              {isOutOfStock 
                ? t("product.coming_soon") 
                : isLowStock 
                  ? `${t("product.low_stock")}: ${currentStock} ${t("product.left")}` 
                  : `${t("product.in_stock")}: ${currentStock}`}
            </span>
          </div>

          <div className="flex items-center gap-2 mt-auto">
            <div className="flex items-center border border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-800 h-10">
              <button onClick={() => setQty(Math.max(1, qty - 1))} disabled={!canBuy || qty <= 1} className="px-2.5 text-sm disabled:opacity-40">−</button>
              <span className="w-8 text-center text-xs font-semibold">{qty}</span>
              <button onClick={() => setQty(Math.min(qty + 1, currentStock))} disabled={!canBuy || qty >= currentStock} className="px-2.5 text-sm disabled:opacity-40">+</button>
            </div>

            <button
              onClick={onBuyNow}
              disabled={!canBuy || buying || adding}
              className="h-10 px-3 rounded-lg text-xs sm:text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-gray-400 transition flex items-center justify-center gap-1"
              title={t("product.buy_now")}
            >
              {buying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  <span className="hidden sm:inline">{t("product.buy")}</span>
                </>
              )}
            </button>

            <button
              onClick={onAdd}
              disabled={!canBuy || adding || buying}
              className="flex-1 h-10 rounded-lg text-xs sm:text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400 transition flex items-center justify-center gap-1.5"
            >
              {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : !canBuy ? t("product.coming_soon") : t("product.add_to_cart")}
            </button>
          </div>
          {addErr && <p className="text-xs text-red-600 mt-2">{addErr}</p>}
        </div>
      </div>

      {/* ======================= REVIEWS ======================= */}
      <section className="mt-5 bg-white dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-800 shadow-sm">
        <h5 className="text-sm font-bold mb-3">{t("product.reviews")} ({reviews.length})</h5>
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