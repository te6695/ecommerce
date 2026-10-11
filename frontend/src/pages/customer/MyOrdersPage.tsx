import { useEffect, useState } from "react";
import {
  ReceiptText,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  X,
  ShieldCheck,
  ShieldAlert,
  History,
  List,
  Truck,
} from "lucide-react";
import api from "../../api/axios";

type OrderItem = {
  id: string;
  product_name: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
};

type Refund = {
  id: number;
  status: "requested" | "approved" | "rejected" | "paid";
  reason: string;
  amount: string;
  review_note: string;
  proof_image: string | null;
  created_at: string;
};

type Order = {
  id: string;
  status: string;
  status_display: string;
  full_name: string;
  phone: string;
  shipping_address: string;
  total_amount: string;
  created_at: string;
  paid_at: string | null;
  delivered_at: string | null;
  confirmed_by_customer: boolean;
  warranty_expires_at: string | null;
  warranty_active: boolean;
  items: OrderItem[];
  refund: Refund | null;
};

const HISTORY_STATUSES = ["delivered", "refunded", "canceled"];

export default function MyOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  // Refund modal
  const [refundOrder, setRefundOrder] = useState<Order | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundFile, setRefundFile] = useState<File | null>(null);
  const [refundErr, setRefundErr] = useState("");
  const [refundLoading, setRefundLoading] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .get("/store/orders/my/")
      .then(({ data }) => setOrders(data))
      .catch((e: any) =>
        setErr(e.response?.data?.error || "Could not load orders.")
      )
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const confirmDelivery = async (order: Order, when: string) => {
    if (!confirm("Confirm you received this product?")) return;
    try {
      await api.post(`/store/orders/${order.id}/confirm-delivery/`, {
        when,
      });
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || "Could not confirm delivery.");
    }
  };

  const cancel = async (id: string) => {
    if (!confirm("Cancel this order?")) return;
    try {
      await api.post(`/store/orders/${id}/cancel/`);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || "Could not cancel.");
    }
  };

  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundOrder) return;
    setRefundErr("");
    setRefundLoading(true);
    try {
      const fd = new FormData();
      fd.append("reason", refundReason);
      if (refundFile) fd.append("proof_image", refundFile);

      await api.post(`/store/orders/${refundOrder.id}/refund/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setRefundOrder(null);
      setRefundReason("");
      setRefundFile(null);
      load();
    } catch (e: any) {
      const d = e.response?.data;
      setRefundErr(
        (typeof d === "object" && d?.error) ||
          (typeof d === "string" && d) ||
          "Could not submit refund request."
      );
    } finally {
      setRefundLoading(false);
    }
  };

  const openRefund = (o: Order) => {
    setRefundOrder(o);
    setRefundReason("");
    setRefundFile(null);
    setRefundErr("");
  };

  const closeRefund = () => {
    if (refundLoading) return;
    setRefundOrder(null);
  };

  const activeOrders = orders.filter(
    (o) => !HISTORY_STATUSES.includes(o.status)
  );
  const historyOrders = orders.filter((o) =>
    HISTORY_STATUSES.includes(o.status)
  );
  const visibleOrders = showHistory ? historyOrders : activeOrders;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-2xl font-bold">My orders</h1>
        <button
          onClick={() => setShowHistory((v) => !v)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
            showHistory
              ? "bg-blue-600 text-white border-blue-600 hover:bg-blue-700"
              : "bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          }`}
        >
          {showHistory ? (
            <>
              <List className="w-4 h-4" /> Active orders
            </>
          ) : (
            <>
              <History className="w-4 h-4" /> Order history
            </>
          )}
        </button>
      </div>

      {err && (
        <p className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 mb-4">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500">Loading…</p>
      ) : visibleOrders.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
          <p className="text-gray-500 mb-2">
            {showHistory
              ? "No order history yet."
              : "You have no active orders."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((o) => (
            <div
              key={o.id}
              className="border border-gray-200 dark:border-gray-800 rounded-lg p-5 bg-white dark:bg-gray-900"
            >
              <div className="flex justify-between items-start mb-3">
                <div>
                  <p className="font-semibold flex items-center gap-2">
                    <ReceiptText className="w-4 h-4 text-gray-400" />
                    Order #{o.id.slice(0, 8)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {new Date(o.created_at).toLocaleString()}
                  </p>
                </div>
                <StatusPill status={o.status} label={o.status_display} />
              </div>

              <div className="space-y-1 mb-3">
                {o.items.map((it) => (
                  <div key={it.id} className="flex justify-between text-sm">
                    <span>
                      {it.product_name} × {it.quantity}
                    </span>
                    <span>{it.subtotal} ETB</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-gray-200 dark:border-gray-800 space-y-3">
                <div className="text-lg font-bold">
                  Total: {o.total_amount} ETB
                </div>

                {/* PAID NOTICE */}
                {o.status === "paid" && (
                  <div className="p-3 rounded bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-sm text-blue-800 dark:text-blue-300">
                    ✅ Payment received. You will receive your order within{" "}
                    <b>24 hours</b>. Once it arrives, confirm delivery below.
                  </div>
                )}

                {/* CONFIRM DELIVERY */}
                {["paid", "processing", "shipped"].includes(o.status) &&
                  !o.confirmed_by_customer && (
                    <div className="p-3 rounded bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800">
                      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                        Received the product? Select when it was delivered:
                      </label>
                      <select
                        onChange={(e) => {
                          if (e.target.value)
                            confirmDelivery(o, e.target.value);
                        }}
                        className="border rounded px-2 py-1.5 text-sm bg-white dark:bg-gray-800 dark:border-gray-700"
                        defaultValue=""
                      >
                        <option value="">— Select delivery time —</option>
                        <option value={new Date().toISOString()}>
                          Now ({new Date().toLocaleString()})
                        </option>
                        <option
                          value={
                            new Date(Date.now() - 3600_000).toISOString()
                          }
                        >
                          1 hour ago
                        </option>
                        <option
                          value={
                            new Date(Date.now() - 86400_000).toISOString()
                          }
                        >
                          Earlier today (24h ago)
                        </option>
                      </select>
                    </div>
                  )}

                {/* WARRANTY BANNER */}
                {o.confirmed_by_customer && o.warranty_expires_at && (
                  <div
                    className={`p-3 rounded border text-sm flex items-start gap-2 ${
                      o.warranty_active
                        ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300"
                        : "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400"
                    }`}
                  >
                    {o.warranty_active ? (
                      <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
                    )}
                    <div>
                      {o.warranty_active ? (
                        <>
                          <p className="font-medium">Warranty active</p>
                          <p className="text-xs opacity-90 mt-0.5">
                            You can request a refund until{" "}
                            <b>
                              {new Date(
                                o.warranty_expires_at
                              ).toLocaleString()}
                            </b>
                            .
                          </p>
                        </>
                      ) : (
                        <p>
                          Warranty expired on{" "}
                          {new Date(o.warranty_expires_at).toLocaleString()}.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* ACTIONS */}
                <div className="flex justify-end gap-3 flex-wrap">
                  {(o.status === "pending" ||
                    o.status === "paid" ||
                    o.status === "processing") && (
                    <button
                      onClick={() => cancel(o.id)}
                      className="text-red-600 hover:underline text-sm"
                    >
                      Cancel order
                    </button>
                  )}

                  {o.status === "delivered" &&
                    !o.refund &&
                    o.warranty_active && (
                      <button
                        onClick={() => openRefund(o)}
                        className="text-blue-600 hover:underline text-sm font-medium flex items-center gap-1"
                      >
                        <Truck className="w-3 h-3" /> Request refund
                      </button>
                    )}
                </div>
              </div>

              {o.refund && <RefundStatus refund={o.refund} />}
            </div>
          ))}
        </div>
      )}

      {/* ---------- Refund modal ---------- */}
      {refundOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-5 h-5 text-blue-600" />
                <h2 className="text-lg font-bold">Request a refund</h2>
              </div>
              <button
                onClick={closeRefund}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-gray-500 mb-4">
              Order #{refundOrder.id.slice(0, 8)} — Amount:{" "}
              <span className="font-semibold text-gray-800 dark:text-gray-100">
                {refundOrder.total_amount} ETB
              </span>
            </p>

            {refundErr && (
              <p className="text-red-600 dark:text-red-400 text-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 mb-3">
                {refundErr}
              </p>
            )}

            <form onSubmit={submitRefund} className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Why are you requesting a refund?
                </span>
                <textarea
                  required
                  rows={4}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Describe the issue…"
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Proof (photo / file)
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) =>
                    setRefundFile(e.target.files?.[0] || null)
                  }
                  className="mt-1 w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Attach a photo of the damaged/wrong item if applicable.
                </p>
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closeRefund}
                  disabled={refundLoading}
                  className="flex-1 border border-gray-300 dark:border-gray-700 py-2 rounded hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundLoading}
                  className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50"
                >
                  {refundLoading ? "Submitting…" : "Submit request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status, label }: { status: string; label: string }) {
  const colors: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-800",
    paid: "bg-blue-100 text-blue-800",
    processing: "bg-purple-100 text-purple-800",
    shipped: "bg-indigo-100 text-indigo-800",
    delivered: "bg-green-100 text-green-800",
    canceled: "bg-red-100 text-red-800",
    refund_requested: "bg-orange-100 text-orange-800",
    refunded: "bg-gray-200 text-gray-800",
  };
  return (
    <span
      className={
        "text-xs px-2 py-1 rounded font-medium " +
        (colors[status] || "bg-gray-100 text-gray-800")
      }
    >
      {label}
    </span>
  );
}

function RefundStatus({ refund }: { refund: Refund }) {
  const map = {
    requested: {
      icon: Clock,
      label: "Refund requested — awaiting review",
      color:
        "bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-900 text-orange-800 dark:text-orange-300",
    },
    approved: {
      icon: AlertCircle,
      label: "Refund approved — payment pending",
      color:
        "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-300",
    },
    rejected: {
      icon: XCircle,
      label: "Refund rejected",
      color:
        "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300",
    },
    paid: {
      icon: CheckCircle2,
      label: "Refund paid — the amount has been returned",
      color:
        "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-900 text-green-800 dark:text-green-300",
    },
  } as const;

  const cfg = map[refund.status];
  const Icon = cfg.icon;

  return (
    <div
      className={
        "mt-4 border rounded-lg p-3 text-sm flex items-start gap-2 " +
        cfg.color
      }
    >
      <Icon className="w-4 h-4 mt-0.5 shrink-0" />
      <div>
        <p className="font-medium">{cfg.label}</p>
        <p className="text-xs opacity-80 mt-1">
          <b>Your reason:</b> {refund.reason}
        </p>
        {refund.review_note && (
          <p className="text-xs opacity-80 mt-1">
            <b>Admin note:</b> {refund.review_note}
          </p>
        )}
      </div>
    </div>
  );
}