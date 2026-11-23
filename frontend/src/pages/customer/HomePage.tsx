import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import ProductCard from "../../components/ProductCard";
import { useAuth } from "../../context/AuthContext";
import { ChevronLeft, ChevronRight, X, SlidersHorizontal } from "lucide-react";
import Login from "../auth/Login";
import Register from "../auth/Register";

export type Product = {
  images: any;
  id: string;
  name: string;
  slug: string;
  price: string;
  discount_price: string | null;
  current_price: string;
  category: string | null;
  category_slug: string | null;
  brand: string;
  primary_image: string | null;
  average_rating: { average: number; count: number };
  availability: { state: "in" | "low" | "out"; stock: number; reorder_level: number; can_buy: boolean };
};

type Category = { id: string; name: string; slug: string };

export default function HomePage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isProfileReady } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);

  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "newest";
  const minPrice = params.get("min_price") || "";
  const maxPrice = params.get("max_price") || "";
  const inStock = params.get("in_stock") === "true";
  const minRating = params.get("min_rating") || "";
  const page = parseInt(params.get("page") || "1", 10);
  const pageSize = 12;

  const authMode = params.get("auth") as "login" | "register" | null;

  const closeAuth = () => {
    const p = new URLSearchParams(params);
    p.delete("auth");
    setParams(p);
  };

  useEffect(() => {
    if (!user) return;
    if (user.must_change_password) {
      navigate("/change-password", { replace: true });
      return;
    }
    if (user.role === "customer" && !isProfileReady) {
      navigate("/complete-profile", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  // FIX: Determine the language once and pass it to both API calls
  const currentLang = i18n.language.startsWith("am") ? "am" : "en";

  useEffect(() => {
    api.get("/store/categories/", { headers: { "Accept-Language": currentLang } })
       .then(({ data }) => setCategories(data))
       .catch(() => {});
  }, [currentLang]);

  useEffect(() => {
    setLoading(true);
    api
      .get("/store/products/", {
        params: {
          search, category, sort, min_price: minPrice, max_price: maxPrice,
          in_stock: inStock ? "true" : undefined,
          min_rating: minRating, page, page_size: pageSize
        },
        headers: { "Accept-Language": currentLang } // Send explicitly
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
  const activeCategoryName = categories.find((c) => c.slug === category)?.name || t("common.all_products");

  const FilterSidebar = () => (
    <div className="w-full flex flex-col gap-6">
      <div className="flex items-center justify-between md:hidden mb-2">
        <h5 className="text-lg font-bold">{t("filters.title")}</h5>
        <button onClick={() => setIsMobileFilterOpen(false)} className="p-2 bg-gray-100 rounded-full dark:bg-gray-800"><X size={18}/></button>
      </div>
      <div>
        <h3 className="text-sm font-semibold mb-3">{t("filters.price")}</h3>
        <div className="flex items-center gap-2">
          <input type="number" placeholder={t("filters.min")} value={minPrice} onChange={(e) => updateParam("min_price", e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 outline-none focus:border-blue-500" />
          <span className="text-gray-400">-</span>
          <input type="number" placeholder={t("filters.max")} value={maxPrice} onChange={(e) => updateParam("max_price", e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 outline-none focus:border-blue-500" />
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold mb-3">{t("filters.availability")}</h3>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="checkbox" checked={inStock} onChange={(e) => updateParam("in_stock", e.target.checked ? "true" : null)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
          {t("filters.in_stock_only")}
        </label>
      </div>
      <div>
        <h3 className="text-sm font-semibold mb-3">{t("filters.min_rating")}</h3>
        <div className="flex flex-col gap-2">
          {[4, 3, 2, 1].map((r) => (
            <label key={r} className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="radio" name="rating" checked={minRating === String(r)} onChange={() => updateParam("min_rating", String(r))} className="text-blue-600 focus:ring-blue-500" />
              <div className="flex text-yellow-500 text-xs">
                {[...Array(5)].map((_, i) => <span key={i} className={i < r ? "" : "text-gray-300"}>★</span>)}
                <span className="ml-1 text-gray-600 dark:text-gray-400">{t("filters.up")}</span>
              </div>
            </label>
          ))}
          {minRating && (
            <button onClick={() => updateParam("min_rating", null)} className="text-xs text-red-500 text-left mt-1 hover:underline">
              {t("filters.clear_rating")}
            </button>
          )}
        </div>
      </div>
      <button onClick={clearFilters} className="w-full py-2 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700 transition">
        {t("filters.reset_all")}
      </button>
    </div>
  );

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 pb-4">
      {authMode && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 backdrop-blur-sm overflow-y-auto p-4 sm:p-6">
          <div className="relative w-full max-w-[420px] bg-white dark:bg-gray-900 rounded-2xl shadow-xl mt-10 sm:mt-20">
            <button onClick={closeAuth} className="absolute top-3 right-3 z-50 p-2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"><X className="w-5 h-5" /></button>
            <div className="flex">
              {authMode === "login" ? <Login isModal={true} onClose={closeAuth} /> : <Register isModal={true} onClose={closeAuth} />}
            </div>
          </div>
        </div>
      )}

      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h6 className="text-2xl font-bold text-gray-900 dark:text-white">
            {search ? `${t("filters.search_for")} "${search}"` : activeCategoryName}
          </h6>
        </div>
        <button onClick={() => setIsMobileFilterOpen(true)} className="md:hidden flex items-center justify-center gap-2 bg-white dark:bg-gray-900 border border-gray-300 dark:border-gray-700 py-2 px-4 rounded-lg font-medium shadow-sm">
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
              {[...Array(10)].map((_, i) => (
                <div key={i} className="animate-pulse bg-gray-200 dark:bg-gray-800 rounded-xl h-56 sm:h-64"></div>
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-20 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 shadow-sm">
              <p className="text-gray-500 dark:text-gray-400 mb-3">{t("filters.no_match")}</p>
              <button onClick={clearFilters} className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline">{t("filters.clear_all")}</button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} onClick={() => navigate(`/product/${p.slug}`)} />
                ))}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 mt-10 mb-4">
                  <button disabled={page <= 1} onClick={() => updateParam("page", String(page - 1))} className="p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"><ChevronLeft size={18} /></button>
                  <span className="text-sm text-gray-600 dark:text-gray-400 px-2 font-medium">{t("filters.page")} <span className="text-gray-900 dark:text-gray-100">{page}</span> {t("filters.of")} <span className="text-gray-900 dark:text-gray-100">{totalPages}</span></span>
                  <button disabled={page >= totalPages} onClick={() => updateParam("page", String(page + 1))} className="p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"><ChevronRight size={18} /></button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}