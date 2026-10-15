import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import api from "../../api/axios";
import ProductCard from "../../components/ProductCard";
import AuthPanel from "../../components/AuthPanel";
import { useAuth } from "../../context/AuthContext";
import { Filter, X, ChevronLeft, ChevronRight } from "lucide-react";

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
  stock: number;
};

type Category = { id: string; name: string; slug: string };

export default function HomePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isProfileReady } = useAuth();

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  // Pagination State
  const [totalCount, setTotalCount] = useState(0);
  const [showFilters, setShowFilters] = useState(false);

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

  // -----------------------------------------------------------------
  // Redirect incomplete customers / forced-password users away.
  // Guests and fully-onboarded customers stay here.
  // -----------------------------------------------------------------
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
    api.get("/store/categories/")
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api.get("/store/products/", {
      params: {
        search,
        category,
        sort,
        min_price: minPrice,
        max_price: maxPrice,
        page: page,
        page_size: pageSize,
      },
    })
    .then(({ data }) => {
      setProducts(data.results);
      setTotalCount(data.count);
    })
    .finally(() => setLoading(false));
  }, [search, category, sort, minPrice, maxPrice, page]);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);

    // Reset to page 1 on filter change
    if (key !== "page") next.set("page", "1");

    setParams(next);
  };

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (search) next.set("search", search);
    if (authMode) next.set("auth", authMode);
    next.set("page", "1");
    setParams(next);
  };

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div className="max-w-[1600px] mx-auto px-4 py-4">
      <div className={`grid gap-6 ${authMode ? "grid-cols-1 md:grid-cols-[360px_1fr]" : "grid-cols-1"}`}>

        {/* ---------- Auth panel ---------- */}
        {authMode && (
          <aside className="md:sticky md:top-20 md:self-start">
            <AuthPanel mode={authMode} onClose={closeAuth} />
          </aside>
        )}

        {/* ---------- Main content ---------- */}
        <div className="w-full">

          {/* TOOLBAR: Sticky Header for Filters & Sort */}
          {!authMode && (
            <div className="sticky top-0 z-20 bg-gray-50 dark:bg-gray-950 pt-2 pb-4 mb-4 border-b border-gray-200 dark:border-gray-800">
              <div className="flex flex-col gap-3">

                {/* Row 1: Categories Horizontal Scroll + Filter Toggle */}
                <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
                  <button
                    onClick={() => update("category", "")}
                    className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                      !category
                        ? "bg-blue-600 text-white"
                        : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                    }`}
                  >
                    All
                  </button>
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => update("category", c.slug)}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                        category === c.slug
                          ? "bg-blue-600 text-white"
                          : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>

                {/* Row 2: Title, Sort, Filter Button */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-bold whitespace-nowrap">
                      {search ? `Results for "${search}"` : "All products"}
                    </h2>
                    <span className="text-xs text-gray-500 bg-gray-200 dark:bg-gray-800 px-2 py-0.5 rounded-full">
                      {totalCount} items
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Filter Toggle Button */}
                    <button
                      onClick={() => setShowFilters(!showFilters)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded border text-sm transition-colors ${
                        showFilters || minPrice || maxPrice
                          ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-900/30 dark:border-blue-800 dark:text-blue-300"
                          : "bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300"
                      }`}
                    >
                      <Filter size={14} />
                      Filters
                      {(minPrice || maxPrice) && <span className="w-2 h-2 rounded-full bg-blue-500"></span>}
                    </button>

                    {/* Sort Dropdown */}
                    <select
                      value={sort}
                      onChange={(e) => update("sort", e.target.value)}
                      className="border rounded px-3 py-1.5 text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="newest">Newest</option>
                      <option value="price_asc">Price: Low → High</option>
                      <option value="price_desc">Price: High → Low</option>
                      <option value="rating">Top rated</option>
                    </select>
                  </div>
                </div>

                {/* Row 3: Collapsible Filter Panel */}
                {showFilters && (
                  <div className="mt-2 p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg flex flex-wrap items-end gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">Min Price (ETB)</label>
                      <input
                        type="number"
                        placeholder="0"
                        value={minPrice}
                        onChange={(e) => update("min_price", e.target.value)}
                        className="w-32 border rounded px-3 py-1.5 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-500 mb-1">Max Price (ETB)</label>
                      <input
                        type="number"
                        placeholder="Any"
                        value={maxPrice}
                        onChange={(e) => update("max_price", e.target.value)}
                        className="w-32 border rounded px-3 py-1.5 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700"
                      />
                    </div>
                    <button
                      onClick={clearFilters}
                      className="flex items-center gap-1 text-sm text-red-600 hover:text-red-700 px-2 py-1.5"
                    >
                      <X size={14} /> Clear Filters
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PRODUCT GRID */}
          <main>
            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {[...Array(10)].map((_, i) => (
                  <div key={i} className="animate-pulse bg-gray-200 dark:bg-gray-800 rounded-xl h-64"></div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="text-center py-20 bg-white dark:bg-gray-900 rounded-lg border border-dashed border-gray-300 dark:border-gray-700">
                <p className="text-gray-500 mb-4">No products match your filters.</p>
                <button onClick={clearFilters} className="text-blue-600 hover:underline">
                  Clear all filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                  {products.map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      onClick={() => navigate(`/product/${p.slug}`)}
                    />
                  ))}
                </div>

                {/* PAGINATION CONTROLS */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 mt-8 mb-4">
                    <button
                      disabled={page <= 1}
                      onClick={() => update("page", String(page - 1))}
                      className="p-2 rounded border border-gray-300 dark:border-gray-700 disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      <ChevronLeft size={16} />
                    </button>

                    <span className="text-sm text-gray-600 dark:text-gray-400 px-2">
                      Page <strong>{page}</strong> of <strong>{totalPages}</strong>
                    </span>

                    <button
                      disabled={page >= totalPages}
                      onClick={() => update("page", String(page + 1))}
                      className="p-2 rounded border border-gray-300 dark:border-gray-700 disabled:opacity-50 hover:bg-gray-100 dark:hover:bg-gray-800"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}