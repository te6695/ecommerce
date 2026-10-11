import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { usePermissions } from "../../hooks/usePermissions";
import api from "../../api/axios";

// Import clean vector icons from the lucide-react library
import { 
  Users, 
  Key, 
  Mail, 
  Settings, 
  TrendingUp, 
  Package, 
  Receipt 
} from "lucide-react";

export default function AdminHome() {
  const { user } = useAuth();
  const { hasPerm } = usePermissions();

  const [stats, setStats] = useState({
    users: 0,
    products: 0,
    orders: 0,
    appeals: 0,
  });

  useEffect(() => {
    // Best-effort — ignore individual failures
    api.get("/auth/users/").then(({ data }) => {
      setStats((s) => ({ ...s, users: data.length }));
    }).catch(() => {});

    api.get("/store/products/", { params: { page_size: 1 } })
      .then(({ data }) => setStats((s) => ({ ...s, products: data.count })))
      .catch(() => {});

    api.get("/auth/appeals/pending-count/")
      .then(({ data }) => setStats((s) => ({ ...s, appeals: data.pending })))
      .catch(() => {});
  }, []);

  // -------- Admin-ONLY tiles --------
  const tiles = [
    { to: "/staff/users", label: "Manage Users", icon: Users, perm: "manage_users" },
    { to: "/staff/permissions", label: "Permissions & Roles", icon: Key, perm: "manage_permissions" },
    { to: "/staff/appeals", label: "Appeals", icon: Mail, perm: "block_customer" },
    { to: "/staff/settings", label: "System Settings", icon: Settings, perm: "manage_system_settings" },
    { to: "/staff/reports", label: "Reports", icon: TrendingUp, perm: "view_reports" },
  ].filter((t) => hasPerm(t.perm));

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold mb-1">
        Welcome, {user?.full_name}
      </h1>
      <p className="text-gray-500 mb-8">Admin dashboard</p>

      {/* ---------- General stats ---------- */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        <Stat label="Users" value={stats.users} icon={Users} />
        <Stat label="Products" value={stats.products} icon={Package} />
        <Stat label="Orders" value={stats.orders} icon={Receipt} />
        <Stat label="Pending appeals" value={stats.appeals} icon={Mail} />
      </div>
    </div>
  );
}

function Stat({ label, value, icon: IconComponent }: { label: string; value: number; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-4">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-gray-500 dark:text-gray-400">{label}</span>
        <IconComponent className="w-5 h-5 text-gray-500" />
      </div>
      <div className="text-2xl font-bold">{value}</div>
    </div>
  );
}
