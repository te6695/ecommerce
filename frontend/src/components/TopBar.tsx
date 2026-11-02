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
  SlidersHorizontal, X, Filter, Camera, Loader2, Menu,
} from "lucide-react";

type Category = { id: string; name: string; slug: string };

type Props = {
  onMenuClick?: () => void;
  showMenu?: boolean;
};

export default function TopBar({ onMenuClick, showMenu }: Props) {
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

  const [showFilters, setShowFilters] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [showCategories, setShowCategories] = useState(false);
  const categoryRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    setMenuOpen(false);
    setShowFilters(false);
    setShowCategories(false);
  }, [location.pathname]);

  const toggleLanguage = () => {
    i18n.changeLanguage(i18n.language === "en" ? "am" : "en");
  };

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    const next = new URLSearchParams(params);
    next.set("search", q);
    next.set("page", "1");
    navigate({ pathname: "/", search: next.toString() });
  };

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
          image: base64String,
        });
        if (data.matched_product_slug) {
          navigate(`/product/${data.matched_product_slug}`);
        } else {
          alert(data.message || "No visually matching products found.");
        }
      } catch (err: any) {
        alert(err?.response?.data?.error || "Image search failed.");
      } finally {
        setIsSearchingImage(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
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

  // --- UPDATED: Set URL parameter to trigger the Home page overlay ---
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

  const activeCategoryName =
    categories.find((c) => c.slug === category)?.name || t("nav.browse", "Browse");

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white dark:bg-gray-900 border-none border-gray-200 dark:border-gray-800">
        <div className="w-full px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center gap-2 sm:gap-3">
          {showMenu && (
            <button
              onClick={onMenuClick}
              className="md:hidden p-2 -ml-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
            {isHome && (
              <div className="relative shrink-0" ref={categoryRef}>
                <button
                  onClick={() => setShowCategories((v) => !v)}
                  className="flex items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                  aria-label="Select category"
                >
                  <span className="hidden sm:inline max-w-[120px] truncate">
                    {activeCategoryName}
                  </span>
                  <Filter size={15} className="sm:hidden" />
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showCategories ? "rotate-180" : ""}`}
                  />
                </button>

                {showCategories && (
                  <div className="absolute left-0 top-full mt-2 z-50 w-64 max-h-80 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150">
                    <button
                      onClick={() => {
                        updateParam("category", "");
                        setShowCategories(false);
                      }}
                      className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                        !category
                          ? "text-blue-600 dark:text-blue-400 font-semibold bg-blue-50/50 dark:bg-blue-900/10"
                          : "text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      {t("nav.browse", "Browse")} (All)
                    </button>
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          updateParam("category", c.slug);
                          setShowCategories(false);
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors ${
                          category === c.slug
                            ? "text-blue-600 dark:text-blue-400 font-semibold bg-blue-50/50 dark:bg-blue-900/10"
                            : "text-gray-700 dark:text-gray-200"
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={onSearch} className="flex-1 min-w-0">
              <div className="relative flex items-center">
                <Search className="absolute left-3 text-gray-400 w-4 h-4 pointer-events-none" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("nav.search_placeholder")}
                  className="w-full border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-full pl-9 sm:pl-10 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 placeholder-gray-400 dark:placeholder-gray-500 transition-shadow"
                />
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
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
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

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isHome && (
              <select
                value={sort}
                onChange={(e) => updateParam("sort", e.target.value)}
                className="hidden lg:block border rounded-lg px-2 py-1.5 text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 outline-none focus:ring-2 focus:ring-blue-500/40 text-gray-900 dark:text-gray-100 cursor-pointer"
                aria-label="Sort products"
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
                  className={`flex items-center gap-1.5 p-2 lg:px-3 lg:py-1.5 rounded-lg border text-sm font-medium transition-all ${
                    showFilters || minPrice || maxPrice
                      ? "bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-900/30 dark:border-blue-700 dark:text-blue-300"
                      : "bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
                  }`}
                  aria-label="Filters"
                >
                  <SlidersHorizontal size={15} />
                  <span className="hidden lg:inline">Filters</span>
                  {(minPrice || maxPrice) && (
                    <span className="flex h-1.5 w-1.5 rounded-full bg-blue-500" />
                  )}
                </button>

                {showFilters && (
                  <>
                    <div 
                      className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm sm:hidden" 
                      onClick={() => setShowFilters(false)} 
                    />
                    <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 z-50 sm:w-80 p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl animate-in fade-in slide-in-from-top-2 duration-200 origin-top sm:origin-top-right">
                      <div className="flex items-center justify-between mb-4 border-none border-gray-100 dark:border-gray-800 pb-2">
                        <h3 className="font-semibold text-sm text-gray-900 dark:text-white">Filters</h3>
                        <button
                          onClick={() => setShowFilters(false)}
                          className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                          aria-label="Close filters"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1.5 uppercase tracking-wider">
                              Min Price
                            </label>
                            <input
                              type="number"
                              placeholder="0 ETB"
                              value={minPrice}
                              onChange={(e) => updateParam("min_price", e.target.value)}
                              className="w-full border rounded-lg px-3 py-2 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 outline-none text-gray-900 dark:text-gray-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-400 mb-1.5 uppercase tracking-wider">
                              Max Price
                            </label>
                            <input
                              type="number"
                              placeholder="Any"
                              value={maxPrice}
                              onChange={(e) => updateParam("max_price", e.target.value)}
                              className="w-full border rounded-lg px-3 py-2 text-sm bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 outline-none text-gray-900 dark:text-gray-100"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2">
                          <button
                            onClick={clearFilters}
                            className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                          >
                            Reset all
                          </button>
                          <button
                            onClick={() => setShowFilters(false)}
                            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors shadow-sm"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
            {showGuestOrReady && (
              <Link
                to="/cart"
                className="relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors"
                title={t("nav.cart")}
                aria-label={t("nav.cart")}
              >
                <ShoppingCart className="w-4 h-4" />
                {count > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                    {count > 99 ? "99+" : count}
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
                className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:text-blue-600 px-2 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Account menu"
              >
                <User className="w-4 h-4" />
                <span className="hidden sm:inline">Account</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${menuOpen ? "rotate-180" : ""}`}
                />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full pt-2 w-60 z-50">
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                    {user ? (
                      <>
                        <div className="px-3 py-2.5 border-none border-gray-100 dark:border-gray-800">
                          <p className="text-sm font-semibold truncate">
                            {user.full_name || user.email}
                          </p>
                          <p className="text-xs text-gray-500 truncate">{user.email}</p>
                        </div>

                        {(showCustomerNav || user.role !== "customer") && (
                          <Link
                            to={user.role === "customer" ? "/profile" : "/staff/profile"}
                            onClick={() => setMenuOpen(false)}
                            className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                          >
                            <User className="w-4 h-4" />
                            {t("nav.profile")}
                          </Link>
                        )}

                        <button
                          onClick={toggle}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          {theme === "dark" ? (
                            <>
                              <Sun className="w-4 h-4 text-amber-500" />
                              {t("nav.light_mode")}
                            </>
                          ) : (
                            <>
                              <Moon className="w-4 h-4 text-slate-700" />
                              {t("nav.dark_mode")}
                            </>
                          )}
                        </button>

                        <button
                          onClick={toggleLanguage}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Languages className="w-4 h-4" />
                          {i18n.language === "en" ? "English (EN)" : "አማርኛ (አማ)"}
                        </button>

                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirmLogout(true);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 border-none border-gray-100 dark:border-gray-800 transition-colors"
                        >
                          <LogOut className="w-4 h-4" />
                          {t("nav.logout")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => openAuth("login")}
                          className="w-full text-left px-3 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          {t("nav.sign_in")}
                        </button>
                        <button
                          onClick={() => openAuth("register")}
                          className="w-full text-left px-3 py-2.5 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                        >
                          {t("nav.sign_up")}
                        </button>
                        <button
                          onClick={toggleLanguage}
                          className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 border-none border-gray-100 dark:border-gray-800 transition-colors"
                        >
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
        message={
          t("nav.logout_confirm_message") ||
          "Are you sure you want to log out of your account?"
        }
        confirmLabel={t("nav.logout") || "Log out"}
        cancelLabel="Cancel"
        danger
        onConfirm={doLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </>
  );
}