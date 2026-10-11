import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/axios";

export default function ViewReports() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [stats, setStats] = useState({
    users: 0,
    products: 0,
    orders: 0,
    appeals: 0,
    categories: 0,
    lowStock: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tasks: Promise<any>[] = [];

    // -------- Users: admin-only --------
    if (isAdmin) {
      tasks.push(
        api
          .get("/auth/users/")
          .then(({ data }) =>
            setStats((s) => ({ ...s, users: data.length }))
          )
          .catch(() => {})
      );
    }

    // -------- Products (store manager + admin) --------
    if (isAdmin || user?.role === "store_manager") {
      tasks.push(
        api
          .get("/store/products/", { params: { page_size: 1 } })
          .then(({ data }) =>
            setStats((s) => ({ ...s, products: data.count }))
          )
          .catch(() => {})
      );
      tasks.push(
        api
          .get("/store/categories/")
          .then(({ data }) =>
            setStats((s) => ({ ...s, categories: data.length }))
          )
          .catch(() => {})
      );
    }

    // -------- Orders (order manager + admin) --------
    if (isAdmin || user?.role === "order_manager") {
      // Placeholder — real endpoint comes with the order manager module
    }

    // -------- Appeals (admin only) --------
    if (isAdmin) {
      tasks.push(
        api
          .get("/auth/appeals/pending-count/")
          .then(({ data }) =>
            setStats((s) => ({ ...s, appeals: data.pending }))
          )
          .catch(() => {})
      );
    }

    Promise.all(tasks).finally(() => setLoading(false));
  }, [isAdmin, user?.role]);

  const cards = [
    // Only admins see users
    isAdmin && { label: "Total Users", value: stats.users, color: "text-blue-600" },

    // Store manager + admin
    (isAdmin || user?.role === "store_manager") && {
      label: "Total Products",
      value: stats.products,
      color: "text-emerald-600",
    },
    (isAdmin || user?.role === "store_manager") && {
      label: "Categories",
      value: stats.categories,
      color: "text-purple-600",
    },

    // Order manager + admin
    (isAdmin || user?.role === "order_manager") && {
      label: "Total Orders",
      value: stats.orders,
      color: "text-indigo-600",
    },

    // Admin only
    isAdmin && {
      label: "Pending Appeals",
      value: stats.appeals,
      color: "text-orange-600",
    },
  ].filter(Boolean) as { label: string; value: number; color: string }[];

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Reports</h1>

      {loading ? (
        <p className="text-gray-500">Loading…</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((c) => (
            <div
              key={c.label}
              className="p-5 border border-gray-200 dark:border-gray-800 rounded-lg bg-white dark:bg-gray-900"
            >
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {c.label}
              </p>
              <p className={`text-3xl font-bold mt-1 ${c.color}`}>
                {c.value}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}