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
      const { data } = await api.get("/auth/users/", { params: { only: tab } });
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
    (u.email + " " + u.full_name).toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="w-full p-3 md:p-6 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between mb-4 flex-wrap gap-2">
        <h5 className="text-lg md:text-xl font-bold">Manage Users</h5>
        {tab === "staff" && (
          <button
            onClick={() => setShowCreate(true)}
            className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs md:text-sm hover:bg-blue-700 transition-colors"
          >
            + Create manager
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          onClick={() => setTab("staff")}
          className={
            "px-3 py-1.5 rounded-lg text-xs md:text-sm font-medium transition " +
            (tab === "staff"
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800")
          }
        >
          Staff
        </button>
        <button
          onClick={() => setTab("customers")}
          className={
            "px-3 py-1.5 rounded-lg text-xs md:text-sm font-medium transition " +
            (tab === "customers"
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800")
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
        className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm mb-4 placeholder-gray-400 dark:placeholder-gray-500"
      />

      {err && (
        <p className="text-red-600 dark:text-red-400 text-sm bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 mb-4">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 dark:text-gray-400 py-12 text-center text-sm">
          Loading…
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-gray-500 dark:text-gray-400 py-12 text-center text-sm">
          No users found.
        </p>
      ) : (
        <>
          {/* ─── DESKTOP TABLE (md+) ─── */}
          <div className="hidden md:block bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800 text-xs uppercase text-gray-500 dark:text-gray-400">
                <tr>
                  <th className="px-2 py-2 text-left w-8">#</th>
                  <th className="px-2 py-2 text-left">Email</th>
                  <th className="px-2 py-2 text-left">Name</th>
                  <th className="px-2 py-2 text-left">Role</th>
                  {tab === "customers" && (
                    <th className="px-2 py-2 text-left">Status</th>
                  )}
                  {tab === "customers" &&   (
                    <th className="px-2 py-2 text-left">why blocked</th>
                  )}
                  <th className="px-2 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.map((u, idx) => (
                  <tr
                    key={u.id}
                    className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                  >
                    <td className="px-2 py-2 text-gray-500 dark:text-gray-400 text-xs font-mono">
                      {idx + 1}
                    </td>
                    <td className="px-2 py-2 text-xs truncate max-w-[180px]">
                      {u.email}
                    </td>
                    <td className="px-2 py-2 text-xs truncate max-w-[160px]">
                      {u.full_name || "—"}
                    </td>
                    <td className="px-2 py-2 text-xs">
                      <span className="inline-block px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                        {u.role}
                      </span>
                    </td>

                    {tab === "customers" && (
                      <td className="px-2 py-2 text-xs">
                        {u.is_blocked ? (
                          <span className="text-red-600 dark:text-red-400 font-medium">Blocked</span>
                        ) : (
                          <span className="text-green-600 dark:text-green-400">Active</span>
                        )}
                      </td>
                    )}
                    {tab === "customers" && (
                      <td className="px-2 py-2 text-xs text-gray-500 dark:text-gray-400 truncate max-w-[180px]">
                        {u.block_reason || "—"}
                      </td>
                    )}

                    <td className="px-2 py-2 text-right">
                      {tab === "customers" ? (
                        <button
                          onClick={() => toggleBlock(u)}
                          className={
                            "px-2.5 py-1 rounded text-xs font-medium transition-colors " +
                            (u.is_blocked
                              ? "bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-950/40 dark:text-green-300 dark:hover:bg-green-900/40"
                              : "bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-900/40")
                          }
                        >
                          {u.is_blocked ? "Unblock" : "Block"}
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400 dark:text-gray-500">
                          {u.role === "admin" ? "—" : "Permissions page"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ─── MOBILE CARDS (below md) ─── */}
          <div className="md:hidden space-y-2">
            {filtered.map((u, idx) => (
              <div
                key={u.id}
                className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-gray-500 dark:text-gray-400 font-mono">
                      #{idx + 1}
                    </p>
                    <p className="text-sm font-medium truncate">{u.email}</p>
                    <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                      {u.full_name || "—"}
                    </p>
                  </div>
                  <span className="inline-block px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-xs text-gray-700 dark:text-gray-300 shrink-0">
                    {u.role}
                  </span>
                </div>

                {tab === "customers" && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500 dark:text-gray-400">
                      {u.is_blocked
                        ? <span className="text-red-600 dark:text-red-400 font-medium">Blocked</span>
                        : <span className="text-green-600 dark:text-green-400">Active</span>}
                    </span>
                    {u.block_reason && (
                      <span className="text-gray-500 dark:text-gray-400 italic truncate max-w-[60%]">
                        {u.block_reason}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex justify-end">
                  {tab === "customers" ? (
                    <button
                      onClick={() => toggleBlock(u)}
                      className={
                        "px-2.5 py-1 rounded text-xs font-medium transition-colors " +
                        (u.is_blocked
                          ? "bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-950/40 dark:text-green-300"
                          : "bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-300")
                      }
                    >
                      {u.is_blocked ? "Unblock" : "Block"}
                    </button>
                  ) : (
                    <span className="text-[11px] text-gray-400 dark:text-gray-500">
                      {u.role === "admin" ? "—" : "Permissions page"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* ---- Create Manager modal ---- */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={submitManager}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-5 w-full max-w-md space-y-3"
          >
            <h2 className="text-base font-bold mb-2">Create manager</h2>

            {[
              ["email", "Email", "email"],
              ["full_name", "Full name", "text"],
              ["phone", "Phone", "text"],
              ["temp_password", "Temporary password", "password"],
            ].map(([key, label, type]) => (
              <label key={key} className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {label}
                </span>
                <input
                  type={type}
                  value={(manager as any)[key]}
                  onChange={(e) =>
                    setManager({ ...manager, [key]: e.target.value })
                  }
                  required
                  minLength={key === "temp_password" ? 6 : undefined}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 outline-none"
                />
              </label>
            ))}

            <label className="block">
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                Role
              </span>
              <select
                value={manager.role_name}
                onChange={(e) =>
                  setManager({ ...manager, role_name: e.target.value })
                }
                className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 outline-none"
              >
                <option value="store_manager">Store Manager</option>
                <option value="order_manager">Order Manager</option>
              </select>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                Cancel
              </button>
              <button className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 transition-colors">
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}