import { Link, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useCart } from "../hooks/useCart";
import { useTranslation } from "react-i18next";
import api from "../api/axios";
import ConfirmModal from "./ConfirmModal";
import { Bell } from "lucide-react";
import { useNotifications } from "../hooks/useNotifications";
import {
  Search,
  Sun,
  Moon,
  ShoppingCart,
  User,
  LogOut,
  ChevronDown,
  Languages,
  X,
  Filter,
  Camera,
  Loader2,
  ImageOff,
  Sparkles,
  ShoppingBag,
  Receipt,
  Settings,
  Check,
} from "lucide-react";

type Category = { id: string; name: string; slug: string };

type ImageSearchProduct = {
  id: string;
  name: string;
  slug: string;
  current_price: string;
  primary_image: string | null;
  availability?: { state: "in" | "low" | "out"; stock: number; can_buy: boolean };
};

/* ---------- Style tokens (soft blue brand, no strong blue) ---------- */
const BTN_BASE =
  "group relative inline-flex items-center justify-center h-10 w-10 rounded-full " +
  "border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 " +
  "text-gray-600 dark:text-gray-300 shadow-sm " +
  "hover:bg-blue-50 hover:text-blue-600 hover:border-blue-200 " +
  "dark:hover:bg-blue-950/30 dark:hover:text-blue-300 dark:hover:border-blue-900 " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-900 " +
  "transition-all duration-150";

