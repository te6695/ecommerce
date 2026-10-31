import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../hooks/useCart";
import api from "../api/axios";
import TopBar from "../components/TopBar";
import ConfirmModal from "../components/ConfirmModal";

import {
  Home, ShoppingBag, ShoppingCart, Receipt, LogOut,
  ChevronLeft, ChevronRight,
} from "lucide-react";
import { useTranslation } from "react-i18next";

type Item = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: "cart";
};

export default function CustomerLayout() {
  const { t } = useTranslation();
  const { user, isProfileReady, logout } = useAuth();
  const { count: guestCount } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [dbCount, setDbCount] = useState(0);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const showSidebar = !!user && user.role === "customer" && isProfileReady;

  const CUSTOMER_ITEMS: Item[] = [
    { to: "/dashboard", label: t("nav.dashboard"), icon: Home },
    { to: "/", label: t("nav.browse"), icon: ShoppingBag },
    { to: "/cart", label: t("nav.cart"), icon: ShoppingCart, badgeKey: "cart" },
    { to: "/orders", label: t("nav.orders"), icon: Receipt },
  ];

  useEffect(() => {
    if (!user || user.role !== "customer" || !isProfileReady) {
      setDbCount(0);
      return;
    }
    const refresh = async () => {
      try {
        const { data } = await api.get("/store/cart/");
        const total = (data.items || []).reduce(
          (sum: number, i: any) => sum + (i.quantity || 0), 0
        );
        setDbCount(total);
      } catch { /* ignore */ }
    };
    refresh();
    window.addEventListener("cart-updated", refresh);
    return () => window.removeEventListener("cart-updated", refresh);
  }, [user, isProfileReady, location.pathname]);

  const count = user ? dbCount : guestCount;

  const doLogout = () => {
    setConfirmLogout(false);
    logout();
    navigate("/");
  };

  return (
    <div className="min-h-screen w-full flex bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      {/* Sidebar hidden on mobile (< md) */}
      {showSidebar && (
        <aside
          className={`hidden md:flex ${isCollapsed ? "w-16" : "w-56"} shrink-0 bg-white dark:bg-gray-900 flex-col h-screen sticky top-0 transition-all duration-300 z-30 border-r border-gray-100 dark:border-gray-800`}
        >
          <div className="px-3 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between overflow-hidden h-[57px]">
            {!isCollapsed && (
              <div className="truncate mr-2">
                <p className="text-sm font-semibold truncate">
                  {user?.full_name || user?.email}
                </p>
                <p className="text-xs text-gray-500">Customer</p>
              </div>
            )}
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className={`p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 ${isCollapsed ? "mx-auto" : ""}`}
              title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto py-4 space-y-1">
            {CUSTOMER_ITEMS.map((it) => {
              const active = location.pathname === it.to;
              const IconComponent = it.icon;
              return (
                <Link
                  key={it.to}
                  to={it.to}
                  title={isCollapsed ? it.label : ""}
                  className={`flex items-center justify-between gap-2 px-4 py-2.5 text-sm transition-all relative ${
                    isCollapsed ? "justify-center px-0" : ""
                  } ${
                    active
                      ? "border-l-4 border-blue-600 text-blue-700 dark:text-blue-300 font-medium bg-blue-50/50 dark:bg-blue-950/20"
                      : "border-l-4 border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                  }`}
                >
                  <span className={`flex items-center gap-3 ${isCollapsed ? "justify-center" : ""}`}>
                    <IconComponent className={`w-5 h-5 shrink-0 ${active ? "text-blue-600 dark:text-blue-400" : ""}`} />
                    {!isCollapsed && <span className="truncate">{it.label}</span>}
                  </span>
                  {it.badgeKey === "cart" && count > 0 && (
                    <span
                      className={
                        isCollapsed
                          ? "absolute top-1 right-2 bg-red-600 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center scale-90"
                          : "bg-red-600 text-white text-xs rounded-full px-1.5 py-0.5"
                      }
                    >
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-gray-100 dark:border-gray-800 p-2">
            <button
              onClick={() => setConfirmLogout(true)}
              className={`flex items-center text-red-600 hover:text-red-700 rounded-lg ${
                isCollapsed
                  ? "w-full justify-center p-2.5 hover:bg-red-50 dark:hover:bg-red-950/20"
                  : "w-full text-sm text-left px-3 py-2 hover:bg-red-50 dark:hover:bg-red-950/30 gap-3"
              }`}
              title="Logout"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span>{t("nav.logout")}</span>}
            </button>
          </div>
        </aside>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar />
        {/* Keep padding here; HomePage negates it with negative margins */}
        <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom nav (visible only on small screens when customer) */}
      {showSidebar && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex justify-around py-1.5">
          {CUSTOMER_ITEMS.map((it) => {
            const active = location.pathname === it.to;
            const IconComponent = it.icon;
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] ${
                  active ? "text-blue-600 dark:text-blue-400" : "text-gray-500 dark:text-gray-400"
                }`}
              >
                <span className="relative">
                  <IconComponent className="w-5 h-5" />
                  {it.badgeKey === "cart" && count > 0 && (
                    <span className="absolute -top-1 -right-2 bg-red-600 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                      {count}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-[56px]">{it.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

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
    </div>
  );
}