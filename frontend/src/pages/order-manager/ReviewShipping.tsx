import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import api from "../../api/axios";

type Order = {
  id: string;
  status: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  total_amount: string;
  created_at: string;
  items: any[];
};

export default function ReviewShipping() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [hours, setHours] = useState(48);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/shipping/review/", {
        params: { hours },
      });
      setOrders(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [hours]);

  const ship = async (id: string) => {
    await api.post(`/store/manage/orders/${id}/status/`, {
      status: "shipped",
    });
    load();
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-4">
        <h5 className="text-xl font-bold">Review Shipping</h5>
        <label className="flex items-center gap-2 text-xs">
          Older than
          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="border rounded px-2 py-1 text-xs bg-white dark:bg-gray-800 dark:border-gray-700"
          >
            <option value={12}>12h</option>
            <option value={24}>24h</option>
            <option value={48}>48h</option>
            <option value={72}>72h</option>
          </select>
        </label>
      </div>

      {err && <p className="text-red-600 text-xs mb-3">{err}</p>}

      <p className="text-xs text-gray-500 mb-4">
        Orders paid/processing but not shipped within {hours} hours.
      </p>

      {loading ? (
        <p className="text-gray-500 text-sm">Loading…</p>
      ) : orders.length === 0 ? (
        <p className="text-gray-500 text-sm">No delayed orders. 🎉</p>
      ) : (
        <div className="space-y-2">
          {orders.map((o) => (
            <div
              key={o.id}
              className="border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/30 rounded-lg p-3"
            >
              <div className="flex items-center gap-2 mb-1.5">
                <Clock className="w-3.5 h-3.5 text-orange-600" />
                <p className="font-medium text-sm">
                  #{o.id.slice(0, 8)} — {o.full_name}
                </p>
                <span className="text-[10px] bg-orange-200 text-orange-900 px-1.5 py-0.5 rounded uppercase">
                  {o.status}
                </span>
              </div>
              <p className="text-xs">
                📞 {o.phone} · 📍 {o.shipping_address}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Placed: {new Date(o.created_at).toLocaleString()} ·{" "}
                {o.total_amount} ETB
              </p>
              <button
                onClick={() => ship(o.id)}
                className="mt-2 text-xs px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700"
              >
                Mark as shipped
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}