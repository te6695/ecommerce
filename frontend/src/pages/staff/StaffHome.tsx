import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { usePermissions } from "../../hooks/usePermissions";
import api from "../../api/axios";
import {
  Users, Key, Mail, Settings, FolderOpen, Package, Tag, Truck,
  Receipt, CircleDollarSign, MessageSquare, Clock, CheckCircle,
  TrendingUp, ArrowRight,
} from "lucide-react";

type StatKey =
  | "users" | "products" | "categories" | "orders"
  | "refunds" | "chats" | "shippingIssues" | "appeals";

type Tile = {
  to: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  perm: string;
  statKey?: StatKey;
  accent: string; // tailwind classes for icon bg/text
  urgent?: boolean; // red badge for items that need attention
};

const EMPTY_STATS: Record<StatKey, number> = {
  users: 0, products: 0, categories: 0, orders: 0,
  refunds: 0, chats: 0, shippingIssues: 0, appeals: 0,
};

const ALL_TILES: Tile[] = [
  { to: "/staff/users", label: "Manage Users", icon: Users, perm: "manage_users", statKey: "users",
    accent: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" },
  { to: "/staff/permissions", label: "Permissions & Roles", icon: Key, perm: "manage_permissions",
    accent: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" },
  { to: "/staff/appeals", label: "Appeals", icon: Mail, perm: "block_customer", statKey: "appeals", urgent: true,
    accent: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400" },
  { to: "/staff/settings", label: "System Settings", icon: Settings, perm: "manage_system_settings",
    accent: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400" },

  { to: "/staff/categories", label: "Categories", icon: FolderOpen, perm: "manage_categories", statKey: "categories",
    accent: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400" },
  { to: "/staff/products", label: "Products", icon: Package, perm: "manage_products", statKey: "products",
    accent: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" },
  { to: "/staff/inventory", label: "Inventory", icon: Tag, perm: "manage_inventory",
    accent: "bg-teal-50 text-teal-600 dark:bg-teal-950/40 dark:text-teal-400" },
  { to: "/staff/supplier", label: "Supplier API", icon: Truck, perm: "buy_via_supplier_api",
    accent: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950/40 dark:text-cyan-400" },

  { to: "/staff/orders", label: "Customer Orders", hint: "Paid, awaiting delivery", icon: Receipt, perm: "manage_orders", statKey: "orders",
    accent: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400" },
  { to: "/staff/refunds", label: "Refunds", hint: "Awaiting your review", icon: CircleDollarSign, perm: "manage_refunds", statKey: "refunds", urgent: true,
    accent: "bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400" },
  { to: "/staff/chats", label: "Chat Queue", hint: "Customer chats", icon: MessageSquare, perm: "manage_refunds", statKey: "chats",
    accent: "bg-pink-50 text-pink-600 dark:bg-pink-950/40 dark:text-pink-400" },
  { to: "/staff/shipping/review", label: "Review Shipping", hint: "Paid > 24h, not shipped", icon: Clock, perm: "manage_orders", statKey: "shippingIssues", urgent: true,
    accent: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400" },
  { to: "/staff/shipping/ensure", label: "Ensure Shipping", icon: CheckCircle, perm: "manage_orders",
    accent: "bg-green-50 text-green-600 dark:bg-green-950/40 dark:text-green-400" },

  { to: "/staff/reports", label: "Reports", icon: TrendingUp, perm: "view_reports",
    accent: "bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-950/40 dark:text-fuchsia-400" },
];

export default function StaffHome() {
  const { user } = useAuth();
  const { hasPerm } = usePermissions();
  const [stats, setStats] = useState<Record<StatKey, number>>(EMPTY_STATS);

  useEffect(() => {
    if (hasPerm("manage_users")) {
      api.get("/auth/users/")
        .then(({ data }) => setStats((s) => ({ ...s, users: data.length ?? 0 }))).catch(() => {});
    }
    if (hasPerm("manage_products")) {
      api.get("/store/products/", { params: { page_size: 1 } })
        .then(({ data }) => setStats((s) => ({ ...s, products: data.count ?? 0 }))).catch(() => {});
    }
    if (hasPerm("manage_categories")) {
      api.get("/store/categories/")
        .then(({ data }) => setStats((s) => ({ ...s, categories: data.length ?? 0 }))).catch(() => {});
    }
    if (hasPerm("manage_orders")) {
      api.get("/store/manage/orders/", { params: { status: "paid" } })
        .then(({ data }) => setStats((s) => ({ ...s, orders: data.length ?? 0 }))).catch(() => {});
      api.get("/store/manage/shipping/review/", { params: { hours: 24 } })
        .then(({ data }) => setStats((s) => ({ ...s, shippingIssues: data.length ?? 0 }))).catch(() => {});
    }
    if (hasPerm("manage_refunds")) {
      api.get("/store/manage/refunds/", { params: { status: "requested" } })
        .then(({ data }) => setStats((s) => ({ ...s, refunds: data.length ?? 0 }))).catch(() => {});
      api.get("/store/manage/chats/", { params: { scope: "queue" } })
        .then(({ data }) => setStats((s) => ({ ...s, chats: Array.isArray(data) ? data.length : 0 }))).catch(() => {});
    }
    if (hasPerm("block_customer")) {
      api.get("/auth/appeals/pending-count/")
        .then(({ data }) => setStats((s) => ({ ...s, appeals: data.pending ?? 0 }))).catch(() => {});
    }
  }, []);

  const tiles = ALL_TILES.filter((t) => hasPerm(t.perm));

  return (
    <div className="w-full max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Welcome back, {user?.full_name || user?.email?.split("@")[0] || "Staff"}
          </h1>
          <p className="text-gray-500 text-xs sm:text-sm mt-0.5 capitalize">
            {user?.role ? `${user.role.replace("_", " ")} dashboard` : "Staff dashboard"}
            {" · "}
            {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </p>
        </div>
      </div>

      {tiles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-8 text-center">
          <p className="text-gray-500 text-sm">
            You don't have any permissions assigned yet. Contact an administrator.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {tiles.map((t) => (
            <TileCard key={t.to} tile={t} value={t.statKey ? stats[t.statKey] : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}

function TileCard({ tile, value }: { tile: Tile; value?: number }) {
  const Icon = tile.icon;
  const showBadge = tile.urgent && typeof value === "number" && value > 0;

  return (
    <Link
      to={tile.to}
      className="group relative flex flex-col rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3.5 sm:p-4 shadow-sm hover:shadow-md hover:border-gray-300 dark:hover:border-gray-700 hover:-translate-y-0.5 transition-all duration-200"
    >
      {/* Top row: icon + (optional) urgent badge */}
      <div className="flex items-start justify-between mb-3">
        <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center ${tile.accent}`}>
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
        </div>
        {showBadge && (
          <span className="text-[10px] font-semibold uppercase tracking-wide bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400 px-1.5 py-0.5 rounded">
            Action
          </span>
        )}
      </div>

      {/* Label + stat */}
      <div className="flex-1 min-w-0">
        <p className="text-[11px] sm:text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide truncate">
          {tile.label}
        </p>
        {typeof value === "number" && (
          <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 mt-1 leading-none">
            {value.toLocaleString()}
          </p>
        )}
        {tile.hint && (
          <p className="text-[10px] sm:text-[11px] text-gray-400 dark:text-gray-500 mt-1.5 leading-snug line-clamp-2">
            {tile.hint}
          </p>
        )}
      </div>

      {/* Footer arrow (appears on hover) */}
      <div className="mt-3 flex items-center justify-end text-gray-300 dark:text-gray-700 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
        <ArrowRight className="w-4 h-4 -translate-x-1 group-hover:translate-x-0 transition-transform" />
      </div>
    </Link>
  );
}