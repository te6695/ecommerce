import { Link, useNavigate, useLocation } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useCart } from "../hooks/useCart";
import { useTranslation } from "react-i18next"; // <--- Import i18n

import {
  Search,
  Sun,
  Moon,
  ShoppingCart,
  User,
  LogOut,
  ChevronDown,
  Languages, // <--- Import Language Icon
} from "lucide-react";

export default function TopBar() {
  const { user, isProfileReady, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { count } = useCart();
  const { t, i18n } = useTranslation(); // <--- Add useTranslation hook
  
  const [q, setQ] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const showCustomerNav = user?.role === "customer" && isProfileReady;
  const showGuestOrReady = !user || showCustomerNav;

  // Language Toggle Function
  const toggleLanguage = () => {
    const nextLang = i18n.language === "en" ? "am" : "en";
    i18n.changeLanguage(nextLang);
  };

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/?search=${encodeURIComponent(q)}`);
  };

  const openAuth = (mode: "login" | "register") => {
    const p = new URLSearchParams(location.search);
    p.set("auth", mode);
    navigate({ pathname: "/", search: p.toString() });
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <header className="sticky top-0 z-40 w-full bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
      <div className="w-full px-4 py-3 flex items-center gap-4">     

      {/* Search */}
        <form onSubmit={onSearch} className="flex-1 max-w-xl">
          <div className="relative">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("nav.search_placeholder")} // <--- Translated
              className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-full px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <Search className="absolute left-3.5 top-2.5 text-gray-400 w-4 h-4" />
          </div>
        </form>

        {/* Right group */}
        <div className="flex items-center gap-3 ml-auto">
          
          {/* Language Toggle Button */}
          <button
            onClick={toggleLanguage}
            className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-200"
            title="Change Language"
          >
            <Languages className="w-4 h-4" />
            {i18n.language === "en" ? "EN" : "አማ"}
          </button>

          {/* Cart — hidden for incomplete customers */}
          {showGuestOrReady && (
            <Link
              to="/cart"
              className="relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              title={t("nav.cart")} // <--- Translated title
            >
              <ShoppingCart className="w-4 h-4" />
              {count > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                  {count}
                </span>
              )}
            </Link>
          )}

          {/* Auth */}
          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-200 hover:text-blue-600 px-2 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <User className="w-4 h-4" />
                <span className="truncate max-w-[120px]">
                  {user.full_name || user.email}
                </span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-lg overflow-hidden z-50">
                  <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800">
                    <p className="text-sm font-semibold truncate">
                      {user.full_name || user.email}
                    </p>
                    <p className="text-xs text-gray-500 truncate">
                      {user.email}
                    </p>
                  </div>

                  {/* Profile settings */}
                  {(showCustomerNav || user.role !== "customer") && (
                    <Link
                      to={user.role === "customer" ? "/profile" : "/staff/profile"}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      <User className="w-4 h-4" />
                      {t("nav.profile")} {/* <--- Translated */}
                    </Link>
                  )}

                  <button
                    onClick={toggle}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    {theme === "dark" ? (
                      <>
                        <Sun className="w-4 h-4 text-amber-500" />
                        {t("nav.light_mode")} {/* <--- Translated */}
                      </>
                    ) : (
                      <>
                        <Moon className="w-4 h-4 text-slate-700" />
                        {t("nav.dark_mode")} {/* <--- Translated */}
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                      navigate("/");
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 border-t border-gray-100 dark:border-gray-800"
                  >
                    <LogOut className="w-4 h-4" />
                    {t("nav.logout")} {/* <--- Translated */}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => openAuth("login")}
                className="text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                {t("nav.sign_in")} {/* <--- Translated */}
              </button>
              <button
                onClick={() => openAuth("register")}
                className="text-sm font-medium px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                {t("nav.sign_up")} {/* <--- Translated */}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}