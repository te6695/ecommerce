import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
  Trash2,
  MessageSquare,
  FileText,
} from "lucide-react";
import api from "../../api/axios";
import RefundChat from "./RefundChat";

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
  reason_type: "unfunctional" | "wrong_item";
  reason_type_display: string;
  amount: string;
  review_note: string;
  proof_image: string | null;
  created_at: string;
  has_chat: boolean;
  chat_status: "queued" | "active" | "closed" | null;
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
  delivery_condition: "ok" | "damaged";
  delivery_condition_display: string;
  delivery_condition_note: string;
  warranty_expires_at: string | null;
  warranty_active: boolean;
  items: OrderItem[];
  refund: Refund | null;
};

const HISTORY_STATUSES = ["delivered", "refunded", "canceled"];

export default function MyOrdersPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  const [refundOrder, setRefundOrder] = useState<Order | null>(null);
  const [refundReasonType, setRefundReasonType] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundFile, setRefundFile] = useState<File | null>(null);
  const [refundErr, setRefundErr] = useState("");
  const [refundLoading, setRefundLoading] = useState(false);

  const [chatRefundId, setChatRefundId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  const confirmDelivery = async (
    order: Order,
    when: string,
    condition: string
  ) => {
    if (!confirm("Confirm you received this product?")) return;
    try {
      await api.post(`/store/orders/${order.id}/confirm-delivery/`, {
        when,
        delivery_condition: condition,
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

  const deleteOrder = async (order: Order) => {
    if (
      !confirm(`Delete order #${order.id.slice(0, 8)}? This cannot be undone.`)
    )
      return;
    setDeletingId(order.id);
    try {
      await api.delete(`/store/orders/${order.id}/`);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
    } catch (e: any) {
      alert(e.response?.data?.error || "Could not delete order.");
    } finally {
      setDeletingId(null);
    }
  };

  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundOrder) return;
    if (!refundReasonType) {
      setRefundErr("Please select a reason for the refund.");
      return;
    }
    setRefundErr("");
    setRefundLoading(true);
    try {
      const fd = new FormData();
      fd.append("reason_type", refundReasonType);
      fd.append("reason", refundReason);
      if (refundFile) fd.append("proof_image", refundFile);

      await api.post(`/store/orders/${refundOrder.id}/refund/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const orderId = refundOrder.id;
      setRefundOrder(null);
      setRefundReasonType("");
      setRefundReason("");
      setRefundFile(null);
      await load();

      const refreshed = await api.get("/store/orders/my/");
      const updated = refreshed.data.find((o: Order) => o.id === orderId);
      if (updated?.refund?.has_chat) setChatRefundId(updated.refund.id);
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
    setRefundReasonType("");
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
      {/* Header */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h1 className="text-lg font-bold">My orders</h1>
        <button
          onClick={() => setShowHistory((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
            showHistory
              ? "bg-blue-600 text-white border-blue-600 hover:bg-blue-700"
              : "bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
          }`}
        >
          {showHistory ? (
            <>
              <List className="w-3.5 h-3.5" /> Active
            </>
          ) : (
            <>
              <History className="w-3.5 h-3.5" /> History
            </>
          )}
        </button>
      </div>

      {err && (
        <p className="text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1 mb-2">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 text-sm">Loading…</p>
      ) : visibleOrders.length === 0 ? (
        <div className="text-center py-10 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
          <p className="text-gray-500 text-sm">
            {showHistory
              ? "No order history yet."
              : "You have no active orders."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleOrders.map((o) => (
            <div
              key={o.id}
              className={`border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900 transition-opacity ${
                deletingId === o.id ? "opacity-40 pointer-events-none" : ""
              }`}
            >
              {/* Row 1: ID + date + status */}
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm flex items-center gap-1.5">
                    <ReceiptText className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    Order #{o.id.slice(0, 8)}
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    {new Date(o.created_at).toLocaleString()}
                  </p>
                </div>
                <StatusPill status={o.status} label={o.status_display} />
              </div>

              {/* Row 2: Items */}
              <div className="space-y-0.5 mb-2 text-xs">
                {o.items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-2">
                    <span className="truncate">
                      {it.product_name} × {it.quantity}
                    </span>
                    <span className="text-gray-500 shrink-0">
                      {it.subtotal} ETB
                    </span>
                  </div>
                ))}
              </div>

              {/* Row 3: Total + Receipt Button */}
              <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-gray-800 text-sm">
                <span className="text-gray-500 text-xs">Total</span>
                <div className="flex items-center gap-3">
                  <span className="font-bold">{o.total_amount} ETB</span>
                  <button
                    onClick={() => navigate(`/orders/${o.id}/receipt`)}
                    className="text-xs text-blue-600 hover:underline flex items-center gap-1 font-medium"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Receipt
                  </button>
                </div>
              </div>

              {/* Inline notices */}
              <div className="mt-2 space-y-1.5">
                {o.status === "paid" && (
                  <Notice color="blue">
                    Payment received. Delivery within <b>24 hours</b>.
                  </Notice>
                )}

                {["paid", "processing", "shipped"].includes(o.status) &&
                  !o.confirmed_by_customer && (
                    <DeliveryConfirmForm
                      order={o}
                      onConfirm={confirmDelivery}
                    />
                  )}

                {o.confirmed_by_customer &&
                  o.delivery_condition === "damaged" && (
                    <Notice color="amber">
                      ⚠️ Reported physical damage. Not eligible for refund —
                      contact support via chat.
                    </Notice>
                  )}

                {o.confirmed_by_customer && o.warranty_expires_at && (
                  <Notice
                    color={o.warranty_active ? "emerald" : "gray"}
                    icon={
                      o.warranty_active ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : (
                        <ShieldAlert className="w-3 h-3" />
                      )
                    }
                  >
                    {o.warranty_active ? (
                      <>
                        Warranty active until{" "}
                        <b>
                          {new Date(o.warranty_expires_at).toLocaleString()}
                        </b>
                      </>
                    ) : (
                      <>
                        Warranty expired{" "}
                        {new Date(o.warranty_expires_at).toLocaleDateString()}
                      </>
                    )}
                  </Notice>
                )}
              </div>

              {/* Actions row */}
              <div className="flex justify-end items-center gap-3 flex-wrap mt-2 text-xs">
                {(o.status === "pending" ||
                  o.status === "paid" ||
                  o.status === "processing") && (
                  <button
                    onClick={() => cancel(o.id)}
                    className="text-red-600 hover:underline"
                  >
                    Cancel order
                  </button>
                )}

                {o.status === "delivered" &&
                  !o.refund &&
                  o.warranty_active && (
                    <button
                      onClick={() => openRefund(o)}
                      className="text-blue-600 hover:underline font-medium flex items-center gap-1"
                    >
                      <Truck className="w-3 h-3" /> Request refund
                    </button>
                  )}

                {o.refund && o.refund.has_chat && (
                  <button
                    onClick={() => setChatRefundId(o.refund!.id)}
                    className={`font-medium flex items-center gap-1 hover:underline ${
                      o.refund.chat_status === "queued"
                        ? "text-amber-600"
                        : "text-blue-600"
                    }`}
                  >
                    <MessageSquare className="w-3 h-3" />
                    {o.refund.chat_status === "queued"
                      ? "Waiting for manager…"
                      : "Open chat"}
                  </button>
                )}

                {o.status === "canceled" && (
                  <button
                    onClick={() => deleteOrder(o)}
                    disabled={deletingId === o.id}
                    className="text-red-600 hover:underline font-medium flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    {deletingId === o.id ? "Deleting…" : "Delete"}
                  </button>
                )}
              </div>

              {o.refund && <RefundStatus refund={o.refund} />}
            </div>
          ))}
        </div>
      )}

      {/* Refund modal */}
      {refundOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg w-full max-w-md p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-blue-600" />
                <h2 className="text-base font-bold">Request refund</h2>
              </div>
              <button
                onClick={closeRefund}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-500 mb-3">
              Order #{refundOrder.id.slice(0, 8)} ·{" "}
              <span className="font-semibold text-gray-800 dark:text-gray-100">
                {refundOrder.total_amount} ETB
              </span>
            </p>

            {refundErr && (
              <p className="text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1 mb-3">
                {refundErr}
              </p>
            )}

            <form onSubmit={submitRefund} className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  Reason
                </span>
                <select
                  required
                  value={refundReasonType}
                  onChange={(e) => setRefundReasonType(e.target.value)}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="">— Select —</option>
                  <option value="unfunctional">
                    Product is unfunctional / does not work
                  </option>
                  <option value="wrong_item">
                    Product delivered is not what I ordered
                  </option>
                </select>
                <p className="text-[10px] text-gray-500 mt-1">
                  Physical damage is not eligible for refund.
                </p>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  Describe the issue
                </span>
                <textarea
                  required
                  rows={3}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Describe the issue…"
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none resize-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  Proof (optional)
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setRefundFile(e.target.files?.[0] || null)}
                  className="mt-1 w-full text-[11px] text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </label>

              <p className="text-[10px] text-gray-500">
                A chat will open with an order manager.
              </p>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeRefund}
                  disabled={refundLoading}
                  className="flex-1 border border-gray-300 dark:border-gray-700 py-1.5 rounded text-sm hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundLoading}
                  className="flex-1 bg-blue-600 text-white py-1.5 rounded text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {refundLoading ? "Submitting…" : "Submit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {chatRefundId !== null && (
        <RefundChat
          refundId={chatRefundId}
          onClose={() => setChatRefundId(null)}
        />
      )}
    </div>
  );
}

