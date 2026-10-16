import { useEffect, useState } from "react";
import { Truck, CheckCircle2 } from "lucide-react";
import api from "../../api/axios";

type Order = {
  id: string;
  status: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  total_amount: string;
  paid_at: string | null;
  items: any[];
};

export default function EnsureShipping() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/shipping/ensure/");
      setOrders(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const deliver = async (id: string) => {
    if (!confirm("Confirm this order has been delivered?")) return;
    try {
      await api.post(`/store/manage/shipping/ensure/${id}/deliver/`);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || "Could not mark delivered.");
    }
  };

  return (
    <div className="w-full">
      <h5 className="text-xl font-bold mb-1">Ensure Shipping</h5>
      <p className="text-xs text-gray-500 mb-4">
        Orders currently in transit. Confirm delivery once they arrive.
      </p>

      {err && <p className="text-red-600 text-xs mb-3">{err}</p>}

      {loading ? (
        <p className="text-gray-500 text-sm">Loading…</p>
      ) : orders.length === 0 ? (
        <p className="text-gray-500 text-sm">No orders in transit.</p>
      ) : (
        <div className="space-y-2">
          {orders.map((o) => (
            <div
              key={o.id}
              className="border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900"
            >
              <div className="flex items-center gap-2 mb-1.5">
                <Truck className="w-3.5 h-3.5 text-indigo-600" />
                <p className="font-medium text-sm">
                  #{o.id.slice(0, 8)} — {o.full_name}
                </p>
                <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded uppercase">
                  shipped
                </span>
              </div>
              <p className="text-xs">
                📞 {o.phone} · 📍 {o.shipping_address}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Paid:{" "}
                {o.paid_at ? new Date(o.paid_at).toLocaleString() : "—"} ·{" "}
                {o.total_amount} ETB
              </p>
              <button
                onClick={() => deliver(o.id)}
                className="mt-2 text-xs px-2.5 py-1 rounded bg-green-600 text-white hover:bg-green-700 flex items-center gap-1"
              >
                <CheckCircle2 className="w-3 h-3" />
                Mark as delivered
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}