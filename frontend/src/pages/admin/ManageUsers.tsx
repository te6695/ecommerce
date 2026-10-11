import { useEffect, useState } from "react";
import api from "../../api/axios";

type User = {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  role: string;
  is_blocked: boolean;
  block_reason: string;
  is_active: boolean;
};

type Tab = "staff" | "customers";

export default function ManageUsers() {
  const [tab, setTab] = useState<Tab>("staff");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [err, setErr] = useState("");

  // ---- Create manager modal ----
  const [showCreate, setShowCreate] = useState(false);
  const [manager, setManager] = useState({
    email: "",
    full_name: "",
    phone: "",
    role_name: "store_manager",
    temp_password: "",
  });

  const load = async () => {
    setLoading(true);
    setErr("");
    try {
      const { data } = await api.get("/auth/users/", {
        params: { only: tab },
      });
      setUsers(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [tab]);

  const toggleBlock = async (u: User) => {
    if (!u.is_blocked) {
      const reason =
        window.prompt(
          `Reason for blocking ${u.email}?`,
          "Suspicious activity"
        ) || "Blocked by admin";
      await api.post(`/auth/users/${u.id}/block/`, {
        is_blocked: true,
        block_reason: reason,
      });
    } else {
      await api.post(`/auth/users/${u.id}/block/`, { is_blocked: false });
    }
    load();
  };

  const submitManager = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/auth/users/create-manager/", manager);
      setShowCreate(false);
      setManager({
        email: "",
        full_name: "",
        phone: "",
        role_name: "store_manager",
        temp_password: "",
      });
      load();
    } catch (e: any) {
      alert(JSON.stringify(e.response?.data || "Failed"));
    }
  };

  const filtered = users.filter((u) =>
    (u.email + " " + u.full_name)
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-start justify-between mb-6">
        <h1 className="text-2xl font-bold">Manage Users</h1>
        {tab === "staff" && (
          <button
            onClick={() => setShowCreate(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700"
          >
            + Create manager
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setTab("staff")}
          className={
            "px-4 py-2 rounded-lg text-sm font-medium transition " +
            (tab === "staff"
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800")
          }
        >
          Staff (managers & admins)
        </button>
        <button
          onClick={() => setTab("customers")}
          className={
            "px-4 py-2 rounded-lg text-sm font-medium transition " +
            (tab === "customers"
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800")
          }
        >
          Customers
        </button>
      </div>

      {/* Search */}
      <input
        type="text"
        placeholder="Search by email or name…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 mb-4"
      />

      {err && (
        <p className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 mb-4">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 py-12 text-center">Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="text-gray-500 py-12 text-center">No users found.</p>
      ) : (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr className="text-left text-sm">
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                {tab === "customers" && <th className="px-4 py-3">Status</th>}
                {tab === "customers" && <th className="px-4 py-3">Reason</th>}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr
                  key={u.id}
                  className="border-t border-gray-200 dark:border-gray-800"
                >
                  <td className="px-4 py-3 text-sm">{u.email}</td>
                  <td className="px-4 py-3 text-sm">{u.full_name || "—"}</td>
                  <td className="px-4 py-3 text-sm">
                    <span className="inline-block px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-xs">
                      {u.role}
                    </span>
                  </td>

                  {tab === "customers" && (
                    <td className="px-4 py-3 text-sm">
                      {u.is_blocked ? (
                        <span className="text-red-600 font-medium">Blocked</span>
                      ) : (
                        <span className="text-green-600">Active</span>
                      )}
                    </td>
                  )}
                  {tab === "customers" && (
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {u.block_reason || "—"}
                    </td>
                  )}

                  <td className="px-4 py-3 text-sm text-right">
                    {tab === "customers" ? (
                      <button
                        onClick={() => toggleBlock(u)}
                        className={
                          "px-3 py-1 rounded text-xs font-medium " +
                          (u.is_blocked
                            ? "bg-green-100 text-green-700 hover:bg-green-200"
                            : "bg-red-100 text-red-700 hover:bg-red-200")
                        }
                      >
                        {u.is_blocked ? "Unblock" : "Block"}
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400">
                        {u.role === "admin" ? "—" : "Use Permissions page"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---- Create Manager modal ---- */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={submitManager}
            className="bg-white dark:bg-gray-900 rounded-xl p-6 w-full max-w-md space-y-3"
          >
            <h2 className="text-lg font-bold mb-2">Create manager</h2>

            {[
              ["email", "Email"],
              ["full_name", "Full name"],
              ["phone", "Phone"],
              ["temp_password", "Temporary password"],
            ].map(([key, label]) => (
              <label key={key} className="block">
                <span className="text-sm">{label}</span>
                <input
                  value={(manager as any)[key]}
                  onChange={(e) =>
                    setManager({ ...manager, [key]: e.target.value })
                  }
                  required
                  minLength={key === "temp_password" ? 6 : undefined}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 rounded px-3 py-2"
                />
              </label>
            ))}

            <label className="block">
              <span className="text-sm">Role</span>
              <select
                value={manager.role_name}
                onChange={(e) =>
                  setManager({ ...manager, role_name: e.target.value })
                }
                className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 rounded px-3 py-2"
              >
                <option value="store_manager">Store Manager</option>
                <option value="order_manager">Order Manager</option>
              </select>
            </label>

            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700"
              >
                Cancel
              </button>
              <button className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700">
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}