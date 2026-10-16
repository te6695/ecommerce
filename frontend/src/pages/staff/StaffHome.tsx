import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { usePermissions } from "../../hooks/usePermissions";
import api from "../../api/axios";
import {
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
  MessageSquare,
  Clock,
  CheckCircle,
  TrendingUp,
} from "lucide-react";

type StatKey =
  | "users"
  | "products"
  | "categories"
  | "orders"
  | "refunds"
  | "chats"
  | "shippingIssues"
  | "appeals";

type Tile = {
  to: string;
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  perm: string;
  statKey?: StatKey;
};

const EMPTY_STATS: Record<StatKey, number> = {
  users: 0,
  products: 0,
  categories: 0,
  orders: 0,
  refunds: 0,
  chats: 0,
  shippingIssues: 0,
  appeals: 0,
};

const ALL_TILES: Tile[] = [
  // ----- Admin -----
  { to: "/staff/users", label: "Manage Users", icon: Users, perm: "manage_users", statKey: "users" },
  { to: "/staff/permissions", label: "Permissions & Roles", icon: Key, perm: "manage_permissions" },
  { to: "/staff/appeals", label: "Appeals", icon: Mail, perm: "block_customer", statKey: "appeals" },
  { to: "/staff/settings", label: "System Settings", icon: Settings, perm: "manage_system_settings" },

  // ----- Store -----
  { to: "/staff/categories", label: "Categories", icon: FolderOpen, perm: "manage_categories", statKey: "categories" },
  { to: "/staff/products", label: "Products", icon: Package, perm: "manage_products", statKey: "products" },
  { to: "/staff/inventory", label: "Inventory", icon: Tag, perm: "manage_inventory" },
  { to: "/staff/supplier", label: "Supplier API", icon: Truck, perm: "buy_via_supplier_api" },

  // ----- Orders -----
  { to: "/staff/orders", label: "Customer Orders", hint: "Paid, awaiting delivery", icon: Receipt, perm: "manage_orders", statKey: "orders" },
  { to: "/staff/refunds", label: "Refunds", hint: "Awaiting your review", icon: CircleDollarSign, perm: "manage_refunds", statKey: "refunds" },
  { to: "/staff/chats", label: "Chat Queue", hint: "Customer chats", icon: MessageSquare, perm: "manage_refunds", statKey: "chats" },
  { to: "/staff/shipping/review", label: "Review Shipping", hint: "Paid > 24h, not shipped", icon: Clock, perm: "manage_orders", statKey: "shippingIssues" },
  { to: "/staff/shipping/ensure", label: "Ensure Shipping", icon: CheckCircle, perm: "manage_orders" },

  // ----- Shared -----
  { to: "/staff/reports", label: "Reports", icon: TrendingUp, perm: "view_reports" },
];

export default function StaffHome() {
  const { user } = useAuth();
  const { hasPerm } = usePermissions();
  const [stats, setStats] = useState<Record<StatKey, number>>(EMPTY_STATS);

  useEffect(() => {
    // Each stat is guarded by the permission that unlocks it.
    // All requests are best-effort; individual failures are ignored.

    if (hasPerm("manage_users")) {
      api.get("/auth/users/")
        .then(({ data }) => setStats((s) => ({ ...s, users: data.length ?? 0 })))
        .catch(() => {});
    }

    if (hasPerm("manage_products")) {
      api.get("/store/products/", { params: { page_size: 1 } })
        .then(({ data }) => setStats((s) => ({ ...s, products: data.count ?? 0 })))
        .catch(() => {});
    }

    if (hasPerm("manage_categories")) {
      api.get("/store/categories/")
        .then(({ data }) => setStats((s) => ({ ...s, categories: data.length ?? 0 })))
        .catch(() => {});
    }

    if (hasPerm("manage_orders")) {
      api.get("/store/manage/orders/", { params: { status: "paid" } })
        .then(({ data }) => setStats((s) => ({ ...s, orders: data.length ?? 0 })))
        .catch(() => {});

      api.get("/store/manage/shipping/review/", { params: { hours: 24 } })
        .then(({ data }) => setStats((s) => ({ ...s, shippingIssues: data.length ?? 0 })))
        .catch(() => {});
    }

    if (hasPerm("manage_refunds")) {
      api.get("/store/manage/refunds/", { params: { status: "requested" } })
        .then(({ data }) => setStats((s) => ({ ...s, refunds: data.length ?? 0 })))
        .catch(() => {});

      api.get("/store/manage/chats/", { params: { scope: "queue" } })
        .then(({ data }) =>
          setStats((s) => ({ ...s, chats: Array.isArray(data) ? data.length : 0 }))
        )
        .catch(() => {});
    }

    if (hasPerm("block_customer")) {
      api.get("/auth/appeals/pending-count/")
        .then(({ data }) => setStats((s) => ({ ...s, appeals: data.pending ?? 0 })))
        .catch(() => {});
    }

    // eslint-disable-next-line
  }, []);

  const tiles = ALL_TILES.filter((t) => hasPerm(t.perm));

  return (
    <div className="w-full max-w-6xl mx-auto">
      <div className="mb-6">
        <h4 className="text-2xl font-bold">
          Welcome, {user?.full_name || user?.email}
        </h4>
        <p className="text-gray-500 text-sm">
          {user?.role
            ? `${user.role.replace("_", " ")} dashboard`
            : "Staff dashboard"}
        </p>
      </div>

      {tiles.length === 0 ? (
        <p className="text-gray-500 text-sm">
          You don't have any permissions assigned yet. Contact an admin.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {tiles.map((t) => (
            <TileCard
              key={t.to}
              tile={t}
              value={t.statKey ? stats[t.statKey] : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TileCard({ tile, value }: { tile: Tile; value?: number }) {
  const Icon = tile.icon;
  return (
    <Link
      to={tile.to}
      className="block border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-4 shadow-sm hover:bg-gray-50 dark:hover:bg-gray-800/50 transition"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
          {tile.label}
        </span>
        <Icon className="w-4 h-4 text-gray-400" />
      </div>
      {typeof value === "number" && (
        <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          {value}
        </div>
      )}
      {tile.hint && (
        <p className="text-[10px] text-gray-500 mt-1 leading-snug">
          {tile.hint}
        </p>
      )}
    </Link>
  );
}