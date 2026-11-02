import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import ProductCard from "../../components/ProductCard";
import { useAuth } from "../../context/AuthContext";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Login from "../auth/Login";       
import Register from "../auth/Register"; 

export type Product = {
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
  availability: {
    state: "in" | "low" | "out";
    stock: number;
    reorder_level: number;
    can_buy: boolean;
  };
};
type Category = { id: string; name: string; slug: string };

export default function HomePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isProfileReady } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);

  const search = params.get("search") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "newest";
  const minPrice = params.get("min_price") || "";
  const maxPrice = params.get("max_price") || "";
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

  useEffect(() => {
    api.get("/store/categories/").then(({ data }) => setCategories(data)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .get("/store/products/", {
        params: { search, category, sort, min_price: minPrice, max_price: maxPrice, page, page_size: pageSize },
      })
      .then(({ data }) => {
        setProducts(data.results);
        setTotalCount(data.count);
      })
      .finally(() => setLoading(false));
  }, [search, category, sort, minPrice, maxPrice, page]);

  const updatePage = (newPage: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(newPage));
    setParams(next);
  };

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    next.set("page", "1");
    setParams(next);
  };

  const totalPages = Math.ceil(totalCount / pageSize);
  const activeCategoryName = categories.find((c) => c.slug === category)?.name || "All Products";

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 pb-4">
      
      {/* ---------- CLEAN AUTH MODAL ---------- */}
      {authMode && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 backdrop-blur-sm overflow-y-auto p-4 sm:p-6">
          <div className="relative w-full max-w-[400px] bg-white dark:bg-gray-900 rounded-2xl shadow-xl mt-10 sm:mt-20">
            
            <button 
              onClick={closeAuth}
              className="absolute top-3 right-3 z-50 p-2 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex">
              {authMode === "login" ? (
                <Login isModal={true} onClose={closeAuth} />
              ) : (
                <Register isModal={true} onClose={closeAuth} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------- BACKGROUND CONTENT ---------- */}
      <div className="mb-6 flex flex-col gap-1">
        <h6 className="text-2xl font-bold text-gray-900 dark:text-white">
          {search ? `Search results for "${search}"` : activeCategoryName}
        </h6>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Showing {totalCount} {totalCount === 1 ? 'product' : 'products'}
        </p>
      </div>

      <main>
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {[...Array(10)].map((_, i) => (
              <div key={i} className="animate-pulse bg-gray-200 dark:bg-gray-800 rounded-xl h-56 sm:h-64"></div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-20 bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 shadow-sm">
            <p className="text-gray-500 dark:text-gray-400 mb-3">No products match your current filters.</p>
            <button onClick={clearFilters} className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 hover:underline">
              Clear all filters
            </button>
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
                <button
                  disabled={page <= 1}
                  onClick={() => updatePage(page - 1)}
                  className="p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
                >
                  <ChevronLeft size={18} />
                </button>
                <span className="text-sm text-gray-600 dark:text-gray-400 px-2 font-medium">
                  Page <span className="text-gray-900 dark:text-gray-100">{page}</span> of <span className="text-gray-900 dark:text-gray-100">{totalPages}</span>
                </span>
                <button
                  disabled={page >= totalPages}
                  onClick={() => updatePage(page + 1)}
                  className="p-2.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors shadow-sm"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}