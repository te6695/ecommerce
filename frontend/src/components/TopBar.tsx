import { Link, useNavigate, useLocation } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useCart } from "../hooks/useCart";

import {
  ShoppingBag,
  Search,
  Sun,
  Moon,
  ShoppingCart,
  User,
  LogOut,
  ChevronDown,
} from "lucide-react";

export default function TopBar() {
  const { user, isProfileReady, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { count } = useCart();
  const [q, setQ] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  // Guest OR fully onboarded customer can see the cart icon.
  // A logged-in-but-incomplete customer is being redirected to
  // /complete-profile, and CustomerLayout / TopBar won't show
  // customer nav for them.
  const showCustomerNav = user?.role === "customer" && isProfileReady;
  const showGuestOrReady = !user || showCustomerNav;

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
        {/* Logo */}
        <Link
          to="/"
          className="text-xl font-extrabold text-blue-600 dark:text-blue-400 whitespace-nowrap flex items-center gap-2"
        >
          <ShoppingBag className="w-6 h-6 text-blue-600 dark:text-blue-400" /> Shop
        </Link>

        {/* Search */}
        <form onSubmit={onSearch} className="flex-1 max-w-xl">
          <div className="relative">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search products, brands, categories…"
              className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 rounded-full px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <Search className="absolute left-3.5 top-2.5 text-gray-400 w-4 h-4" />
          </div>
        </form>

        {/* Right group */}
        <div className="flex items-center gap-3 ml-auto">
          {/* Cart — hidden for incomplete customers */}
          {showGuestOrReady && (
            <Link
              to="/cart"
              className="relative w-9 h-9 flex items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500"
              title="Cart"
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

                  {/* Profile settings — only for fully onboarded customers
                      and staff. Hidden while a customer is mid-onboarding. */}
                  {(showCustomerNav || user.role !== "customer") && (
                    <Link
                      to={user.role === "customer" ? "/profile" : "/staff/profile"}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      <User className="w-4 h-4" />
                      Profile settings
                    </Link>
                  )}

                  <button
                    onClick={toggle}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    {theme === "dark" ? (
                      <>
                        <Sun className="w-4 h-4 text-amber-500" />
                        Light mode
                      </>
                    ) : (
                      <>
                        <Moon className="w-4 h-4 text-slate-700" />
                        Dark mode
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
                    Logout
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
                Sign in
              </button>
              <button
                onClick={() => openAuth("register")}
                className="text-sm font-medium px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
              >
                Sign up
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}