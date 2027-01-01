import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import {
  ChevronLeft, ChevronRight, X, SlidersHorizontal, Sparkles,
  Megaphone, PackageSearch, AlertCircle, Menu, ChevronDown,
} from "lucide-react";
import ProductCard from "../../components/ProductCard";
import RecommendationCard from "../../components/RecommendationCard";


export type Product = {
  images: any; id: string; name: string; slug: string; price: string;
  discount_price: string | null; current_price: string; category: string | null;
  category_slug: string | null; brand: string; primary_image: string | null;
  average_rating: { average: number; count: number };
  availability: { state: "in" | "low" | "out"; stock: number; reorder_level: number; can_buy: boolean };
  live_discount?: { percent_off: string; discounted_price: string; ends_at: string } | null;
};
type Ad = {
  id: string; product_slug: string; product_name: string; product_image: string | null;
  placement: string; title: string; subtitle: string; banner_image: string | null; is_live: boolean;
  discount_percent?: string | null; discount_price?: string | null;
};
type Category = { id: string; name: string; slug: string };

const PAGE_SIZE = 12;
const PRICE_DEBOUNCE_MS = 400;
const REC_LIMIT = 5;
const AD_AUTOPLAY_MS = 4000;

/** Debounce a value — prevents an API call per keystroke in price inputs. */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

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
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const adScrollRef = useRef<HTMLDivElement>(null);
  const mobileFilterRef = useRef<HTMLDivElement>(null);

  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "newest";
  const minRating = params.get("min_rating") || "";
  const inStock = params.get("in_stock") === "true";
  const rawPage = parseInt(params.get("page") || "1", 10);

  const [minPriceInput, setMinPriceInput] = useState(params.get("min_price") || "");
  const [maxPriceInput, setMaxPriceInput] = useState(params.get("max_price") || "");
  const debouncedMin = useDebouncedValue(minPriceInput, PRICE_DEBOUNCE_MS);
  const debouncedMax = useDebouncedValue(maxPriceInput, PRICE_DEBOUNCE_MS);

  useEffect(() => { setMinPriceInput(params.get("min_price") || ""); }, [params]);
  useEffect(() => { setMaxPriceInput(params.get("max_price") || ""); }, [params]);

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "page") next.set("page", "1");
        return next;
      }, { replace: true });
    },
    [setParams]
  );

  useEffect(() => {
    const current = params.get("min_price") || "";
    if (debouncedMin !== current) updateParam("min_price", debouncedMin || null);
  }, [debouncedMin]);

  useEffect(() => {
    const current = params.get("max_price") || "";
    if (debouncedMax !== current) updateParam("max_price", debouncedMax || null);
  }, [debouncedMax]);

  const clearFilters = useCallback(() => {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    next.set("page", "1");
    setParams(next, { replace: true });
    setMinPriceInput(""); setMaxPriceInput("");
  }, [search, setParams]);

  useEffect(() => {
    if (user && user.role === "customer" && !isProfileReady) {
      navigate("/complete-profile", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  useEffect(() => {
    const ctrl = new AbortController();
    api.get("/store/categories/", {
      headers: { "Accept-Language": currentLang },
      signal: ctrl.signal,
    })
      .then(({ data }) => setCategories(Array.isArray(data) ? data : []))
      .catch(() => { if (!ctrl.signal.aborted) setCategories([]); });
    return () => ctrl.abort();
  }, [currentLang]);

  useEffect(() => {
    const ctrl = new AbortController();
    api.get("/store/ads/active/", {
      params: { placement: "home_featured", limit: 10 },
      signal: ctrl.signal,
    })
      .then(({ data }) => { if (Array.isArray(data)) setAds(data); })
      .catch(() => { if (!ctrl.signal.aborted) setAds([]); });
    return () => ctrl.abort();
  }, []);

  // ── Ads carousel: dot-index based, auto-advance every 4 s ────────────
  const [activeAdIdx, setActiveAdIdx] = useState(0);
  const [adsPaused, setAdsPaused] = useState(false);

  useEffect(() => {
    if (activeAdIdx >= ads.length) setActiveAdIdx(0);
  }, [ads.length, activeAdIdx]);

  useEffect(() => {
    if (ads.length <= 1 || adsPaused) return;
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;
    const id = setInterval(() => {
      setActiveAdIdx((i) => (i + 1) % ads.length);
    }, AD_AUTOPLAY_MS);
    return () => clearInterval(id);
  }, [ads.length, adsPaused]);

  // Keep the active card scrolled into view whenever activeAdIdx changes
  useEffect(() => {
    const el = adScrollRef.current;
    if (!el) return;
    const child = el.children[activeAdIdx] as HTMLElement | undefined;
    if (!child) return;
    const target = child.offsetLeft - el.offsetLeft;
    el.scrollTo({ left: target, behavior: "smooth" });
  }, [activeAdIdx]);

  // ── Recommendations: re-fetch after auth hydrates, cap at 5 ──────────
  useEffect(() => {
    const ctrl = new AbortController();
    setRecLoading(true);
    api.get("/store/recommendations/", { signal: ctrl.signal })
      .then(({ data }) => {
        let list: Product[] = [];
        if (Array.isArray(data)) list = data;
        else if (data && Array.isArray(data.recommendations)) list = data.recommendations;
        const unique = Array.from(new Map(list.map((p) => [p.id, p])).values());
        setRecommendations(unique.slice(0, REC_LIMIT));
      })
      .catch(() => { if (!ctrl.signal.aborted) setRecommendations([]); })
      .finally(() => { if (!ctrl.signal.aborted) setRecLoading(false); });
    return () => ctrl.abort();
  }, [user?.id]);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    api.get("/store/products/", {
      params: {
        search: search || undefined,
        category: category || undefined,
        sort,
        min_price: params.get("min_price") || undefined,
        max_price: params.get("max_price") || undefined,
        in_stock: inStock ? "true" : undefined,
        min_rating: minRating || undefined,
        page,
        page_size: PAGE_SIZE,
      },
      headers: { "Accept-Language": currentLang },
      signal: ctrl.signal,
    })
      .then(({ data }) => {
        setProducts(Array.isArray(data.results) ? data.results : []);
        setTotalCount(Number(data.count) || 0);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setProducts([]);
        setError(err?.response?.data?.detail || t("filters.load_error", "Could not load products. Please try again."));
      })
      .finally(() => { if (!ctrl.signal.aborted) setLoading(false); });
    return () => ctrl.abort();
  }, [search, category, sort, params, inStock, minRating, page, currentLang, t]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  useEffect(() => {
    if (!loading && totalPages > 0 && page > totalPages) {
      updateParam("page", String(totalPages));
    }
  }, [loading, page, totalPages, updateParam]);

  useEffect(() => {
    if (!isMobileFilterOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIsMobileFilterOpen(false); };
    document.addEventListener("keydown", onKey);
    setTimeout(() => mobileFilterRef.current?.querySelector<HTMLElement>("button, input, select, [tabindex]")?.focus(), 0);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [isMobileFilterOpen]);

  const filterSidebar = useMemo(
    () => (
      <FilterSidebar
        t={t}
        minPrice={minPriceInput}
        maxPrice={maxPriceInput}
        onMinPrice={setMinPriceInput}
        onMaxPrice={setMaxPriceInput}
        inStock={inStock}
        onInStock={(v) => updateParam("in_stock", v ? "true" : null)}
        minRating={minRating}
        onMinRating={(v) => updateParam("min_rating", v)}
        onClearRating={() => updateParam("min_rating", null)}
        onReset={clearFilters}
        onClose={() => setIsMobileFilterOpen(false)}
      />
    ),
    [t, minPriceInput, maxPriceInput, inStock, minRating, updateParam, clearFilters]
  );

  const goToAd = (idx: number) => {
    if (idx < 0) setActiveAdIdx(ads.length - 1);
    else if (idx >= ads.length) setActiveAdIdx(0);
    else setActiveAdIdx(idx);
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-4">
      <div className="sr-only">
        <h1>{t("dashboard.title", "Shop")}</h1>
      </div>

      {/* ── Ads ───────────────────────────────────────────────────────── */}
      {ads.length > 0 && (
        <section
          aria-labelledby="ads-heading"
          className="mb-8 sm:mb-12 relative group"
          onMouseEnter={() => setAdsPaused(true)}
          onMouseLeave={() => setAdsPaused(false)}
          onFocusCapture={() => setAdsPaused(true)}
          onBlurCapture={() => setAdsPaused(false)}
        >
          <div className="flex items-center justify-between mb-3 sm:mb-4 px-1">
            <h2 id="ads-heading" className="text-lg sm:text-2xl font-black flex items-center gap-2 text-gray-900 dark:text-white">
              <Megaphone className="w-5 h-5 sm:w-6 sm:h-6 text-red-500 shrink-0" aria-hidden="true" />
              <span className="truncate">{t("product.featured", "Sponsored Highlights")}</span>
            </h2>
          </div>

          <div className="relative">
            {ads.length > 1 && (
              <>
                <button
                  aria-label={t("common.scroll_left", "Previous ad")}
                  onClick={() => goToAd(activeAdIdx - 1)}
                  className="absolute left-0 top-1/2 -translate-y-1/2 z-20 bg-white/90 shadow-xl border border-gray-200 hover:bg-white rounded-full p-2.5 dark:bg-gray-800/90 dark:border-gray-700 dark:hover:bg-gray-700 transition -ml-2 sm:-ml-4 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <ChevronLeft size={24} className="text-gray-700 dark:text-gray-200" />
                </button>
                <button
                  aria-label={t("common.scroll_right", "Next ad")}
                  onClick={() => goToAd(activeAdIdx + 1)}
                  className="absolute right-0 top-1/2 -translate-y-1/2 z-20 bg-white/90 shadow-xl border border-gray-200 hover:bg-white rounded-full p-2.5 dark:bg-gray-800/90 dark:border-gray-700 dark:hover:bg-gray-700 transition -mr-2 sm:-mr-4 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <ChevronRight size={24} className="text-gray-700 dark:text-gray-200" />
                </button>
              </>
            )}

            <div
              ref={adScrollRef}
              className="flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory scrollbar-hide pb-2 pt-1 px-1"
              role="region"
              aria-label={t("product.featured", "Sponsored Highlights")}
            >
              {ads.map((ad, idx) => (
                <button
                  key={ad.id}
                  onClick={() => navigate(`/product/${ad.product_slug}`)}
                  className={`text-left cursor-pointer group/card relative rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-800 bg-gradient-to-br from-gray-900 to-gray-800 hover:shadow-2xl transition-all duration-500 shrink-0 w-full sm:w-[calc(50%-8px)] lg:w-[calc(33.333%-11px)] snap-start aspect-[16/9] ${
                    idx === activeAdIdx ? "opacity-100" : "opacity-90"
                  }`}
                >
                  {(ad.banner_image || ad.product_image) && (
                    <img
                      src={ad.banner_image || ad.product_image || ""}
                      alt={ad.product_name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover/card:scale-110 transition-transform duration-500 opacity-90"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

                  {/* LEFT-ALIGNED text block that slides in from the hidden edge */}
                  <div className="absolute bottom-3 sm:bottom-4 left-3 sm:left-4 right-3 sm:right-4 text-white">
                    <div
                      key={`txt-${ad.id}-${idx === activeAdIdx}`}
                      className={`flex flex-col items-start gap-0.5 ${
                        idx === activeAdIdx
                          ? "animate-[slideInLeft_500ms_ease-out]"
                          : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 max-w-full">
                        <p className="text-sm sm:text-lg font-bold truncate drop-shadow-lg leading-tight">
                          {ad.title || ad.product_name}
                        </p>
                        {ad.discount_percent && (
                          <span className="bg-red-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded shadow shrink-0">
                            -{Math.round(Number(ad.discount_percent))}%
                          </span>
                        )}
                      </div>
                      {ad.subtitle && (
                        <p className="text-[11px] sm:text-xs text-gray-300 truncate drop-shadow-md mt-0.5">
                          {ad.subtitle}
                        </p>
                      )}
                      {ad.discount_price && (
                        <p className="text-emerald-400 font-bold mt-1 text-xs sm:text-sm">
                          {Number(ad.discount_price).toFixed(2)} {t("common.etb", "ETB")}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Dot pagination */}
            {ads.length > 1 && (
              <div
                className="flex items-center justify-center gap-2 mt-2"
                role="tablist"
                aria-label={t("product.featured", "Sponsored Highlights")}
              >
                {ads.map((ad, idx) => (
                  <button
                    key={`dot-${ad.id}`}
                    role="tab"
                    aria-selected={idx === activeAdIdx}
                    aria-label={`${t("common.go_to_slide", "Go to slide")} ${idx + 1}`}
                    onClick={() => goToAd(idx)}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      idx === activeAdIdx
                        ? "w-6 bg-gray-900 dark:bg-white"
                        : "w-2 bg-gray-300 dark:bg-gray-600 hover:bg-gray-400 dark:hover:bg-gray-500"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── Recommendations ───────────────────────────────────────────── */}
      {(recLoading || recommendations.length > 0) && (
        <section
          aria-labelledby="rec-heading"
          className="mb-8 sm:mb-10 bg-gray-50 dark:bg-gray-900/50 rounded-2xl p-3 sm:p-5 lg:p-6 border border-gray-200 dark:border-gray-800 shadow-sm"
        >
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <div className="min-w-0">
              <h2
                id="rec-heading"
                className="text-base sm:text-lg font-semibold flex items-center gap-2 text-gray-900 dark:text-white"
              >
                <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" aria-hidden="true" />
                <span className="truncate">{t("dashboard.recommended", "Picked for You")}</span>
              </h2>
              <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 mt-1">
                {t("common.based_on_history", "Based on your browsing history")}
              </p>
            </div>
          </div>

          {recLoading ? (
            <div
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3"
              role="status"
              aria-live="polite"
            >
              {Array.from({ length: REC_LIMIT }).map((_, i) => (
                <div
                  key={i}
                  className="animate-pulse bg-gray-200 dark:bg-gray-800 rounded-lg aspect-[4/3]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
              {recommendations.map((p) => (
                <div key={`rec-${p.id}`} className="min-w-0">
                  <RecommendationCard
                    product={p}
                    onClick={() => navigate(`/product/${p.slug}`)}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── Toolbar ───────────────────────────────────────────────────── */}
      <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 border-b border-gray-200 dark:border-gray-800 pb-3 sm:pb-4">
        <div className="flex items-center gap-4">
          <div className="hidden md:block">
            <AllCategoriesDropdown
              categories={categories}
              currentCategory={category}
              onSelect={(slug) => updateParam("category", slug)}
              t={t}
            />
          </div>

          <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400" role="status" aria-live="polite">
            {loading
              ? t("filters.loading", "Loading products…")
              : t("filters.products", "{{count}} products", { count: totalCount })}
          </p>
        </div>

        <button
          onClick={() => setIsMobileFilterOpen(true)}
          className="md:hidden flex items-center justify-center gap-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white py-2 px-4 rounded-lg font-medium shadow-sm w-full sm:w-auto"
          aria-haspopup="dialog"
          aria-expanded={isMobileFilterOpen}
        >
          <SlidersHorizontal size={16} aria-hidden="true" /> {t("filters.title", "Filters")}
        </button>
      </div>

      <div className="flex gap-4 lg:gap-6">
        <aside className="hidden md:block w-56 lg:w-64 shrink-0" aria-label={t("filters.title", "Filters")}>
          <div className="sticky top-24 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 lg:p-5 shadow-sm">
            {filterSidebar}
          </div>
        </aside>

        {isMobileFilterOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label={t("filters.title", "Filters")}>
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsMobileFilterOpen(false)} />
            <div
              ref={mobileFilterRef}
              className="relative w-80 max-w-[85vw] h-full bg-white dark:bg-gray-900 p-4 sm:p-5 overflow-y-auto animate-in slide-in-from-left"
            >
              {filterSidebar}
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0">
          {error ? (
            <div className="text-center py-12 sm:py-16 bg-white dark:bg-gray-900 rounded-xl border border-red-200 dark:border-red-900 shadow-sm" role="alert">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" aria-hidden="true" />
              <p className="text-gray-700 dark:text-gray-300 mb-3 px-4 text-sm sm:text-base">{error}</p>
              <button
                onClick={() => setParams(new URLSearchParams(params), { replace: true })}
                className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline"
              >
                {t("filters.retry", "Retry")}
              </button>
            </div>
          ) : loading ? (
            <div
              className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3 lg:gap-4"
              role="status"
              aria-live="polite"
              aria-label={t("filters.loading", "Loading products…")}
            >
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="animate-pulse bg-gray-200 dark:bg-gray-800 rounded-xl h-48 sm:h-56 lg:h-64" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-16 sm:py-20 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 shadow-sm">
              <PackageSearch className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" aria-hidden="true" />
              <p className="text-gray-500 dark:text-gray-400 mb-3 px-4 text-sm sm:text-base">{t("filters.no_match", "No products match your filters.")}</p>
              <button onClick={clearFilters} className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline">
                {t("filters.clear_all", "Clear all filters")}
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3 lg:gap-4">
                {products.map((p) => (
                  <ProductCard key={`all-${p.id}`} product={p} onClick={() => navigate(`/product/${p.slug}`)} />
                ))}
              </div>

              {totalPages > 1 && (
                <nav className="flex items-center justify-center gap-2 sm:gap-3 mt-8 sm:mt-10 mb-4" aria-label={t("filters.pagination", "Pagination")}>
                  <button
                    disabled={page <= 1}
                    onClick={() => updateParam("page", String(page - 1))}
                    aria-label={t("filters.previous_page", "Previous page")}
                    className="p-2 sm:p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <span className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 px-2 font-medium">
                    {t("filters.page", "Page")} <span className="text-gray-900 dark:text-gray-100">{page}</span>{" "}
                    {t("filters.of", "of")} <span className="text-gray-900 dark:text-gray-100">{totalPages}</span>
                  </span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => updateParam("page", String(page + 1))}
                    aria-label={t("filters.next_page", "Next page")}
                    className="p-2 sm:p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
                  >
                    <ChevronRight size={18} />
                  </button>
                </nav>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* AllCategoriesDropdown — Hover/Click accessible dropdown                    */
/* ────────────────────────────────────────────────────────────────────────── */
function AllCategoriesDropdown({
  categories,
  currentCategory,
  onSelect,
  t,
}: {
  categories: Category[];
  currentCategory: string;
  onSelect: (slug: string | null) => void;
  t: TFunction;
})  {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div
      ref={dropdownRef}
      className="relative inline-block text-left z-40"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={isOpen}
        className="flex items-center gap-2 h-9 px-3 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <Menu className="w-4 h-4 text-gray-500" aria-hidden="true" />
        <span>{t("product.all")}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          className="absolute left-0 mt-1 w-56 origin-top-left bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl ring-1 ring-black/5 animate-[fadeIn_140ms_ease-out]"
          role="menu"
          aria-orientation="vertical"
        >
          <div className="py-1 max-h-[70vh] overflow-y-auto scrollbar-hide">
            <button
              onClick={() => {
                onSelect(null);
                setIsOpen(false);
              }}
              className={`w-full text-left px-4 py-2.5 text-sm font-medium transition-colors ${
                !currentCategory
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                  : "text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
              }`}
              role="menuitem"
            >
              {t("product.all", "All Products")}
            </button>

            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  onSelect(c.slug);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${
                  currentCategory === c.slug
                    ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-900/30 dark:text-blue-300"
                    : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                }`}
                role="menuitem"
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* FilterSidebar — Category section REMOVED to prevent repetition            */
/* ────────────────────────────────────────────────────────────────────────── */
type FilterSidebarProps = {
  t: TFunction;
  minPrice: string;
  maxPrice: string;
  onMinPrice: (v: string) => void;
  onMaxPrice: (v: string) => void;
  inStock: boolean;
  onInStock: (v: boolean) => void;
  minRating: string;
  onMinRating: (v: string) => void;
  onClearRating: () => void;
  onReset: () => void;
  onClose: () => void;
};

function FilterSidebar(p: FilterSidebarProps) {
  const { t } = p;
  return (
    <div className="w-full flex flex-col gap-5 sm:gap-6">
      <div className="flex items-center justify-between md:hidden mb-1 sm:mb-2">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t("filters.title", "Filters")}</h3>
        <button
          onClick={p.onClose}
          aria-label={t("common.close", "Close filters")}
          className="p-2 bg-gray-100 rounded-full dark:bg-gray-800 text-gray-600 dark:text-gray-300"
        >
          <X size={18} />
        </button>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("filters.price", "Price")}</h3>
        <div className="flex items-center gap-2">
          <input
            type="number" inputMode="numeric" placeholder={t("filters.min", "Min")}
            value={p.minPrice} onChange={(e) => p.onMinPrice(e.target.value)}
            aria-label={t("filters.min_price", "Minimum price")}
            className="w-full min-w-0 border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-white border-gray-300 dark:border-gray-700 outline-none focus:border-blue-500"
          />
          <span className="text-gray-400 shrink-0" aria-hidden="true">-</span>
          <input
            type="number" inputMode="numeric" placeholder={t("filters.max", "Max")}
            value={p.maxPrice} onChange={(e) => p.onMaxPrice(e.target.value)}
            aria-label={t("filters.max_price", "Maximum price")}
            className="w-full min-w-0 border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 text-gray-900 dark:text-white border-gray-300 dark:border-gray-700 outline-none focus:border-blue-500"
          />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("filters.availability", "Availability")}</h3>
        <label className="flex items-center gap-2 text-sm cursor-pointer text-gray-700 dark:text-gray-300">
          <input
            type="checkbox" checked={p.inStock} onChange={(e) => p.onInStock(e.target.checked)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600"
          />
          {t("filters.in_stock_only", "In stock only")}
        </label>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold mb-3 text-gray-900 dark:text-white">{t("filters.min_rating", "Minimum rating")}</legend>
        <div className="flex flex-col gap-2">
          {[4, 3, 2, 1].map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm cursor-pointer text-gray-700 dark:text-gray-300">
              <input
                type="radio" name="rating" checked={p.minRating === String(r)}
                onChange={() => p.onMinRating(String(r))}
                className="text-blue-600 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-600"
              />
              <div className="flex text-yellow-500 text-xs" aria-hidden="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <span key={i} className={i < r ? "" : "text-gray-300 dark:text-gray-600"}>★</span>
                ))}
              </div>
              <span className="text-gray-600 dark:text-gray-400">{t("filters.up", "& up")}</span>
            </label>
          ))}
          {p.minRating && (
            <button onClick={p.onClearRating} className="text-xs text-red-500 text-left mt-1 hover:underline">
              {t("filters.clear_rating", "Clear rating")}
            </button>
          )}
        </div>
      </fieldset>

      <button
        onClick={p.onReset}
        className="w-full py-2 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition"
      >
        {t("filters.reset_all", "Reset all filters")}
      </button>
    </div>
  );
}