/* --------------------------------------------------------------- */
/* Compact notice component                                        */
/* --------------------------------------------------------------- */
function Notice({
  color,
  icon,
  children,
}: {
  color: "blue" | "amber" | "emerald" | "gray";
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  const styles: Record<string, string> = {
    blue: "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-300",
    amber:
      "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300",
    emerald:
      "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300",
    gray: "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400",
  };
  return (
    <div
      className={`flex items-start gap-1.5 text-[11px] px-2 py-1.5 rounded border ${styles[color]}`}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="leading-snug">{children}</div>
    </div>
  );
}

/* --------------------------------------------------------------- */
/* Delivery confirmation form — inline, with STATIC option values  */
/* --------------------------------------------------------------- */
function DeliveryConfirmForm({
  order,
  onConfirm,
}: {
  order: Order;
  onConfirm: (o: Order, when: string, condition: string) => void;
}) {
  const [when, setWhen] = useState<"" | "now" | "1h" | "24h">("");
  const [condition, setCondition] = useState<"ok" | "damaged">("ok");

  const computeWhen = (key: "now" | "1h" | "24h"): string => {
    const now = Date.now();
    if (key === "now") return new Date(now).toISOString();
    if (key === "1h") return new Date(now - 3600_000).toISOString();
    return new Date(now - 86400_000).toISOString();
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 rounded px-2 py-1.5">
      <span className="font-medium text-gray-600 dark:text-gray-400">
        Confirm delivery:
      </span>

      <select
        value={condition}
        onChange={(e) => setCondition(e.target.value as "ok" | "damaged")}
        className="border rounded px-1.5 py-0.5 text-[11px] bg-white dark:bg-gray-800 dark:border-gray-700"
      >
        <option value="ok">Good condition</option>
        <option value="damaged">Damaged</option>
      </select>

      <select
        value={when}
        onChange={(e) => setWhen(e.target.value as any)}
        className="border rounded px-1.5 py-0.5 text-[11px] bg-white dark:bg-gray-800 dark:border-gray-700"
      >
        <option value="">— time —</option>
        <option value="now">Now</option>
        <option value="1h">1 hour ago</option>
        <option value="24h">24 hours ago</option>
      </select>

      <button
        type="button"
        onClick={() => {
          if (!when) {
            alert("Please select a delivery time.");
            return;
          }
          onConfirm(order, computeWhen(when), condition);
        }}
        className="px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 text-[11px]"
      >
        Confirm
      </button>
    </div>
  );
}

/* --------------------------------------------------------------- */
/* Helpers                                                         */
/* --------------------------------------------------------------- */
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
        "text-[10px] px-2 py-0.5 rounded font-medium whitespace-nowrap " +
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
      label: "Refund paid",
      color:
        "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-900 text-green-800 dark:text-green-300",
    },
  } as const;

  const cfg = map[refund.status];
  const Icon = cfg.icon;

  return (
    <div
      className={
        "mt-2 border rounded px-2 py-1.5 text-[11px] flex items-start gap-1.5 " +
        cfg.color
      }
    >
      <Icon className="w-3 h-3 mt-0.5 shrink-0" />
      <div className="leading-snug">
        <p className="font-medium">{cfg.label}</p>
        <p className="opacity-80">
          <b>Type:</b> {refund.reason_type_display}
        </p>
        <p className="opacity-80">
          <b>Reason:</b> {refund.reason}
        </p>
        {refund.review_note && (
          <p className="opacity-80">
            <b>Admin:</b> {refund.review_note}
          </p>
        )}
      </div>
    </div>
  );
}