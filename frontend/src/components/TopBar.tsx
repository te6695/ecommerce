import { Link, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useCart } from "../hooks/useCart";
import { useTranslation } from "react-i18next";
import api from "../api/axios";
import ConfirmModal from "./ConfirmModal";

import {
  Search, Sun, Moon, ShoppingCart, User, LogOut, ChevronDown, Languages, 
  SlidersHorizontal, X, Filter, Camera, Loader2
} from "lucide-react";

type Category = { id: string; name: string; slug: string };

export default function TopBar() {
  const { user, isProfileReady, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { count } = useCart();
  const { t, i18n } = useTranslation();

  const [q, setQ] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();

  // Global Filter & Sort states
  const [showFilters, setShowFilters] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  
  // Category states
  const [categories, setCategories] = useState<Category[]>([]);
  const [showCategories, setShowCategories] = useState(false);
  const categoryRef = useRef<HTMLDivElement>(null);

  // Image Search state
  const [isSearchingImage, setIsSearchingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const minPrice = params.get("min_price") || "";
  const maxPrice = params.get("max_price") || "";
  const category = params.get("category") || "";
  const sort = params.get("sort") || "newest";
  const isHome = location.pathname === "/";

  const showCustomerNav = user?.role === "customer" && isProfileReady;
  const showGuestOrReady = !user || showCustomerNav;

  useEffect(() => {
    api.get("/store/categories/").then(({ data }) => setCategories(data)).catch(() => {});
  }, []);

  const toggleLanguage = () => {
    i18n.changeLanguage(i18n.language === "en" ? "am" : "en");
  };

  // --- Text Search ---
  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    const next = new URLSearchParams(params);
    next.set("search", q);
    next.set("page", "1");
    navigate({ pathname: "/", search: next.toString() });
  };

    // --- Image Search ---
  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      return;
    }

    setIsSearchingImage(true);
    
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      
      try {
        const { data } = await api.post("/store/products/search-by-image/", {
          image: base64String
        });

        // Check if the backend found a match
        if (data.matched_product_slug) {
           navigate(`/product/${data.matched_product_slug}`);
        } else {
           // Backend responded, but no match was found
           alert(data.message || "No visually matching products found. Try a different image or search by text.");
        }
      } catch (err: any) {
        console.error("Image Search Error:", err);
        alert(err?.response?.data?.error || "Image search failed. Please try again.");
      } finally {
        setIsSearchingImage(false);
        if (fileInputRef.current) fileInputRef.current.value = ""; // reset input
      }
    };
    reader.readAsDataURL(file);
  };
  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set("page", "1");
    setParams(next);
    if (!isHome) navigate({ pathname: "/", search: next.toString() });
  };

  const clearFilters = () => {
    const next = new URLSearchParams(params);
    next.delete("min_price");
    next.delete("max_price");
    next.set("page", "1");
    setParams(next);
  };

  const openAuth = (mode: "login" | "register") => {
    const p = new URLSearchParams(location.search);
    p.set("auth", mode);
    navigate({ pathname: "/", search: p.toString() });
    setMenuOpen(false);
  };

  const handleMouseEnter = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMenuOpen(true);
  };
  const handleMouseLeave = () => {
    closeTimer.current = setTimeout(() => setMenuOpen(false), 150);
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) setShowFilters(false);
      if (categoryRef.current && !categoryRef.current.contains(e.target as Node)) setShowCategories(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("mousedown", onClick);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  const doLogout = () => {
    setConfirmLogout(false);
    setMenuOpen(false);
    logout();
    navigate("/");
  };

  const activeCategoryName = categories.find((c) => c.slug === category)?.name || t("nav.browse", "Browse");

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
        <div className="w-full px-3 sm:px-4 py-2.5 sm:py-3 flex items-center gap-2 sm:gap-4 flex-wrap sm:flex-nowrap">
          
          {/* Left Side: Category & Search */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            
            {/* Category Dropdown */}
            {isHome && (
              <div className="relative shrink-0" ref={categoryRef}>
                <button
                  onClick={() => setShowCategories((v) => !v)}
                  className="flex items-center gap-1.5 whitespace-nowrap px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                >
                  <span className="hidden md:inline">{activeCategoryName}</span>
                  <Filter size={15} className="md:hidden" />
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showCategories ? "rotate-180" : ""}`} />
                </button>

                {showCategories && (
                  <div className="absolute left-0 top-full mt-2 z-50 w-64 max-h-80 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150">
                    <button
                      onClick={() => { updateParam("category", ""); setShowCategories(false); }}
                      className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                        !category ? "text-blue-600 dark:text-blue-400 font-semibold bg-blue-50/50 dark:bg-blue-900/10" : "text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      {t("nav.browse", "Browse")} (All)
                    </button>
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => { updateParam("category", c.slug); setShowCategories(false); }}
                        className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                          category === c.slug ? "text-blue-600 dark:text-blue-400 font-semibold bg-blue-50/50 dark:bg-blue-900/10" : "text-gray-700 dark:text-gray-200"
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Search Form with Image Upload */}
            <form onSubmit={onSearch} className="flex-1 min-w-0">
              <div className="relative flex items-center">
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("nav.search_placeholder")}
                  className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-full pl-9 sm:pl-10 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-400 dark:placeholder-gray-500"
                />
                <Search className="absolute left-3 top-2.5 text-gray-400 w-4 h-4 pointer-events-none" />
                
                {/* Image Search Input & Button */}
                <input 
                  type="file" 
                  accept="image/*" 
                  className="hidden" 
                  ref={fileInputRef} 
                  onChange={handleImageSelect} 
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSearchingImage}
                  title="Search by Image"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors disabled:opacity-50"
                >
                  {isSearchingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </button>
              </div>
            </form>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 ml-auto shrink-0 w-full sm:w-auto justify-end mt-2 sm:mt-0">
            
            {isHome && (
              <select
                value={sort}
                onChange={(e) => updateParam("sort", e.target.value)}
                className="hidden md:block border rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 outline-none focus:ring-2 focus:ring-blue-500/50 text-gray-900 dark:text-gray-100 cursor-pointer"
              >
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Top Rated</option>
              </select>
            )}

            {isHome && (
              <div className="relative" ref={filterRef}>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${
                    showFilters || minPrice || maxPrice
                      ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-900/30 dark:border-blue-700 dark:text-blue-300"
                      : "bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                  }`}
                >
                  <SlidersHorizontal size={15} />
                  <span className="hidden sm:inline">Filters</span>
                  {(minPrice || maxPrice) && <span className="flex h-2 w-2 rounded-full bg-blue-500 ml-0.5"></span>}
                </button>

                {showFilters && (
                  <div className="absolute right-0 top-full mt-2 z-50 w-[calc(100vw-2rem)] sm:w-80 p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex items-center justify-between mb-4 border-b border-gray-100 dark:border-gray-800 pb-2">
                      <h3 className="font-semibold text-sm text-gray-900 dark:text-white">Filters</h3>
                      <button onClick={() => setShowFilters(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                        <X size={16} />
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Min Price</label>
                          <input
                            type="number"
                            placeholder="0 ETB"
                            value={minPrice}
                            onChange={(e) => updateParam("min_price", e.target.value)}
                            className="w-full border rounded-lg px-3 py-1.5 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500/50 outline-none text-gray-900 dark:text-gray-100"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5 uppercase tracking-wider">Max Price</label>
                          <input
                            type="number"
                            placeholder="Any"
                            value={maxPrice}
                            onChange={(e) => updateParam("max_price", e.target.value)}
                            className="w-full border rounded-lg px-3 py-1.5 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500/50 outline-none text-gray-900 dark:text-gray-100"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <button onClick={clearFilters} className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300">
                          Reset all
                        </button>
                        <button onClick={() => setShowFilters(false)} className="bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm">
                          Apply
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {showGuestOrReady && (
              <Link
                to="/cart"
                className="relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400"
                title={t("nav.cart")}
              >
                <ShoppingCart className="w-4 h-4" />
                {count > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                    {count}
                  </span>
                )}
              </Link>
            )}

            <div
              className="relative"
              ref={menuRef}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:text-blue-600 px-1.5 sm:px-2 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <User className="w-4 h-4" />
                <span className="hidden sm:inline">Account</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full pt-2 w-56 z-50">
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg overflow-hidden">
                    {user ? (
                      <>
                        <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800">
                          <p className="text-sm font-semibold truncate">{user.full_name || user.email}</p>
                          <p className="text-xs text-gray-500 truncate">{user.email}</p>
                        </div>

                        {(showCustomerNav || user.role !== "customer") && (
                          <Link
                            to={user.role === "customer" ? "/profile" : "/staff/profile"}
                            onClick={() => setMenuOpen(false)}
                            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                          >
                            <User className="w-4 h-4" />
                            {t("nav.profile")}
                          </Link>
                        )}

                        <button onClick={toggle} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
                          {theme === "dark" ? <><Sun className="w-4 h-4 text-amber-500" />{t("nav.light_mode")}</> : <><Moon className="w-4 h-4 text-slate-700" />{t("nav.dark_mode")}</>}
                        </button>

                        <button onClick={toggleLanguage} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
                          <Languages className="w-4 h-4" />
                          {i18n.language === "en" ? "English (EN)" : "አማርኛ (አማ)"}
                        </button>

                        <button
                          onClick={() => { setMenuOpen(false); setConfirmLogout(true); }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 border-t border-gray-100 dark:border-gray-800"
                        >
                          <LogOut className="w-4 h-4" />
                          {t("nav.logout")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => openAuth("login")} className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
                          {t("nav.sign_in")}
                        </button>
                        <button onClick={() => openAuth("register")} className="w-full text-left px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30">
                          {t("nav.sign_up")}
                        </button>
                        <button onClick={toggleLanguage} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 border-t border-gray-100 dark:border-gray-800">
                          <Languages className="w-4 h-4" />
                          {i18n.language === "en" ? "English (EN)" : "አማርኛ (አማ)"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <ConfirmModal
        open={confirmLogout}
        title={t("nav.logout_confirm_title") || "Log out?"}
        message={t("nav.logout_confirm_message") || "Are you sure you want to log out of your account?"}
        confirmLabel={t("nav.logout") || "Log out"}
        cancelLabel="Cancel"
        danger
        onConfirm={doLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </>
  );
}