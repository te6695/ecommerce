import { useEffect, useState } from "react";
import api from "../../api/axios";

type Staff = {
  id: string;
  email: string;
  full_name: string;
  role: string;
  effective_permissions?: string[];
  role_default_permissions?: string[];
};

type Catalog = { code: string; label: string; category: string };
type Override = { id: number; permission_code: string; granted: boolean };

export default function ManagePermissions() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [selected, setSelected] = useState<Staff | null>(null);
  const [catalog, setCatalog] = useState<Catalog[]>([]);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [roleDefaults, setRoleDefaults] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [success, setSuccess] = useState("");

  // ---------- Load staff list ----------
  useEffect(() => {
    api
      .get("/auth/users/", { params: { only: "staff" } })
      .then(({ data }) => setStaff(data))
      .catch(() => setErr("Could not load staff."));
  }, []);

  // ---------- Load catalog once ----------
  useEffect(() => {
    api
      .get("/auth/permissions/catalog/")
      .then(({ data }) => setCatalog(data))
      .catch(() => {});
  }, []);

  // ---------- Load overrides + role defaults when a staff is selected ----------
  useEffect(() => {
    if (!selected) return;

    // Overrides for this user
    api
      .get(`/auth/permissions/override/user/${selected.id}/`)
      .then(({ data }) => setOverrides(data))
      .catch(() => setOverrides([]));

    // Fetch the user record once, use the fresh copy for role defaults
    api
      .get(`/auth/users/`, { params: { only: "staff" } })
      .then(({ data }) => {
        const found = data.find((u: any) => u.id === selected.id);
        setRoleDefaults(found?.role_default_permissions || []);
      })
      .catch(() => setRoleDefaults([]));
  }, [selected]);

  // ---------- Helpers ----------
  const overrideFor = (code: string) =>
    overrides.find((o) => o.permission_code === code);

  const isChecked = (code: string) => {
    const ov = overrideFor(code);
    if (ov) return ov.granted;
    return roleDefaults.includes("*") || roleDefaults.includes(code);
  };

  const flashSuccess = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(""), 2000);
  };

  // ---------- Actions ----------
  const toggle = async (code: string) => {
    if (!selected) return;
    setBusy(code);
    setErr("");
    try {
      const willGrant = !isChecked(code);
      await api.post("/auth/permissions/override/", {
        user: selected.id,
        permission_code: code,
        granted: willGrant,
      });

      // Reload overrides
      const { data } = await api.get(
        `/auth/permissions/override/user/${selected.id}/`
      );
      setOverrides(data);

      // Also refresh staff list so effective_permissions stays fresh
      const { data: fresh } = await api.get("/auth/users/", {
        params: { only: "staff" },
      });
      setStaff(fresh);

      flashSuccess(willGrant ? "Permission granted." : "Permission denied.");
    } catch (e: any) {
      const d = e.response?.data;
      const msg =
        d?.permission_code?.[0] ||
        d?.error ||
        d?.detail ||
        (typeof d === "string" ? d : null) ||
        `Failed to save (HTTP ${e.response?.status || "?"}).`;
      setErr(msg);
      console.error("[permission toggle]", e.response?.status, d);
    } finally {
      setBusy(null);
    }
  };

  const clearOverride = async (code: string) => {
    const ov = overrideFor(code);
    if (!ov || !selected) return;

    setBusy(code);
    setErr("");
    try {
      await api.delete(`/auth/permissions/override/${ov.id}/`);

      const { data } = await api.get(
        `/auth/permissions/override/user/${selected.id}/`
      );
      setOverrides(data);

      const { data: fresh } = await api.get("/auth/users/", {
        params: { only: "staff" },
      });
      setStaff(fresh);

      flashSuccess("Override removed — role default restored.");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not remove override.");
    } finally {
      setBusy(null);
    }
  };

  // ---------- Group catalog (exclude customer) ----------
  const grouped: Record<string, Catalog[]> = {};
  catalog
    .filter((p) => p.category !== "customer")
    .forEach((p) => {
      (grouped[p.category] ||= []).push(p);
    });

  // Sort categories consistently
  const sortedCategories = Object.keys(grouped).sort();

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h4 className="text-2xl font-bold mb-6">Permissions & Roles</h4>

      {err && (
        <p className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 mb-3">
          {err}
        </p>
      )}
      {success && (
        <p className="text-green-700 dark:text-green-400 text-sm bg-green-50 dark:bg-green-950/40 p-2 rounded border border-green-200 dark:border-green-900 mb-3">
          {success}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-6">
        {/* ---- Staff picker ---- */}
        <aside className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 text-sm font-semibold">
            Select staff
          </div>
          <ul className="max-h-[70vh] overflow-y-auto">
            {staff.map((u) => (
              <li key={u.id}>
                <button
                  onClick={() => {
                    setSelected(u);
                    setErr("");
                    setSuccess("");
                  }}
                  className={
                    "w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 " +
                    (selected?.id === u.id
                      ? "bg-blue-50 dark:bg-blue-950/40"
                      : "")
                  }
                >
                  <div className="font-medium truncate">{u.email}</div>
                  <div className="text-xs text-gray-500">{u.role}</div>
                </button>
              </li>
            ))}
            {staff.length === 0 && (
              <li className="px-4 py-6 text-sm text-gray-500 text-center">
                No staff yet.
              </li>
            )}
          </ul>
        </aside>

        {/* ---- Permission editor ---- */}
        <main>
          {!selected ? (
            <p className="text-gray-500 py-12 text-center">
              Select a staff member to edit their permissions.
            </p>
          ) : (
            <>
              <div className="mb-4">
                <h2 className="text-lg font-semibold">{selected.email}</h2>
                <p className="text-sm text-gray-500">Role: {selected.role}</p>
                <p className="text-xs text-gray-400 mt-1">
                  <b>Checked</b> = granted. <b>Unchecked</b> = denied.{" "}
                  <b>reset</b> removes the override and restores role default.
                </p>
              </div>

              {sortedCategories.map((cat) => (
                <div key={cat} className="mb-6">
                  <h3 className="text-xs uppercase text-gray-500 font-semibold mb-2">
                    {cat}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {grouped[cat].map((p) => {
                      const ov = overrideFor(p.code);
                      const busyRow = busy === p.code;
                      const checked = isChecked(p.code);
                      const isOverride = !!ov;

                      return (
                        <div
                          key={p.code}
                          className={
                            "flex items-center justify-between border rounded-lg px-3 py-2 " +
                            (isOverride
                              ? "border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20"
                              : "border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900")
                          }
                        >
                          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={busyRow}
                              onChange={() => toggle(p.code)}
                            />
                            <span className="text-sm truncate">
                              {p.label}
                            </span>
                          </label>
                          {isOverride && (
                            <button
                              onClick={() => clearOverride(p.code)}
                              disabled={busyRow}
                              className="text-xs text-amber-700 dark:text-amber-400 hover:text-red-500 font-medium disabled:opacity-40 shrink-0"
                              title="Remove override and restore role default"
                            >
                              reset
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </main>
      </div>
    </div>
  );
}