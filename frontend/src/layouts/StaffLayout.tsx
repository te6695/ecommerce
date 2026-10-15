import { useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { usePermissions } from "../hooks/usePermissions";
import { useTheme } from "../context/ThemeContext";

import {
  LayoutDashboard,
  Users,
  Key,
  Mail,
  Settings,
  FolderOpen,
  Package,
  Tag,
  Truck,
  Receipt,
  CircleDollarSign,
  Clock,
  CheckCircle,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  LogOut,
  Wrench,
  MessageSquare,
} from "lucide-react";

type Item = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Visibility is driven solely by this permission code.
   *  If undefined, the item is visible to all staff. */
  perm?: string;
};

const ALL_ITEMS: Item[] = [
  // ----- All staff -----
  { to: "/staff/dashboard", label: "Dashboard", icon: LayoutDashboard },

  // ----- Admin -----
  { to: "/staff/users", label: "Manage Users", icon: Users, perm: "manage_users" },
  { to: "/staff/permissions", label: "Permissions & Roles", icon: Key, perm: "manage_permissions" },
  { to: "/staff/appeals", label: "Appeals", icon: Mail, perm: "block_customer" },
  { to: "/staff/settings", label: "System Settings", icon: Settings, perm: "manage_system_settings" },

  // ----- Store -----
  { to: "/staff/categories", label: "Categories", icon: FolderOpen, perm: "manage_categories" },
  { to: "/staff/products", label: "Products", icon: Package, perm: "manage_products" },
  { to: "/staff/inventory", label: "Inventory", icon: Tag, perm: "manage_inventory" },
  { to: "/staff/supplier", label: "Supplier API", icon: Truck, perm: "buy_via_supplier_api" },

  // ----- Orders -----
  { to: "/staff/orders", label: "Customer Orders", icon: Receipt, perm: "manage_orders" },
  { to: "/staff/refunds", label: "Refunds", icon: CircleDollarSign, perm: "manage_refunds" },
  { to: "/staff/chats", label: "Chat Queue", icon: MessageSquare, perm: "manage_refunds" },
  { to: "/staff/shipping/review", label: "Review Shipping", icon: Clock, perm: "manage_orders" },
  { to: "/staff/shipping/ensure", label: "Ensure Shipping", icon: CheckCircle, perm: "manage_orders" },

  // ----- Shared -----
  { to: "/staff/reports", label: "Reports", icon: TrendingUp, perm: "view_reports" },
];

export default function StaffLayout() {
  const { user, logout } = useAuth();
  const { hasPerm } = usePermissions();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const role = user?.role || "";

  // Permission-driven filter. No role checks — grants and denies
  // from admin overrides are reflected instantly.
  const items = ALL_ITEMS.filter((it) => {
    if (!it.perm) return true;
    return hasPerm(it.perm);
  });

  return (
    <div className="min-h-screen w-full flex bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      <aside
        className={`${
          isCollapsed ? "w-16" : "w-60"
        } shrink-0 bg-white dark:bg-gray-900 flex flex-col h-screen sticky top-0 transition-all duration-300 z-30 border-r border-gray-100 dark:border-gray-800`}
      >
        <div className="px-2 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between overflow-hidden h-[73px]">
          {!isCollapsed && (
            <div>
              <Link
                to="/staff/dashboard"
                className="text-lg font-extrabold text-blue-600 dark:text-blue-400 flex items-center gap-2 whitespace-nowrap"
              >
                <Wrench className="w-5 h-5 text-amber-500" /> Shop Admin
              </Link>
              <p className="text-xs text-gray-500 mt-0.5 whitespace-nowrap">
                Role: <span className="font-medium">{role}</span>
              </p>
            </div>
          )}

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className={`p-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 ${
              isCollapsed ? "mx-auto" : ""
            }`}
            title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-1 py-4 space-y-1">
          {items.map((it) => {
            const active = location.pathname === it.to;
            const IconComponent = it.icon;

            return (
              <Link
                key={it.to}
                to={it.to}
                title={isCollapsed ? it.label : ""}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition ${
                  isCollapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium"
                    : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100"
                }`}
              >
                <IconComponent
                  className={`w-5 h-5 shrink-0 ${
                    active ? "text-blue-600 dark:text-blue-400" : ""
                  }`}
                />
                {!isCollapsed && <span className="truncate">{it.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div
          className={`border-t border-gray-100 dark:border-gray-800 p-1 flex ${
            isCollapsed ? "flex-col gap-4 items-center" : "items-center gap-2"
          }`}
        >
          <button
            onClick={toggle}
            className="w-9 h-9 shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
            title="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>

          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className={`flex items-center justify-center text-red-600 hover:text-red-700 ${
              isCollapsed
                ? "p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/20"
                : "text-xs hover:underline gap-1"
            }`}
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
            {!isCollapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}