import { useState, useEffect } from "react";
import api from "../../api/axios";
import { AlertTriangle, Loader2 } from "lucide-react";

export default function ManageSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    store_name: "",
    support_email: "",
    currency: "ETB",
    low_stock_threshold: 5,
    allow_customer_signup: true,
    allow_google_login: true,
    system_login_enabled: true,
    system_signup_enabled: true,
    block_reason: "",
    maintenance_scheduled_at: "",
  });

  // Load settings from backend
  useEffect(() => {
    api.get("/auth/system-settings/")
      .then(({ data }) => {
        setForm({
          ...data,
          maintenance_scheduled_at: data.maintenance_scheduled_at 
            ? new Date(data.maintenance_scheduled_at).toISOString().slice(0, 16) 
            : "",
        });
      })
      .catch(() => setError("Could not load system settings."))
      .finally(() => setLoading(false));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError("");

    try {
      const payload = {
        ...form,
        maintenance_scheduled_at: form.maintenance_scheduled_at || null,
      };
      await api.patch("/auth/system-settings/", payload);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setError(err?.response?.data?.error || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  // Are we in Maintenance Mode? (If either login or signup is disabled)
  const isMaintenance = !form.system_login_enabled || !form.system_signup_enabled;

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <h5 className="text-2xl font-bold mb-6">System Settings</h5>

      {error && (
        <div className="mb-4 p-3 bg-red-50 text-red-700 text-sm rounded-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      <form onSubmit={save} className="space-y-8">
        
        {/* ================= STORE DETAILS ================= */}
        <section className="space-y-4">
          <h6 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Store Details</h6>
          <Field label="Store name" value={form.store_name} onChange={(v) => setForm({ ...form, store_name: v })} />
          <Field label="Support email" value={form.support_email} onChange={(v) => setForm({ ...form, support_email: v })} />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Currency" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} />
            <Field label="Low stock threshold" type="number" value={String(form.low_stock_threshold)} onChange={(v) => setForm({ ...form, low_stock_threshold: Number(v) || 0 })} />
          </div>
        </section>

        {/* ================= ACCESS CONTROL ================= */}
        <section className="space-y-4 border-t border-gray-200 dark:border-gray-800 pt-6">
          <h6 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Access Control</h6>
          
          <div className="space-y-4">
            {/* LOGIN TOGGLE */}
            <Toggle 
              label="System Login Enabled" 
              description="Master switch for logging in. Turn off to block ALL users (including admins)."
              checked={form.system_login_enabled} 
              onChange={(v) => setForm({ ...form, system_login_enabled: v })} 
            />

            {/* SIGNUP TOGGLES - Grouped cleanly */}
            <div className="p-4 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-gray-100 dark:border-gray-800">
              <Toggle 
                label="System Signup Enabled" 
                description="Master switch for new registrations. Turn off to block ALL new accounts."
                checked={form.system_signup_enabled} 
                onChange={(v) => {
                  // If they disable system signup, force customer signup to false as well
                  setForm({ 
                    ...form, 
                    system_signup_enabled: v,
                    allow_customer_signup: v ? form.allow_customer_signup : false 
                  });
                }} 
              />
              
              <div className={`mt-3 pl-7 transition-opacity ${form.system_signup_enabled ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
                <Toggle 
                  label="Allow Customer Registration" 
                  description="Allow new customers to create an account."
                  checked={form.allow_customer_signup} 
                  onChange={(v) => setForm({ ...form, allow_customer_signup: v })} 
                />
              </div>
            </div>

            {/* OAUTH TOGGLE */}
            <Toggle 
              label="Allow Google login" 
              description="Allow users to sign in using their Google accounts."
              checked={form.allow_google_login} 
              onChange={(v) => setForm({ ...form, allow_google_login: v })} 
            />
          </div>
        </section>

        {/* ================= MAINTENANCE WINDOW ================= */}
        {isMaintenance && (
          <section className="space-y-4 border-t border-gray-200 dark:border-gray-800 pt-6 bg-orange-50/50 dark:bg-orange-950/20 p-4 rounded-xl border border-orange-200 dark:border-orange-900">
            <div className="flex items-center gap-2 text-orange-700 dark:text-orange-400 mb-2">
              <AlertTriangle className="w-5 h-5" />
              <h6 className="text-sm font-semibold">System Blocked / Maintenance Mode</h6>
            </div>
            <p className="text-xs text-orange-600 dark:text-orange-300 mb-4">
              Because you disabled login or signup, users will see this message on the frontend.
            </p>
            
            <label className="block">
              <span className="text-sm font-medium">Reason for block</span>
              <textarea
                rows={3}
                value={form.block_reason}
                onChange={(e) => setForm({ ...form, block_reason: e.target.value })}
                placeholder="e.g., We are upgrading our servers. We'll be back soon!"
                className="mt-1 w-full border border-orange-300 dark:border-orange-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Scheduled completion time (optional)</span>
              <input
                type="datetime-local"
                value={form.maintenance_scheduled_at}
                onChange={(e) => setForm({ ...form, maintenance_scheduled_at: e.target.value })}
                className="mt-1 w-full border border-orange-300 dark:border-orange-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 text-sm"
              />
            </label>
          </section>
        )}

        {/* ================= SAVE BUTTON ================= */}
        <div className="flex items-center gap-4 pt-4 border-t border-gray-200 dark:border-gray-800">
          <button 
            disabled={saving}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2 font-medium"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? "Saving..." : "Save settings"}
          </button>
          {saved && <span className="text-green-600 text-sm font-medium flex items-center gap-1">✓ Saved to database</span>}
        </div>
      </form>
    </div>
  );
}

// ==========================================
// HELPER COMPONENTS
// ==========================================
function Field({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 text-sm"
      />
    </label>
  );
}

function Toggle({ label, description, checked, onChange }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer p-2 hover:bg-gray-50 dark:hover:bg-gray-800/50 rounded-lg transition-colors">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
      />
      <div>
        <span className="text-sm font-medium block">{label}</span>
        {description && <span className="text-xs text-gray-500 dark:text-gray-400">{description}</span>}
      </div>
    </label>
  );
}