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
} from "lucide-react";

type Category = {
  id: string;
  name: string;
  slug: string;
};

type ImageSearchProduct = {
  id: string;
  name: string;
  slug: string;
  current_price: string;
  primary_image: string | null;
  availability?: {
    state: "in" | "low" | "out";
    stock: number;
    can_buy: boolean;
  };
};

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

  const [imageResults, setImageResults] =
    useState<ImageSearchProduct[] | null>(null);

  const [imageMatchType, setImageMatchType] = useState<
    "exact" | "related" | "fallback" | ""
  >("");

  const [imageError, setImageError] = useState("");
  const imagePanelRef = useRef<HTMLDivElement>(null);

  const {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    deleteNotification,
  } = useNotifications();

  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const category = params.get("category") || "";
  const isHome = location.pathname === "/";

  const showCustomerNav =
    user?.role === "customer" && isProfileReady;

  const showGuestOrReady =
    !user || showCustomerNav;

  useEffect(() => {
    api
      .get("/store/categories/")
      .then(({ data }) => setCategories(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setNotificationsOpen(false);
    setShowCategories(false);
    setImageResults(null);
    setImageError("");
  }, [location.pathname]);

  const toggleLanguage = () => {
    i18n.changeLanguage(
      i18n.language === "en" ? "am" : "en"
    );
  };

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();

    if (!q.trim()) return;

    const next = new URLSearchParams(params);

    next.set("search", q);
    next.set("page", "1");

    navigate({
      pathname: "/",
      search: next.toString(),
    });
  };

  const handleImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setImageError("Please select an image file.");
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
        const { data } = await api.post(
          "/store/products/search-by-image/",
          {
            image: base64String,
          }
        );

        if (
          data.match_type === "exact" &&
          data.results?.length === 1
        ) {
          navigate(
            `/product/${data.matched_product_slug}`
          );
        } else if (data.results?.length > 0) {
          setImageResults(data.results);
          setImageMatchType(
            data.match_type || "related"
          );
        } else {
          setImageError(
            data.message ||
              "No matching products found. Try another image."
          );
        }
      } catch (err: any) {
        setImageError(
          err?.response?.data?.error ||
            "Image search failed."
        );
      } finally {
        setIsSearchingImage(false);

        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    };

    reader.readAsDataURL(file);
  };

  const updateParam = (
    key: string,
    value: string
  ) => {
    const next = new URLSearchParams(params);

    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }

    next.set("page", "1");

    setParams(next);

    if (!isHome) {
      navigate({
        pathname: "/",
        search: next.toString(),
      });
    }
  };

  const openAuth = (
    mode: "login" | "register"
  ) => {
    const p = new URLSearchParams(
      location.search
    );

    p.set("auth", mode);

    navigate({
      pathname: "/",
      search: p.toString(),
    });

    setMenuOpen(false);
  };

  const handleMouseEnter = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
    }

    setMenuOpen(true);
  };

  const handleMouseLeave = () => {
    closeTimer.current = setTimeout(
      () => setMenuOpen(false),
      150
    );
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(
          e.target as Node
        )
      ) {
        setMenuOpen(false);
      }

      if (
        categoryRef.current &&
        !categoryRef.current.contains(
          e.target as Node
        )
      ) {
        setShowCategories(false);
      }
    };

    document.addEventListener(
      "mousedown",
      onClick
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        onClick
      );

      if (closeTimer.current) {
        clearTimeout(closeTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (
        imagePanelRef.current &&
        !imagePanelRef.current.contains(
          e.target as Node
        )
      ) {
        setImageResults(null);
      }
    };

    if (imageResults) {
      document.addEventListener(
        "mousedown",
        onClick
      );
    }

    return () => {
      document.removeEventListener(
        "mousedown",
        onClick
      );
    };
  }, [imageResults]);

  const doLogout = () => {
    setConfirmLogout(false);
    setMenuOpen(false);
    setNotificationsOpen(false);
    logout();
    navigate("/");
  };

  const activeCategoryName =
    categories.find(
      (c) => c.slug === category
    )?.name ||
    t("nav.browse", "Browse");

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
        <div className="w-full px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center gap-2 sm:gap-3">

          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">

            {isHome && (
              <div
                className="relative shrink-0"
                ref={categoryRef}
              >
                <button
                  onClick={() =>
                    setShowCategories(
                      (v) => !v
                    )
                  }
                  className="flex items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                >
                  <span className="hidden sm:inline max-w-[120px] truncate">
                    {activeCategoryName}
                  </span>

                  <Filter
                    size={15}
                    className="sm:hidden"
                  />

                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showCategories
                        ? "rotate-180"
                        : ""
                    }`}
                  />
                </button>

                {showCategories && (
                  <div className="absolute left-0 top-full mt-2 z-50 w-64 max-h-80 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150">

                    <button
                      onClick={() => {
                        updateParam(
                          "category",
                          ""
                        );
                        setShowCategories(
                          false
                        );
                      }}
                      className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 ${
                        !category
                          ? "text-blue-600 font-semibold"
                          : "text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      {t(
                        "nav.browse",
                        "Browse"
                      )}{" "}
                      (All)
                    </button>

                    {categories.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          updateParam(
                            "category",
                            c.slug
                          );
                          setShowCategories(
                            false
                          );
                        }}
                        className={`w-full text-left px-4 py-2.5 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 ${
                          category === c.slug
                            ? "text-blue-600 font-semibold"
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

            <form
              onSubmit={onSearch}
              className="flex-1 min-w-0"
            >
              <div className="relative flex items-center">

                <Search className="absolute left-3 text-gray-400 w-4 h-4 pointer-events-none" />

                <input
                  value={q}
                  onChange={(e) =>
                    setQ(e.target.value)
                  }
                  placeholder={t(
                    "nav.search_placeholder"
                  )}
                  className="w-full border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-full pl-9 sm:pl-10 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 placeholder-gray-400 dark:placeholder-gray-500 transition-shadow"
                />

                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={
                    handleImageSelect
                  }
                />

                <button
                  type="button"
                  onClick={() =>
                    fileInputRef.current?.click()
                  }
                  disabled={isSearchingImage}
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

            <button
              onClick={toggle}
              aria-label={
                theme === "dark"
                  ? t("nav.light_mode")
                  : t("nav.dark_mode")
              }
              className="group relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700 dark:text-gray-300" />
              )}

              <span className="pointer-events-none absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-gray-900 dark:bg-gray-700 px-2 py-1 text-xs font-medium text-white opacity-0 group-hover:opacity-100 transition-opacity">
                {theme === "dark"
                  ? t("nav.light_mode")
                  : t("nav.dark_mode")}
              </span>
            </button>

            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setNotificationsOpen(
                      (v) => !v
                    )
                  }
                  aria-label="Notifications"
                  aria-expanded={
                    notificationsOpen
                  }
                  className="group relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors"
                >
                  <Bell className="w-4 h-4" />

                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                      {unreadCount > 99
                        ? "99+"
                        : unreadCount}
                    </span>
                  )}

                  <span className="pointer-events-none absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-gray-900 dark:bg-gray-700 px-2 py-1 text-xs font-medium text-white opacity-0 group-hover:opacity-100 transition-opacity">
                    Notifications
                  </span>
                </button>

                {notificationsOpen && (
                  <div className="absolute right-0 top-full mt-2 w-80 max-w-[90vw] z-[60]">
                    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl overflow-hidden">

                      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">
                        <div className="flex items-center gap-2">
                          <Bell className="w-4 h-4 text-blue-600" />

                          <h3 className="font-semibold text-sm">
                            Notifications
                          </h3>
                        </div>

                        <div className="flex items-center gap-2">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={markAllRead}
                              className="text-xs text-blue-600 hover:text-blue-700"
                            >
                              Mark all read
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setNotificationsOpen(false)
                            }
                            aria-label="Close notifications"
                            title="Close notifications"
                            className="p-1.5 rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="max-h-96 overflow-y-auto">

                        {notifications.length === 0 ? (
                          <div className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                            No notifications
                          </div>
                        ) : (
                          notifications.map((notification) => (
                            <div
                              key={notification.id}
                              className={`w-full px-4 py-3 border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 ${
                                !notification.is_read
                                  ? "bg-blue-50/50 dark:bg-blue-950/20"
                                  : ""
                              }`}
                            >
                              <div className="flex gap-3">

                                <button
                                  type="button"
                                  onClick={() => {
                                    markRead(
                                      notification.id
                                    );
                                    setNotificationsOpen(
                                      false
                                    );

                                    if (
                                      notification.link
                                    ) {
                                      navigate(
                                        notification.link
                                      );
                                    }
                                  }}
                                  className="flex-1 min-w-0 text-left"
                                >
                                  <div className="flex gap-3">

                                    <div
                                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                        !notification.is_read
                                          ? "bg-blue-100 dark:bg-blue-900/40"
                                          : "bg-gray-100 dark:bg-gray-800"
                                      }`}
                                    >
                                      <Bell
                                        className={`w-4 h-4 ${
                                          !notification.is_read
                                            ? "text-blue-600"
                                            : "text-gray-500"
                                        }`}
                                      />
                                    </div>

                                    <div className="min-w-0 flex-1">

                                      <div className="flex items-start justify-between gap-2">

                                        <p
                                          className={`text-sm ${
                                            !notification.is_read
                                              ? "font-semibold text-gray-900 dark:text-gray-100"
                                              : "font-medium text-gray-700 dark:text-gray-300"
                                          }`}
                                        >
                                          {notification.title}
                                        </p>

                                        {!notification.is_read && (
                                          <span className="w-2 h-2 bg-blue-600 rounded-full mt-1.5 shrink-0" />
                                        )}

                                      </div>

                                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 line-clamp-2">
                                        {notification.message}
                                      </p>

                                      <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                                        {new Date(
                                          notification.created_at
                                        ).toLocaleString()}
                                      </p>

                                    </div>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    deleteNotification(
                                      notification.id
                                    )
                                  }
                                  aria-label="Delete notification"
                                  title="Delete notification"
                                  className="shrink-0 self-start p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                                >
                                  <X className="w-4 h-4" />
                                </button>

                              </div>
                            </div>
                          ))
                        )}

                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {showGuestOrReady && (
              <Link
                to="/cart"
                aria-label={t(
                  "nav.cart"
                )}
                className="group relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />

                {count > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center">
                    {count > 99
                      ? "99+"
                      : count}
                  </span>
                )}

                <span className="pointer-events-none absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-gray-900 dark:bg-gray-700 px-2 py-1 text-xs font-medium text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  {t("nav.cart")}
                </span>
              </Link>
            )}

            <div
              className="relative"
              ref={menuRef}
              onMouseEnter={
                handleMouseEnter
              }
              onMouseLeave={
                handleMouseLeave
              }
            >
              <button
                onClick={() =>
                  setMenuOpen(
                    (o) => !o
                  )
                }
                className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:text-blue-600 px-2 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <User className="w-4 h-4" />

                <span className="hidden sm:inline">
                  {t("common.account")}
                </span>

                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    menuOpen
                      ? "rotate-180"
                      : ""
                  }`}
                />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full pt-2 w-60 z-50">
                  <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">

                    {user ? (
                      <>
                        <div className="px-3 py-2.5 border-b border-gray-100 dark:border-gray-800">
                          <p className="text-sm font-semibold truncate">
                            {user.full_name ||
                              user.email}
                          </p>

                          <p className="text-xs text-gray-500 truncate">
                            {user.email}
                          </p>
                        </div>

                        <Link
                          to={
                            user.role ===
                            "customer"
                              ? "/dashboard"
                              : "/staff/profile"
                          }
                          onClick={() =>
                            setMenuOpen(
                              false
                            )
                          }
                          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <User className="w-4 h-4" />
                          {t(
                            "nav.dashboard"
                          )}
                        </Link>

                        <Link
                          to="/"
                          onClick={() =>
                            setMenuOpen(
                              false
                            )
                          }
                          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <ShoppingBag className="w-4 h-4" />
                          {t(
                            "nav.browse"
                          )}
                        </Link>

                        <Link
                          to="/cart"
                          onClick={() =>
                            setMenuOpen(
                              false
                            )
                          }
                          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <ShoppingCart className="w-4 h-4" />
                          {t(
                            "nav.cart"
                          )}
                        </Link>

                        <Link
                          to="/orders"
                          onClick={() =>
                            setMenuOpen(
                              false
                            )
                          }
                          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Receipt className="w-4 h-4" />
                          {t(
                            "nav.orders"
                          )}
                        </Link>

                        <Link
                          to="/profile"
                          onClick={() =>
                            setMenuOpen(
                              false
                            )
                          }
                          className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Settings className="w-4 h-4" />
                          {t(
                            "nav.profile"
                          )}
                        </Link>

                        <button
                          onClick={
                            toggleLanguage
                          }
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Languages className="w-4 h-4" />

                          {i18n.language ===
                          "en"
                            ? "English (EN)"
                            : "አማርኛ (አማ)"}
                        </button>

                        <div className="border-t border-gray-100 dark:border-gray-800 my-1" />

                        <button
                          onClick={() => {
                            setMenuOpen(
                              false
                            );
                            setConfirmLogout(
                              true
                            );
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 border-t border-gray-100 dark:border-gray-800 transition-colors"
                        >
                          <LogOut className="w-4 h-4" />
                          {t(
                            "nav.logout"
                          )}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={
                            toggleLanguage
                          }
                          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          <Languages className="w-4 h-4" />

                          {i18n.language ===
                          "en"
                            ? "English (EN)"
                            : "አማርኛ (አማ)"}
                        </button>

                        <button
                          onClick={() =>
                            openAuth(
                              "login"
                            )
                          }
                          className="w-full text-left px-3 py-2.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                        >
                          {t(
                            "nav.sign_in"
                          )}
                        </button>

                        <button
                          onClick={() =>
                            openAuth(
                              "register"
                            )
                          }
                          className="w-full text-left px-3 py-2.5 text-sm font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                        >
                          {t(
                            "nav.sign_up"
                          )}
                        </button>
                      </>
                    )}

                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {(imageResults || imageError) && (
          <div
            ref={imagePanelRef}
            className="absolute left-0 right-0 top-full z-30 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150"
          >
            <div className="w-full px-2.5 sm:px-4 py-3">

              <div className="flex items-center justify-between mb-2">

                <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">

                  {imageMatchType ===
                  "exact" ? (
                    <>
                      <Sparkles className="w-4 h-4 text-blue-600" />
                      Exact match
                    </>
                  ) : imageMatchType ===
                    "related" ? (
                    <>
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      Related products
                    </>
                  ) : imageMatchType ===
                    "fallback" ? (
                    <>
                      <Sparkles className="w-4 h-4 text-gray-500" />
                      Suggestions
                    </>
                  ) : (
                    <>Image search</>
                  )}

                </div>

                <button
                  onClick={() => {
                    setImageResults(
                      null
                    );
                    setImageError("");
                  }}
                  className="p-1.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>

              </div>

              {imageError && (
                <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">

                  <ImageOff className="w-4 h-4 shrink-0" />

                  <span>
                    {imageError}
                  </span>

                </div>
              )}

              {imageResults &&
                imageResults.length >
                  0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3">

                    {imageResults.map(
                      (p) => {
                        const avail =
                          p.availability;

                        const outOfStock =
                          avail
                            ? !avail.can_buy
                            : false;

                        return (
                          <Link
                            key={p.id}
                            to={`/product/${p.slug}`}
                            onClick={() => {
                              setImageResults(
                                null
                              );
                              setImageError(
                                ""
                              );
                            }}
                            className="group flex flex-col rounded-lg border border-gray-200 dark:border-gray-700 hover:border-blue-500 dark:hover:border-blue-500 overflow-hidden transition-colors"
                          >

                            <div className="aspect-square bg-gray-100 dark:bg-gray-800 overflow-hidden">

                              {p.primary_image ? (
                                <img
                                  src={
                                    p.primary_image
                                  }
                                  alt={
                                    p.name
                                  }
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-gray-400">
                                  <ImageOff className="w-8 h-8" />
                                </div>
                              )}

                            </div>

                            <div className="p-2">

                              <p className="text-xs font-medium text-gray-800 dark:text-gray-100 line-clamp-2 min-h-[2rem]">
                                {p.name}
                              </p>

                              <div className="mt-1 flex items-center justify-between gap-1">

                                <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                                  {p.current_price}{" "}
                                  {t(
                                    "common.etb",
                                    "ETB"
                                  )}
                                </span>

                                {outOfStock && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400">
                                    {t(
                                      "product.out_of_stock",
                                      "Out of stock"
                                    )}
                                  </span>
                                )}

                              </div>

                            </div>

                          </Link>
                        );
                      }
                    )}

                  </div>
                )}

            </div>
          </div>
        )}
      </header>

      <ConfirmModal
        open={confirmLogout}
        title={t(
          "nav.logout_confirm_title",
          "Log out?"
        )}
        message={t(
          "nav.logout_confirm_message",
          "Are you sure you want to log out of your account?"
        )}
        confirmLabel={t(
          "nav.logout",
          "Logout"
        )}
        cancelLabel={t(
          "nav.cancel",
          "Cancel"
        )}
        danger
        onConfirm={doLogout}
        onCancel={() =>
          setConfirmLogout(false)
        }
      />
    </>
  );
}