import { useState } from "react";

export default function ManageSettings() {
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    store_name: "AI Store",
    support_email: "support@aistore.local",
    currency: "ETB",
    allow_customer_signup: true,
    allow_google_login: true,
    low_stock_threshold: 5,
  });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    // TODO: wire to backend /api/auth/settings/ once the model exists
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">System Settings</h1>

      <form onSubmit={save} className="space-y-5">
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
        <Field
          label="Currency"
          value={form.currency}
          onChange={(v) => setForm({ ...form, currency: v })}
        />
        <Field
          label="Low stock threshold"
          value={String(form.low_stock_threshold)}
          onChange={(v) =>
            setForm({ ...form, low_stock_threshold: Number(v) || 0 })
          }
        />

        <div className="space-y-2">
          <Toggle
            label="Allow customer signup"
            checked={form.allow_customer_signup}
            onChange={(v) => setForm({ ...form, allow_customer_signup: v })}
          />
          <Toggle
            label="Allow Google login"
            checked={form.allow_google_login}
            onChange={(v) => setForm({ ...form, allow_google_login: v })}
          />
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700">
            Save settings
          </button>
          {saved && (
            <span className="text-green-600 text-sm">✓ Saved (local only)</span>
          )}
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-2"
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-3 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-sm">{label}</span>
    </label>
  );
}