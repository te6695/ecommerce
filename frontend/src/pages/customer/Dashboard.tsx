import { useEffect, useState, useRef } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import {
  ChevronLeft, ChevronRight, X, SlidersHorizontal, Sparkles, ImageOff, Megaphone,
} from "lucide-react";
import ProductCard from "../../components/ProductCard";

export type Product = {
  images: any; id: string; name: string; slug: string; price: string;
  discount_price: string | null; current_price: string; category: string | null;
  category_slug: string | null; brand: string; primary_image: string | null;
  average_rating: { average: number; count: number };
  availability: { state: "in" | "low" | "out"; stock: number; reorder_level: number; can_buy: boolean; };
  live_discount?: { percent_off: string; discounted_price: string; ends_at: string; } | null;
};

type Ad = {
  id: string; product_slug: string; product_name: string; product_image: string | null;
  placement: string; title: string; subtitle: string; banner_image: string | null; is_live: boolean;
  discount_percent?: string | null; discount_price?: string | null;
};

type Category = { id: string; name: string; slug: string };

export default function CustomerDashboard() {
  const { t, i18n } = useTranslation();
  const { user, isProfileReady } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const currentLang = i18n.language.startsWith("am") ? "am" : "en";

  const [recommendations, setRecommendations] = useState<Product[]>([]);
  const [recLoading, setRecLoading] = useState(true);
  const [ads, setAds] = useState<Ad[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const adScrollRef = useRef<HTMLDivElement>(null);

  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "newest";
  const minPrice = params.get("min_price") || "";
  const maxPrice = params.get("max_price") || "";
  const inStock = params.get("in_stock") === "true";
  const minRating = params.get("min_rating") || "";
  const page = parseInt(params.get("page") || "1", 10);
  const pageSize = 12;

  useEffect(() => {
    if (user && user.role === "customer" && !isProfileReady) {
      navigate("/complete-profile", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  useEffect(() => {
    api.get("/store/categories/", { headers: { "Accept-Language": currentLang } })
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }, [currentLang]);

  useEffect(() => {
    api.get("/store/ads/active/", { params: { placement: "home_featured", limit: 10 } })
      .then(({ data }) => { if (Array.isArray(data)) setAds(data); })
      .catch(() => setAds([]));
  }, []);

  useEffect(() => {
    if (ads.length <= 1) return;
    const interval = setInterval(() => {
      if (adScrollRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = adScrollRef.current;
        if (scrollLeft + clientWidth >= scrollWidth - 20) {
          adScrollRef.current.scrollTo({ left: 0, behavior: "smooth" });
        } else {
          adScrollRef.current.scrollBy({ left: clientWidth / 3 + 16, behavior: "smooth" });
        }
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [ads.length]);

  useEffect(() => {
    setRecLoading(true);
    api.get("/store/recommendations/")
      .then(({ data }) => {
        let list: Product[] = [];
        if (Array.isArray(data)) list = data;
        else if (data && Array.isArray(data.recommendations)) list = data.recommendations;
        const unique = Array.from(new Map<string, Product>(list.map((item) => [item.id, item])).values());
        setRecommendations(unique.slice(0, 10));
      })
      .catch(() => setRecommendations([]))
      .finally(() => setRecLoading(false));
  }, []);

  useEffect(() => {
    setLoading(true);
    api.get("/store/products/", {
        params: {
          search, category, sort, min_price: minPrice, max_price: maxPrice,
          in_stock: inStock ? "true" : undefined,
          min_rating: minRating, page, page_size: pageSize
        },
        headers: { "Accept-Language": currentLang }
      })
      .then(({ data }) => {
        setProducts(data.results);
        setTotalCount(data.count);
      })
      .finally(() => setLoading(false));
  }, [search, category, sort, minPrice, maxPrice, inStock, minRating, page, currentLang]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set("page", "1");
    setParams(next);
  };

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    next.set("page", "1");
    setParams(next);
  };

  const totalPages = Math.ceil(totalCount / pageSize); 

  const FilterSidebar = () => (
    <div className="w-full flex flex-col gap-6">
      <div className="flex items-center justify-between md:hidden mb-2">
        <h5 className="text-lg font-bold text-gray-900 dark:text-white">{t("filters.title")}</h5>
        <button onClick={() => setIsMobileFilterOpen(false)} className="p-2 bg-gray-100 rounded-full dark:bg-gray-800 text-gray-600 dark:text-gray-300"><X size={18}/></button>
      </div>

      {/* NEW: CATEGORY FILTER INSIDE SIDEBAR */}
      <div>
        <h3 className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("product.Category")}</h3>
        <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1 scrollbar-hide">
          <button
            onClick={() => updateParam("category", null)}
            className={`text-left text-sm px-3 py-1.5 rounded-lg transition-colors ${!category ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-900/30 dark:text-blue-300" : "text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800"}`}
          >
            {t("product.all")}
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => updateParam("category", c.slug)}
              className={`text-left text-sm px-3 py-1.5 rounded-lg transition-colors ${category === c.slug ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-900/30 dark:text-blue-300" : "text-gray-600 hover:bg-gray-50 dark:text-gray-400 dark:hover:bg-gray-800"}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("filters.price")}</h3>
        <div className="flex items-center gap-2">
          <input type="number" placeholder={t("filters.min")} value={minPrice} onChange={(e) => updateParam("min_price", e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-white border-gray-300 dark:border-gray-700 outline-none focus:border-blue-500" />
          <span className="text-gray-400">-</span>
          <input type="number" placeholder={t("filters.max")} value={maxPrice} onChange={(e) => updateParam("max_price", e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-white border-gray-300 dark:border-gray-700 outline-none focus:border-blue-500" />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("filters.availability")}</h3>
        <label className="flex items-center gap-2 text-sm cursor-pointer text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={inStock} onChange={(e) => updateParam("in_stock", e.target.checked ? "true" : null)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600" />
          {t("filters.in_stock_only")}
        </label>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("filters.min_rating")}</h3>
        <div className="flex flex-col gap-2">
          {[4, 3, 2, 1].map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm cursor-pointer text-gray-700 dark:text-gray-300">
              <input type="radio" name="rating" checked={minRating === String(r)} onChange={() => updateParam("min_rating", String(r))} className="text-blue-600 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600" />
              <div className="flex text-yellow-500 text-xs">
                {[...Array(5)].map((_, i) => <span key={i} className={i < r ? "" : "text-gray-300 dark:text-gray-600"}>★</span>)}
                <span className="ml-1 text-gray-600 dark:text-gray-400">{t("filters.up")}</span>
              </div>
            </label>
          ))}
          {minRating && <button onClick={() => updateParam("min_rating", null)} className="text-xs text-red-500 text-left mt-1 hover:underline">{t("filters.clear_rating")}</button>}
        </div>
      </div>

      <button onClick={clearFilters} className="w-full py-2 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition">
        {t("filters.reset_all")}
      </button>
    </div>
  );

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 pb-4">
      
      {/* SPONSORED HIGHLIGHTS (Ads) */}
      {ads.length > 0 && (
        <div className="mb-12 relative group">
          <div className="flex items-center justify-between mb-4 px-1">
            <h5 className="text-xl sm:text-2xl font-black flex items-center gap-2 text-gray-900 dark:text-white">
              <Megaphone className="w-6 h-6 text-red-500 animate-bounce" />
              {t("product.featured", "Sponsored Highlights")}
            </h5>
          </div>

          <div className="relative">
            {ads.length > 1 && (
              <button onClick={() => adScrollRef.current?.scrollBy({ left: -(adScrollRef.current.clientWidth / 3 + 16), behavior: 'smooth' })}
                className="absolute left-0 top-1/2 -translate-y-1/2 z-20 bg-white/90 shadow-xl border border-gray-200 hover:bg-white rounded-full p-2.5 dark:bg-gray-800/90 dark:border-gray-700 dark:hover:bg-gray-700 transition -ml-2 sm:-ml-4 opacity-0 group-hover:opacity-100">
                <ChevronLeft size={24} className="text-gray-700 dark:text-gray-200" />
              </button>
            )}

            <div ref={adScrollRef} className="flex gap-4 overflow-x-auto snap-x snap-mandatory scrollbar-hide pb-4 pt-1 px-1">
              {ads.map((ad) => (
                <div key={ad.id} onClick={() => navigate(`/product/${ad.product_slug}`)}
                  className="cursor-pointer group/card relative rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-800 bg-gradient-to-br from-gray-900 to-gray-800 hover:shadow-2xl transition-all duration-300 shrink-0 w-full sm:w-[calc(50%-8px)] lg:w-[calc(33.333%-11px)] snap-start aspect-[16/9]">
                  {(ad.banner_image || ad.product_image) && (
                    <img src={ad.banner_image || ad.product_image || ""} alt={ad.product_name} className="w-full h-full object-cover group-hover/card:scale-110 transition-transform duration-500 opacity-90" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                  <span className="absolute top-3 right-3 bg-red-600 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-md shadow-lg border border-red-500 animate-pulse">Live Promo</span>
                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <div className="flex items-center gap-2">
                      <p className="text-lg font-bold truncate drop-shadow-lg leading-tight">{ad.title || ad.product_name}</p>
                      {ad.discount_percent && <span className="bg-red-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded shadow">-{Math.round(Number(ad.discount_percent))}%</span>}
                    </div>
                    {ad.subtitle && <p className="text-xs text-gray-300 truncate drop-shadow-md mt-0.5">{ad.subtitle}</p>}
                    {ad.discount_price && <p className="text-emerald-400 font-bold mt-1 text-sm">{Number(ad.discount_price).toFixed(2)} ETB</p>}
                  </div>
                </div>
              ))}
            </div>

            {ads.length > 1 && (
              <button onClick={() => adScrollRef.current?.scrollBy({ left: (adScrollRef.current.clientWidth / 3 + 16), behavior: 'smooth' })}
                className="absolute right-0 top-1/2 -translate-y-1/2 z-20 bg-white/90 shadow-xl border border-gray-200 hover:bg-white rounded-full p-2.5 dark:bg-gray-800/90 dark:border-gray-700 dark:hover:bg-gray-700 transition -mr-2 sm:-mr-4 opacity-0 group-hover:opacity-100">
                <ChevronRight size={24} className="text-gray-700 dark:text-gray-200" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* AI RECOMMENDATIONS */}
      {recommendations.length > 0 && (
        <div className="mb-10 bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-4 sm:p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h5 className="text-lg font-semibold flex items-center gap-2 text-gray-900 dark:text-white">
                <Sparkles className="w-5 h-5 text-amber-500" />
                {t("dashboard.recommended", "Picked for You")}
              </h5>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t("common.based_on_history")}</p>
            </div>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
            {recommendations.map((p) => (
              <Link key={`rec-${p.id}`} to={`/product/${p.slug}`} className="group block shrink-0 w-32 sm:w-40 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden hover:shadow-md transition">
                <div className="aspect-square bg-gray-100 dark:bg-gray-700 relative">
                  {p.primary_image ? <img src={p.primary_image} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" /> : <div className="w-full h-full flex items-center justify-center text-gray-400"><ImageOff size={20} /></div>}
                  {p.live_discount && <span className="absolute top-1 right-1 bg-red-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow">-{Math.round(Number(p.live_discount.percent_off))}%</span>}
                </div>
                <div className="p-2">
                  <p className="text-xs font-medium text-gray-900 dark:text-gray-100 truncate">{p.name}</p>
                  <p className={`font-semibold text-xs mt-1 ${p.live_discount ? 'text-red-600' : 'text-blue-600 dark:text-blue-400'}`}>
                    {Number(p.live_discount?.discounted_price || p.current_price).toLocaleString()} {t("common.etb")}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* MAIN PRODUCTS & FILTERS */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-gray-200 dark:border-gray-800 pb-4">
        <div>
          
        </div>
        <button onClick={() => setIsMobileFilterOpen(true)} className="md:hidden flex items-center justify-center gap-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white py-2 px-4 rounded-lg font-medium shadow-sm w-full sm:w-auto">
          <SlidersHorizontal size={16} /> {t("filters.title")}
        </button>
      </div>

      <div className="flex gap-6">
        <aside className="hidden md:block w-64 shrink-0">
          <div className="sticky top-24 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 shadow-sm">
            <FilterSidebar />
          </div>
        </aside>

        {isMobileFilterOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsMobileFilterOpen(false)} />
            <div className="relative w-80 max-w-[80vw] h-full bg-white dark:bg-gray-900 p-5 overflow-y-auto animate-in slide-in-from-left">
              <FilterSidebar />
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
              {[...Array(10)].map((_, i) => <div key={i} className="animate-pulse bg-gray-200 dark:bg-gray-800 rounded-xl h-56 sm:h-64"></div>)}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-20 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 shadow-sm">
              <p className="text-gray-500 dark:text-gray-400 mb-3">{t("filters.no_match")}</p>
              <button onClick={clearFilters} className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline">{t("filters.clear_all")}</button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                {products.map((p) => <ProductCard key={`all-${p.id}`} product={p} onClick={() => navigate(`/product/${p.slug}`)} />)}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 mt-10 mb-4">
                  <button disabled={page <= 1} onClick={() => updateParam("page", String(page - 1))} className="p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"><ChevronLeft size={18} /></button>
                  <span className="text-sm text-gray-600 dark:text-gray-400 px-2 font-medium">{t("filters.page")} <span className="text-gray-900 dark:text-gray-100">{page}</span> {t("filters.of")} <span className="text-gray-900 dark:text-gray-100">{totalPages}</span></span>
                  <button disabled={page >= totalPages} onClick={() => updateParam("page", String(page + 1))} className="p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"><ChevronRight size={18} /></button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}