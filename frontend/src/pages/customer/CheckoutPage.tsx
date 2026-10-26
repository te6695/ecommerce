import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function CheckoutPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [cart, setCart] = useState<any>({ items: [], total: 0 });
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    shipping_address: user?.location || "",
    note: "",
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api
      .get("/store/cart/")
      .then(({ data }) => setCart(data))
      .finally(() => setLoading(false));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSubmitting(true);
    try {
      const { data } = await api.post("/store/orders/create/", form);
      window.location.href = data.checkout_url;
    } catch (e: any) {
      const backendError =
        e.response?.data?.error || e.response?.data?.message || e.response?.data;
      if (backendError && typeof backendError === "object") {
        setErr(backendError.message || JSON.stringify(backendError));
      } else {
        setErr(backendError || t("checkout.error"));
      }
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-8">{t("checkout.loading")}</div>;
  if (!cart.items?.length) {
    return (
      <div className="p-8 text-center">
        <p className="text-gray-500 mb-4">{t("checkout.empty")}</p>
        <button
          onClick={() => navigate("/")}
          className="text-blue-600 hover:underline"
        >
          {t("checkout.browse_products")}
        </button>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">{t("checkout.title")}</h1>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_360px] gap-8">
        <form onSubmit={submit} className="space-y-4">
          {err && (
            <p className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2">
              {err}
            </p>
          )}

          <Field
            label={t("checkout.full_name")}
            value={form.full_name}
            onChange={(v) => setForm({ ...form, full_name: v })}
            required
          />
          <Field
            label={t("checkout.phone")}
            value={form.phone}
            onChange={(v) => setForm({ ...form, phone: v })}
            required
          />
          <label className="block">
            <span className="text-sm">{t("checkout.shipping_address")}</span>
            <textarea
              required
              rows={3}
              value={form.shipping_address}
              onChange={(e) =>
                setForm({ ...form, shipping_address: e.target.value })
              }
              className="mt-1 w-full border rounded px-3 py-2 dark:bg-gray-800 dark:border-gray-700"
            />
          </label>
          <label className="block">
            <span className="text-sm">{t("checkout.note")}</span>
            <textarea
              rows={2}
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className="mt-1 w-full border rounded px-3 py-2 dark:bg-gray-800 dark:border-gray-700"
            />
          </label>

          <button
            disabled={submitting}
            className="w-full bg-green-600 text-white py-3 rounded-lg font-medium hover:bg-green-700 disabled:opacity-50"
          >
            {submitting ? t("checkout.redirecting") : t("checkout.pay_with_chapa")}
          </button>
        </form>

        <aside className="border border-gray-200 dark:border-gray-800 rounded-lg p-5 bg-white dark:bg-gray-900 h-fit">
          <h2 className="font-semibold mb-4">{t("checkout.order_summary")}</h2>
          {cart.items.map((it: any) => (
            <div key={it.id} className="flex justify-between text-sm mb-2">
              <span className="truncate">
                {it.product_name} × {it.quantity}
              </span>
              <span>{it.subtotal} ETB</span>
            </div>
          ))}
          <div className="border-t mt-4 pt-4 flex justify-between font-bold">
            <span>{t("checkout.total")}</span>
            <span>{cart.total} ETB</span>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-sm">{label}</span>
      <input
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full border rounded px-3 py-2 dark:bg-gray-800 dark:border-gray-700"
      />
    </label>
  );
}