import { useEffect, useState } from "react";
import api from "../../api/axios";

type Staff = { id: string; email: string; full_name: string; role: string };
type Catalog = { code: string; label: string; category: string };
type Override = { id: number; permission_code: string; granted: boolean };

export default function ManagePermissions() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [selected, setSelected] = useState<Staff | null>(null);
  const [catalog, setCatalog] = useState<Catalog[]>([]);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [rolePerms, setRolePerms] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  // Load staff list
  useEffect(() => {
    api
      .get("/auth/users/", { params: { only: "staff" } })
      .then(({ data }) => setStaff(data))
      .catch(() => setErr("Could not load staff."));
  }, []);

  // Load catalog once
  useEffect(() => {
    api
      .get("/auth/permissions/catalog/")
      .then(({ data }) => setCatalog(data))
      .catch(() => {});
  }, []);

  // Load overrides + role defaults when a staff is selected
  useEffect(() => {
    if (!selected) return;
    api
      .get(`/auth/permissions/override/user/${selected.id}/`)
      .then(({ data }) => setOverrides(data))
      .catch(() => {});

    api
      .get(`/auth/users/`, { params: { only: "staff" } })
      .then(({ data }) => {
        const found = data.find((u: any) => u.id === selected.id);
        setRolePerms(found?.effective_permissions || []);
      })
      .catch(() => {});
  }, [selected]);

  const overrideFor = (code: string) =>
    overrides.find((o) => o.permission_code === code);

  const isChecked = (code: string) => {
    const ov = overrideFor(code);
    if (ov) return ov.granted;
    return rolePerms.includes("*") || rolePerms.includes(code);
  };

  const toggle = async (code: string) => {
    if (!selected) return;
    setBusy(code);
    try {
      await api.post("/auth/permissions/override/", {
        user: selected.id,
        permission_code: code,
        granted: !isChecked(code),
      });
      const { data } = await api.get(
        `/auth/permissions/override/user/${selected.id}/`
      );
      setOverrides(data);
    } catch (e: any) {
      setErr(e.response?.data?.permission_code?.[0] || "Failed to save.");
    } finally {
      setBusy(null);
    }
  };

  const clearOverride = async (code: string) => {
    const ov = overrideFor(code);
    if (!ov) return;
    await api.delete(`/auth/permissions/override/${ov.id}/`);
    const { data } = await api.get(
      `/auth/permissions/override/user/${selected?.id}/`
    );
    setOverrides(data);
  };

  // Group catalog
  const grouped: Record<string, Catalog[]> = {};
  catalog.forEach((p) => {
    (grouped[p.category] ||= []).push(p);
  });

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Permissions & Roles</h1>

      {err && (
        <p className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 mb-4">
          {err}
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
                  onClick={() => setSelected(u)}
                  className={
                    "w-full text-left px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800 " +
                    (selected?.id === u.id ? "bg-blue-50 dark:bg-blue-950/40" : "")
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
                <p className="text-sm text-gray-500">
                  Role: {selected.role}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  Checked = granted. Unchecked = denied. <b>reset</b> removes
                  the override and restores role default.
                </p>
              </div>

              {Object.entries(grouped).map(([cat, items]) => (
                <div key={cat} className="mb-6">
                  <h3 className="text-xs uppercase text-gray-500 font-semibold mb-2">
                    {cat}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {items.map((p) => {
                      const ov = overrideFor(p.code);
                      const busyRow = busy === p.code;
                      return (
                        <div
                          key={p.code}
                          className="flex items-center justify-between border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg px-3 py-2"
                        >
                          <label className="flex items-center gap-2 cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={isChecked(p.code)}
                              disabled={busyRow}
                              onChange={() => toggle(p.code)}
                            />
                            <span className="text-sm">{p.label}</span>
                          </label>
                          {ov && (
                            <button
                              onClick={() => clearOverride(p.code)}
                              className="text-xs text-gray-400 hover:text-red-500"
                              title="Remove override"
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