const DROPDOWN =
  "absolute z-[60] rounded-xl border border-gray-200 dark:border-gray-700 " +
  "bg-white dark:bg-gray-900 shadow-xl ring-1 ring-black/5 dark:ring-white/5 " +
  "origin-top animate-[fadeIn_140ms_ease-out]";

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

  const [categories, setCategories] = useState<Category[]>([]);
  const [showCategories, setShowCategories] = useState(false);
  const categoryRef = useRef<HTMLDivElement>(null);

  const [isSearchingImage, setIsSearchingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [imageResults, setImageResults] = useState<ImageSearchProduct[] | null>(null);
  const [imageMatchType, setImageMatchType] = useState<"exact" | "related" | "fallback" | "">("");
  const [imageError, setImageError] = useState("");
  const imagePanelRef = useRef<HTMLDivElement>(null);

  const { notifications, unreadCount, markRead, markAllRead, deleteNotification } =
    useNotifications();
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const category = params.get("category") || "";
  const urlSearch = params.get("search") || "";

  const showCustomerNav = user?.role === "customer" && isProfileReady;
  const showGuestOrReady = !user || showCustomerNav;

  /* Load categories once */
  useEffect(() => {
    api.get("/store/categories/")
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }, []);

  /* Keep search input in sync with URL */
  useEffect(() => {
    setQ(urlSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSearch]);

  /* Close everything on route change */
  useEffect(() => {
    setMenuOpen(false);
    setNotificationsOpen(false);
    setShowCategories(false);
    setImageResults(null);
    setImageError("");
  }, [location.pathname]);

  /* Global Escape + outside click handler */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setNotificationsOpen(false);
        setShowCategories(false);
        setImageResults(null);
        setImageError("");
      }
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (categoryRef.current && !categoryRef.current.contains(target)) setShowCategories(false);
      if (imagePanelRef.current && !imagePanelRef.current.contains(target)) {
        setImageResults(null);
        setImageError("");
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  const toggleLanguage = () =>
    i18n.changeLanguage(i18n.language === "en" ? "am" : "en");

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    const next = new URLSearchParams(params);
    next.set("search", q.trim());
    next.set("page", "1");
    navigate({ pathname: "/", search: next.toString() });
  };

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.set("page", "1");
    setParams(next);
    if (location.pathname !== "/") {
      navigate({ pathname: "/", search: next.toString() });
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setImageError("Please select an image file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setIsSearchingImage(true);
    setImageResults(null);
    setImageError("");
    setImageMatchType("");

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      try {
        const { data } = await api.post("/store/products/search-by-image/", {
          image: base64String,
        });
        if (data.match_type === "exact" && data.results?.length === 1) {
          navigate(`/product/${data.matched_product_slug}`);
        } else if (data.results?.length > 0) {
          setImageResults(data.results);
          setImageMatchType(data.match_type || "related");
        } else {
          setImageError(data.message || "No matching products found. Try another image.");
        }
      } catch (err: any) {
        setImageError(err?.response?.data?.error || "Image search failed.");
      } finally {
        setIsSearchingImage(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.readAsDataURL(file);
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

  const doLogout = () => {
    setConfirmLogout(false);
    setMenuOpen(false);
    setNotificationsOpen(false);
    logout();
    navigate("/");
  };

  const activeCategoryName =
    categories.find((c) => c.slug === category)?.name ||
    t("nav.browse", "Browse");

  return (
    <>
      {/* Full top bar — white/soft gray background, no strong blue fill */}
      <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md
                         border-b border-gray-200/80 dark:border-gray-800">
        <div className="mx-auto max-w-[1600px] px-3 sm:px-5 py-2.5 flex items-center gap-2 sm:gap-3">

          {/* ---------- Left: category + search ---------- */}
          <div className="flex items-center gap-2 flex-1 min-w-0">

            {/* Category filter — always visible */}
            <div className="relative shrink-0" ref={categoryRef}>
              <button
                type="button"
                onClick={() => setShowCategories((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={showCategories}
                className={`flex items-center gap-2 h-10 px-3 sm:px-3.5 rounded-full text-sm font-medium
                           border transition-colors whitespace-nowrap
                           focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-900
                           ${showCategories || category
                             ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                             : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800/70 dark:text-gray-200 dark:hover:bg-gray-800"}`}
              >
                <Filter className="w-4 h-4 text-blue-500" />
                <span className="hidden sm:inline max-w-[140px] truncate">
                  {activeCategoryName}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    showCategories ? "rotate-180 text-blue-500" : "text-gray-400"
                  }`}
                />
              </button>

              {showCategories && (
                <div className={`${DROPDOWN} left-0 top-full mt-2 w-64 max-h-80 overflow-y-auto py-1`}>
                  <button
                    onClick={() => {
                      updateParam("category", "");
                      setShowCategories(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 text-sm rounded-md mx-1 my-0.5
                      ${!category
                        ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold"
                        : "text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"}`}
                  >
                    <span>{t("nav.browse", "Browse")} (All)</span>
                    {!category && <Check className="w-4 h-4" />}
                  </button>

                  <div className="my-1 h-px bg-gray-100 dark:bg-gray-800" />

                  {categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        updateParam("category", c.slug);
                        setShowCategories(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 text-sm rounded-md mx-1 my-0.5
                        ${category === c.slug
                          ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold"
                          : "text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"}`}
                    >
                      <span className="truncate">{c.name}</span>
                      {category === c.slug && <Check className="w-4 h-4" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Search */}
            <form onSubmit={onSearch} className="flex-1 min-w-0">
              <div className="relative flex items-center">
                <Search className="absolute left-3.5 text-blue-400 w-4 h-4 pointer-events-none" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("nav.search_placeholder", "Search products…")}
                  className="w-full h-10 rounded-full pl-10 pr-12 text-sm
                             border border-gray-200 dark:border-gray-700
                             bg-gray-50 dark:bg-gray-800/70
                             text-gray-900 dark:text-gray-100
                             placeholder:text-gray-400 dark:placeholder:text-gray-500
                             focus:outline-none focus:bg-white dark:focus:bg-gray-900
                             focus:border-blue-300 focus:ring-2 focus:ring-blue-100
                             dark:focus:border-blue-800 dark:focus:ring-blue-950
                             transition-all"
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
                  aria-label="Search by image"
                  title="Search by image"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full
                             text-gray-400 hover:text-blue-600 hover:bg-blue-50
                             dark:hover:text-blue-300 dark:hover:bg-blue-950/40
                             disabled:opacity-50 transition-colors"
                >
                  {isSearchingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* ---------- Right: actions ---------- */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">

            {/* Theme toggle */}
            <button
              onClick={toggle}
              aria-label={theme === "dark" ? t("nav.light_mode") : t("nav.dark_mode")}
              className={BTN_BASE}
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
              <Tooltip label={theme === "dark" ? t("nav.light_mode") : t("nav.dark_mode")} />
            </button>

            {/* Notifications */}
            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((v) => !v)}
                  aria-label="Notifications"
                  aria-expanded={notificationsOpen}
                  className={BTN_BASE}
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && <Badge>{unreadCount}</Badge>}
                  <Tooltip label="Notifications" />
                </button>

                {notificationsOpen && (
                  <div className={`${DROPDOWN} right-0 top-full mt-2 w-80 max-w-[90vw]`}>
                    <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                      <div className="flex items-center gap-2">
                        <Bell className="w-4 h-4 text-blue-500" />
                        <h3 className="font-semibold text-sm">Notifications</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllRead}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                          >
                            Mark all read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotificationsOpen(false)}
                          aria-label="Close notifications"
                          className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-96 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                          No notifications
                        </div>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`w-full px-4 py-3 border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors ${
                              !n.is_read ? "bg-blue-50/50 dark:bg-blue-950/20" : ""
                            }`}
                          >
                            <div className="flex gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  markRead(n.id);
                                  setNotificationsOpen(false);
                                  if (n.link) navigate(n.link);
                                }}
                                className="flex-1 min-w-0 text-left"
                              >
                                <div className="flex gap-3">
                                  <div
                                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                      !n.is_read
                                        ? "bg-blue-100 dark:bg-blue-900/40"
                                        : "bg-gray-100 dark:bg-gray-800"
                                    }`}
                                  >
                                    <Bell className={`w-4 h-4 ${!n.is_read ? "text-blue-500" : "text-gray-500"}`} />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-start justify-between gap-2">
                                      <p className={`text-sm ${!n.is_read ? "font-semibold text-gray-900 dark:text-gray-100" : "font-medium text-gray-700 dark:text-gray-300"}`}>
                                        {n.title}
                                      </p>
                                      {!n.is_read && <span className="w-2 h-2 bg-blue-400 rounded-full mt-1.5 shrink-0" />}
                                    </div>
                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                                      {n.message}
                                    </p>
                                    <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                                      {new Date(n.created_at).toLocaleString()}
                                    </p>
                                  </div>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteNotification(n.id)}
                                aria-label="Delete notification"
                                className="shrink-0 self-start p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Cart */}
            {showGuestOrReady && (
              <Link to="/cart" aria-label={t("nav.cart")} className={BTN_BASE}>
                <ShoppingCart className="w-4 h-4" />
                {count > 0 && <Badge>{count}</Badge>}
                <Tooltip label={t("nav.cart")} />
              </Link>
            )}

            {/* Account */}
            <div
              className="relative"
              ref={menuRef}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              <button
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className={`flex items-center gap-2 h-10 px-2.5 sm:px-3 rounded-full text-sm font-medium
                           border shadow-sm transition-colors
                           focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-200 dark:focus-visible:ring-blue-900
                           ${menuOpen
                             ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300"
                             : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"}`}
              >
                <User className="w-4 h-4" />
                <span className="hidden sm:inline">{t("common.account")}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${menuOpen ? "rotate-180" : ""}`} />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full pt-2 w-60 z-50">
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-xl ring-1 ring-black/5 dark:ring-white/5 overflow-hidden animate-[fadeIn_140ms_ease-out]">
                    {user ? (
                      <>
                        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                          <p className="text-sm font-semibold truncate">{user.full_name || user.email}</p>
                          <p className="text-xs text-gray-500 truncate">{user.email}</p>
                        </div>

                        <MenuItem
                          to={user.role === "customer" ? "/dashboard" : "/staff/profile"}
                          icon={<User className="w-4 h-4" />}
                          label={t("nav.dashboard")}
                          onNavigate={() => setMenuOpen(false)}
                        />
                        <MenuItem to="/" icon={<ShoppingBag className="w-4 h-4" />} label={t("nav.browse")} onNavigate={() => setMenuOpen(false)} />
                        <MenuItem to="/cart" icon={<ShoppingCart className="w-4 h-4" />} label={t("nav.cart")} onNavigate={() => setMenuOpen(false)} />
                        <MenuItem to="/orders" icon={<Receipt className="w-4 h-4" />} label={t("nav.orders")} onNavigate={() => setMenuOpen(false)} />
                        <MenuItem to="/profile" icon={<Settings className="w-4 h-4" />} label={t("nav.profile")} onNavigate={() => setMenuOpen(false)} />

                        <button
                          onClick={toggleLanguage}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Languages className="w-4 h-4" />
                          {i18n.language === "en" ? "English (EN)" : "አማርኛ (አማ)"}
                        </button>

                        <div className="border-t border-gray-100 dark:border-gray-800" />

                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            setConfirmLogout(true);
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                        >
                          <LogOut className="w-4 h-4" />
                          {t("nav.logout")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={toggleLanguage}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Languages className="w-4 h-4" />
                          {i18n.language === "en" ? "English (EN)" : "አማርኛ (አማ)"}
                        </button>

                        <div className="border-t border-gray-100 dark:border-gray-800" />

                        <button
                          onClick={() => openAuth("login")}
                          className="w-full text-left px-4 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          {t("nav.sign_in")}
                        </button>
                        <button
                          onClick={() => openAuth("register")}
                          className="w-full text-left px-4 py-2.5 text-sm font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/30 transition-colors"
                        >
                          {t("nav.sign_up")}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ---------- Image search panel ---------- */}
        {(imageResults || imageError) && (
          <div
            ref={imagePanelRef}
            className="absolute left-0 right-0 top-full z-30 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xl"
          >
            <div className="mx-auto max-w-[1600px] px-3 sm:px-5 py-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100">
                  {imageMatchType === "exact" ? (
                    <><Sparkles className="w-4 h-4 text-blue-500" /> Exact match</>
                  ) : imageMatchType === "related" ? (
                    <><Sparkles className="w-4 h-4 text-blue-400" /> Related products</>
                  ) : imageMatchType === "fallback" ? (
                    <><Sparkles className="w-4 h-4 text-gray-500" /> Suggestions</>
                  ) : (
                    <>Image search</>
                  )}
                </div>
                <button
                  onClick={() => { setImageResults(null); setImageError(""); }}
                  className="p-1.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {imageError && (
                <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">
                  <ImageOff className="w-4 h-4 shrink-0" />
                  <span>{imageError}</span>
                </div>
              )}

              {imageResults && imageResults.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3">
                  {imageResults.map((p) => {
                    const outOfStock = p.availability ? !p.availability.can_buy : false;
                    return (
                      <Link
                        key={p.id}
                        to={`/product/${p.slug}`}
                        onClick={() => { setImageResults(null); setImageError(""); }}
                        className="group flex flex-col rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900
                                   hover:border-blue-300 dark:hover:border-blue-800 hover:shadow-md
                                   overflow-hidden transition-all duration-200"
                      >
                        <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden">
                          {p.primary_image ? (
                            <img
                              src={p.primary_image}
                              alt={p.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-400">
                              <ImageOff className="w-8 h-8" />
                            </div>
                          )}
                        </div>
                        <div className="p-2.5">
                          <p className="text-xs font-medium text-gray-800 dark:text-gray-100 line-clamp-2 min-h-[2rem]">
                            {p.name}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-1">
                            <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                              {p.current_price} {t("common.etb", "ETB")}
                            </span>
                            {outOfStock && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400">
                                {t("product.out_of_stock", "Out of stock")}
                              </span>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <ConfirmModal
        open={confirmLogout}
        title={t("nav.logout_confirm_title", "Log out?")}
        message={t("nav.logout_confirm_message", "Are you sure you want to log out of your account?")}
        confirmLabel={t("nav.logout", "Logout")}
        cancelLabel={t("nav.cancel", "Cancel")}
        danger
        onConfirm={doLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </>
  );
}

/* ---------- Small presentational helpers ---------- */

function Tooltip({ label }: { label: string }) {
  return (
    <span className="pointer-events-none absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap
                     rounded-md bg-gray-900 dark:bg-gray-700 px-2 py-1 text-xs font-medium text-white
                     opacity-0 group-hover:opacity-100 transition-opacity z-50">
      {label}
    </span>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full
                     bg-blue-500 text-white text-[10px] font-bold
                     flex items-center justify-center shadow ring-2 ring-white dark:ring-gray-900">
      {typeof children === "number" && children > 99 ? "99+" : children}
    </span>
  );
}

function MenuItem({
  to,
  icon,
  label,
  onNavigate,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
    >
      {icon}
      {label}
    </Link>
  );
}