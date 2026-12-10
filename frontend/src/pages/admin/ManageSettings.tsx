import { useState, useEffect } from "react";
import api from "../../api/axios";
import { AlertTriangle, Loader2, Send } from "lucide-react";

// ==========================================
// TYPES
// ==========================================
type SystemForm = {
  store_name: string;
  support_email: string;
  currency: string;
  low_stock_threshold: number;
  allow_customer_signup: boolean;
  allow_google_login: boolean;
  system_login_enabled: boolean;
  system_signup_enabled: boolean;
  block_reason: string;
  maintenance_scheduled_at: string;
};

type TelegramForm = {
  support_enabled: boolean;
  order_notifications_enabled: boolean;
  login_enabled: boolean;
  ai_assist_enabled: boolean;
  broadcast_enabled: boolean;
};

const EMPTY_TG: TelegramForm = {
  support_enabled: true,
  order_notifications_enabled: true,
  login_enabled: true,
  ai_assist_enabled: true,
  broadcast_enabled: true,
};

// ==========================================
// MAIN COMPONENT
// ==========================================
export default function ManageSettings() {
  const [loading, setLoading] = useState(true);

  // --- system settings state ---
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState<SystemForm>({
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

  // --- telegram bot state ---
  const [tg, setTg] = useState<TelegramForm>(EMPTY_TG);
  const [tgSaving, setTgSaving] = useState<string | null>(null); // which key is saving
  const [tgError, setTgError] = useState("");

  // ==========================================
  // LOAD — system settings + telegram flags in parallel
  // ==========================================
  useEffect(() => {
    Promise.allSettled([
      api.get("/auth/system-settings/"),
      api.get("/auth/telegram/feature-toggle/"),
    ])
      .then(([sysRes, tgRes]) => {
        if (sysRes.status === "fulfilled") {
          const data = sysRes.value.data;
          setForm({
            ...data,
            maintenance_scheduled_at: data.maintenance_scheduled_at
              ? new Date(data.maintenance_scheduled_at).toISOString().slice(0, 16)
              : "",
          });
        } else {
          setError("Could not load system settings.");
        }

        if (tgRes.status === "fulfilled") {
          setTg({ ...EMPTY_TG, ...tgRes.value.data });
        } else {
          setTgError("Could not load Telegram bot settings.");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  // ==========================================
  // SAVE — system settings
  // ==========================================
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

  // ==========================================
  // TOGGLE — Telegram feature (optimistic, per-key)
  // ==========================================
  const toggleTg = async (key: keyof TelegramForm) => {
    const previous = tg[key];
    const next = !previous;

    // Optimistic update
    setTg((prev) => ({ ...prev, [key]: next }));
    setTgSaving(key);
    setTgError("");

    try {
      const { data } = await api.patch("/auth/telegram/feature-toggle/", {
        [key]: next,
      });
      // Re-sync in case the server normalised something
      setTg({ ...EMPTY_TG, ...data });
    } catch (err: any) {
      // Roll back
      setTg((prev) => ({ ...prev, [key]: previous }));
      setTgError(
        err?.response?.data?.error || "Failed to update Telegram feature."
      );
    } finally {
      setTgSaving(null);
    }
  };

  // ==========================================
  // RENDER
  // ==========================================
  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  const isMaintenance =
    !form.system_login_enabled || !form.system_signup_enabled;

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
          <h6 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
            Store Details
          </h6>
          <Field
            label="Store name"
            value={form.store_name}
            onChange={(v) => setForm({ ...form, store_name: v })}
          />
          <Field
            label="Support email"
            value={form.support_email}
            onChange={(v) => setForm({ ...form, support_email: v })}
          />
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Currency"
              value={form.currency}
              onChange={(v) => setForm({ ...form, currency: v })}
            />
            <Field
              label="Low stock threshold"
              type="number"
              value={String(form.low_stock_threshold)}
              onChange={(v) =>
                setForm({ ...form, low_stock_threshold: Number(v) || 0 })
              }
            />
          </div>
        </section>

        {/* ================= ACCESS CONTROL ================= */}
        <section className="space-y-4 border-t border-gray-200 dark:border-gray-800 pt-6">
          <h6 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
            Access Control
          </h6>

          <div className="space-y-4">
            <Toggle
              label="System Login Enabled"
              description="Master switch for logging in. Turn off to block ALL users (including admins)."
              checked={form.system_login_enabled}
              onChange={(v) => setForm({ ...form, system_login_enabled: v })}
            />

            <div className="p-4 bg-gray-50 dark:bg-gray-800/40 rounded-xl border border-gray-100 dark:border-gray-800">
              <Toggle
                label="System Signup Enabled"
                description="Master switch for new registrations. Turn off to block ALL new accounts."
                checked={form.system_signup_enabled}
                onChange={(v) => {
                  setForm({
                    ...form,
                    system_signup_enabled: v,
                    allow_customer_signup: v
                      ? form.allow_customer_signup
                      : false,
                  });
                }}
              />

              <div
                className={`mt-3 pl-7 transition-opacity ${
                  form.system_signup_enabled
                    ? "opacity-100"
                    : "opacity-40 pointer-events-none"
                }`}
              >
                <Toggle
                  label="Allow Customer Registration"
                  description="Allow new customers to create an account."
                  checked={form.allow_customer_signup}
                  onChange={(v) =>
                    setForm({ ...form, allow_customer_signup: v })
                  }
                />
              </div>
            </div>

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
              <h6 className="text-sm font-semibold">
                System Blocked / Maintenance Mode
              </h6>
            </div>
            <p className="text-xs text-orange-600 dark:text-orange-300 mb-4">
              Because you disabled login or signup, users will see this message
              on the frontend.
            </p>

            <label className="block">
              <span className="text-sm font-medium">Reason for block</span>
              <textarea
                rows={3}
                value={form.block_reason}
                onChange={(e) =>
                  setForm({ ...form, block_reason: e.target.value })
                }
                placeholder="e.g., We are upgrading our servers. We'll be back soon!"
                className="mt-1 w-full border border-orange-300 dark:border-orange-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">
                Scheduled completion time (optional)
              </span>
              <input
                type="datetime-local"
                value={form.maintenance_scheduled_at}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maintenance_scheduled_at: e.target.value,
                  })
                }
                className="mt-1 w-full border border-orange-300 dark:border-orange-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2 text-sm"
              />
            </label>
          </section>
        )}

        {/* ================= SAVE BUTTON (system settings) ================= */}
        <div className="flex items-center gap-4 pt-4 border-t border-gray-200 dark:border-gray-800">
          <button
            disabled={saving}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2 font-medium"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? "Saving..." : "Save settings"}
          </button>
          {saved && (
            <span className="text-green-600 text-sm font-medium flex items-center gap-1">
              ✓ Saved to database
            </span>
          )}
        </div>

        {/* ================= TELEGRAM BOT FEATURES ================= */}
        <section className="space-y-4 border-t border-gray-200 dark:border-gray-800 pt-6">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-sky-500" />
            <h6 className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
              Telegram Bot Features
            </h6>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 -mt-2">
            Toggle individual bot activities. Changes take effect immediately —
            the same switches can also be flipped with{" "}
            <code className="px-1 bg-gray-100 dark:bg-gray-800 rounded">
              /toggle &lt;name&gt;
            </code>{" "}
            from the bot's admin chat.
          </p>

          {tgError && (
            <div className="p-3 bg-red-50 text-red-700 text-sm rounded-lg flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> {tgError}
            </div>
          )}

          <div className="divide-y divide-gray-100 dark:divide-gray-800 rounded-xl border border-gray-200 dark:border-gray-800">
            <TelegramToggleRow
              label="Customer Support"
              description="Allow customers to send /support and forward chats to the support group."
              checked={tg.support_enabled}
              saving={tgSaving === "support_enabled"}
              onChange={() => toggleTg("support_enabled")}
            />
            <TelegramToggleRow
              label="Order Notifications"
              description="Push order status changes to customers via Telegram."
              checked={tg.order_notifications_enabled}
              saving={tgSaving === "order_notifications_enabled"}
              onChange={() => toggleTg("order_notifications_enabled")}
            />
            <TelegramToggleRow
              label="Telegram Login"
              description="Allow customers to request a login code via the bot."
              checked={tg.login_enabled}
              saving={tgSaving === "login_enabled"}
              onChange={() => toggleTg("login_enabled")}
            />
            <TelegramToggleRow
              label="AI Assistant"
              description="Route free-text questions to the AI engine. When off, messages go straight to support."
              checked={tg.ai_assist_enabled}
              saving={tgSaving === "ai_assist_enabled"}
              onChange={() => toggleTg("ai_assist_enabled")}
            />
            <TelegramToggleRow
              label="Broadcasts"
              description="Allow admins to send broadcast messages to linked customers."
              checked={tg.broadcast_enabled}
              saving={tgSaving === "broadcast_enabled"}
              onChange={() => toggleTg("broadcast_enabled")}
            />
          </div>
        </section>
      </form>
    </div>
  );
}

// ==========================================
// HELPER COMPONENTS
// ==========================================
function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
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

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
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
        {description && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {description}
          </span>
        )}
      </div>
    </label>
  );
}

/**
 * A Toggle row inside the Telegram card that shows a per-key spinner
 * while its PATCH request is in-flight and disables itself to prevent
 * double-clicks.
 */
function TelegramToggleRow({
  label,
  description,
  checked,
  saving,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  saving: boolean;
  onChange: () => void;
}) {
  return (
    <div
      className={`flex items-start gap-3 p-4 transition-colors ${
        saving ? "bg-sky-50/50 dark:bg-sky-950/20" : ""
      }`}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={saving}
        onClick={onChange}
        className={`relative inline-flex h-5 w-9 flex-shrink-0 mt-0.5 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 disabled:opacity-50 ${
          checked ? "bg-sky-500" : "bg-gray-300 dark:bg-gray-600"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
            checked ? "translate-x-4.5" : "translate-x-0.5"
          }`}
          style={{ transform: checked ? "translateX(1.1rem)" : "translateX(0.125rem)" }}
        />
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{label}</span>
          {saving && <Loader2 className="w-3 h-3 animate-spin text-sky-500" />}
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          {description}
        </p>
      </div>
      <span
        className={`text-xs font-medium px-2 py-0.5 rounded-full ${
          checked
            ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
            : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
        }`}
      >
        {checked ? "On" : "Off"}
      </span>
    </div>
  );
}