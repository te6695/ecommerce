import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { useCart } from "../../hooks/useCart"; // Import guest cart

export default function CheckoutPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const guestCart = useCart(); // Guest cart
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
    if (user) {
      // Logged in: fetch DB cart
      api.get("/store/cart/")
        .then(({ data }) => setCart(data))
        .catch(() => setErr("Could not load cart"))
        .finally(() => setLoading(false));
    } else {
      // Guest: map local cart to the same structure
      const gItems = guestCart.items.map((i) => ({
        id: `${i.productId}-${i.imageId}`,
        product_name: i.name,
        quantity: i.quantity,
        subtotal: (i.price * i.quantity) / 100, // cents to ETB
      }));
      setCart({
        items: gItems,
        total: guestCart.total / 100,
      });
      setLoading(false);
    }
  }, [user, guestCart.items]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      // If guest clicks Pay, send them to login, and keep the redirect intent
      sessionStorage.setItem("checkout_guest_redirect", "true");
      navigate("/?auth=login");
      return;
    }

    setErr("");
    setSubmitting(true);
    try {
      const { data } = await api.post("/store/orders/create/", form);
      window.location.href = data.checkout_url;
    } catch (e: any) {
      const backendError = e.response?.data?.error || e.response?.data?.message || e.response?.data;
      setErr(typeof backendError === "object" ? backendError.message || JSON.stringify(backendError) : backendError || t("checkout.error"));
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-6 text-sm text-gray-500">{t("checkout.loading")}</div>;
  
  if (!cart.items?.length) {
    return (
      <div className="p-6 text-center">
        <p className="text-gray-500 text-sm mb-3">{t("checkout.empty")}</p>
        <button onClick={() => navigate("/")} className="text-blue-600 hover:underline text-sm">{t("checkout.browse_products")}</button>
      </div>
    );
  }

  return (
    <div className="p-4 max-w-4xl mx-auto">
      <h4 className="text-xl font-bold mb-4">{t("checkout.title")}</h4>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_300px] gap-5">
        <form onSubmit={submit} className="space-y-3">
          {err && <p className="text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2">{err}</p>}
          
          {!user && (
             <div className="bg-blue-50 text-blue-700 text-sm p-3 rounded border border-blue-200 mb-4">
               Please sign in to complete your order. Your cart is saved.
             </div>
          )}

          <Field label={t("checkout.full_name")} value={form.full_name} onChange={(v) => setForm({ ...form, full_name: v })} required />
          <Field label={t("checkout.phone")} value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} required />

          <label className="block">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t("checkout.shipping_address")}</span>
            <textarea required rows={2} value={form.shipping_address} onChange={(e) => setForm({ ...form, shipping_address: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500" />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{t("checkout.note")}</span>
            <textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500" />
          </label>

          <button disabled={submitting} className="w-full h-11 bg-green-600 text-white rounded-lg font-semibold text-sm hover:bg-green-700 disabled:opacity-50 mt-2 transition">
            {submitting ? t("checkout.redirecting") : (!user ? "Sign In to Pay" : t("checkout.pay_with_chapa"))}
          </button>
        </form>

        <aside className="border border-gray-200 dark:border-gray-800 rounded-xl p-4 bg-white dark:bg-gray-900 h-fit">
          <h2 className="font-semibold text-sm mb-3">{t("checkout.order_summary")}</h2>
          <div className="space-y-2 mb-3">
            {cart.items.map((it: any) => (
              <div key={it.id} className="flex justify-between text-xs">
                <span className="truncate pr-2 text-gray-600 dark:text-gray-400">{it.product_name} × {it.quantity}</span>
                <span className="font-medium shrink-0">{Number(it.subtotal).toFixed(2)} {t("common.etb")}</span>
              </div>
            ))}
          </div>
          <div className="border-t pt-3 flex justify-between font-bold text-sm">
            <span>{t("checkout.total")}</span>
            <span>{Number(cart.total).toFixed(2)} {t("common.etb")}</span>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, required = false }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{label}</span>
      <input required={required} value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 w-full h-10 border rounded-lg px-3 text-sm dark:bg-gray-800 dark:border-gray-700 outline-none focus:ring-1 focus:ring-blue-500" />
    </label>
  );
}