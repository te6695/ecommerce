import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  X,
  AlertTriangle,
  MessageSquare,
  MapPin,
} from "lucide-react";
import api from "../../api/axios";
import RefundChat from "../customer/RefundChat";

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
  reason_type_display: string;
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

const SECTION_ORDER = [
  "refund_requested",
  "pending",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "canceled",
  "refunded",
];

const SECTION_META: Record<string, { label: string }> = {
  refund_requested: { label: "Refund Requested" },
  pending: { label: "Pending Payment" },
  paid: { label: "Paid" },
  processing: { label: "Processing" },
  shipped: { label: "In Transit" },
  delivered: { label: "Delivered" },
  canceled: { label: "Canceled" },
  refunded: { label: "Refunded" },
};

export default function ManageOrders() {
  const navigate = useNavigate();

  const [orders, setOrders] = useState<Order[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [activeSection, setActiveSection] = useState<string>("refund_requested");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [chatRefundId, setChatRefundId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/orders/", {
        params: { status: "all", q },
      });
      setOrders(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load orders.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, []);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    load();
  };

  const grouped = useMemo(() => {
    const g: Record<string, Order[]> = {};
    SECTION_ORDER.forEach((s) => (g[s] = []));
    orders.forEach((o) => {
      if (!g[o.status]) g[o.status] = [];
      g[o.status].push(o);
    });
    return g;
  }, [orders]);

  const visibleOrders =
    activeSection === "all" ? orders : grouped[activeSection] || [];

  const activeLabel =
    activeSection === "all" ? "All orders" : SECTION_META[activeSection]?.label;

  return (
    <div className="w-full text-sm">
      <div className="flex items-center justify-between mb-3">
        <h5 className="text-lg font-bold">Customer Orders</h5>
        <button
          onClick={load}
          className="border rounded px-2.5 py-1 text-xs hover:bg-gray-100 dark:hover:bg-gray-800 dark:border-gray-700 flex items-center gap-1"
        >
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      <form onSubmit={search} className="mb-3 max-w-sm">
        <div className="relative">
          <Search className="absolute left-2.5 top-1.5 w-4 h-4 text-gray-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by customer email…"
            className="w-full border rounded pl-8 pr-3 py-1 text-sm bg-white dark:bg-gray-800 dark:border-gray-700"
          />
        </div>
      </form>

      {err && (
        <p className="text-red-600 text-xs mb-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 text-sm">Loading…</p>
      ) : orders.length === 0 ? (
        <p className="text-gray-500 text-sm">No orders found.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <button
              onClick={() => setActiveSection("all")}
              className={
                "px-2.5 py-1 rounded-full text-xs font-medium transition-colors " +
                (activeSection === "all"
                  ? "bg-blue-600 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700")
              }
            >
              All
            </button>
            {SECTION_ORDER.map((sectionKey) => {
              const isActive = activeSection === sectionKey;
              return (
                <button
                  key={sectionKey}
                  onClick={() => setActiveSection(sectionKey)}
                  className={
                    "px-2.5 py-1 rounded-full text-xs font-medium transition-colors " +
                    (isActive
                      ? "bg-blue-600 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700")
                  }
                >
                  {SECTION_META[sectionKey].label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-sm font-bold">{activeLabel}</h2>
            <span className="text-[10px] bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-1.5 py-0.5 rounded-full">
              {visibleOrders.length}{" "}
              {visibleOrders.length === 1 ? "item" : "items"}
            </span>
          </div>

          <div className="border border-gray-200 dark:border-gray-800 rounded overflow-hidden">
            {/* Desktop Table Headers - Added Location, Paid, Delivered */}
            <div className="hidden xl:grid grid-cols-[24px_90px_1.2fr_1fr_90px_90px_90px_80px_80px_110px] items-center bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 text-[10px] uppercase tracking-wide text-gray-500 font-semibold">
              <div className="px-2 py-1.5"></div>
              <div className="px-2 py-1.5">Order</div>
              <div className="px-2 py-1.5">Customer</div>
              <div className="px-2 py-1.5">Location</div>
              <div className="px-2 py-1.5">Created</div>
              <div className="px-2 py-1.5">Paid</div>
              <div className="px-2 py-1.5">Delivered</div>
              <div className="px-2 py-1.5 text-right">Total</div>
              <div className="px-2 py-1.5 text-center">Items</div>
              <div className="px-2 py-1.5">Status</div>
            </div>

            <div className="divide-y divide-gray-200 dark:divide-gray-800">
              {visibleOrders.map((o) => (
                <button
                  key={o.id}
                  onClick={() => setSelectedOrder(o)}
                  className="w-full grid grid-cols-[24px_1fr_auto] xl:grid-cols-[24px_90px_1.2fr_1fr_90px_90px_90px_80px_80px_110px] items-center text-left hover:bg-gray-50 dark:hover:bg-gray-900/60"
                >
                  <div className="px-2 py-1.5 flex items-center">
                    <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
                  </div>

                  <div className="px-2 py-1.5 font-mono text-xs text-gray-700 dark:text-gray-300 truncate">
                    #{o.id.slice(0, 8)}
                  </div>

                  {/* Customer */}
                  <div className="px-2 py-1.5 truncate">
                    <span className="font-medium">{o.full_name}</span>
                    <span className="xl:hidden text-[10px] text-gray-500 ml-2">
                      {o.total_amount} ETB · {o.items.length} item
                      {o.items.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {/* Location to Ship */}
                  <div className="hidden xl:block px-2 py-1.5 text-[11px] text-gray-600 dark:text-gray-400 truncate">
                    <span className="inline-flex items-center gap-1 max-w-full">
                      <MapPin size={10} className="text-gray-400 shrink-0" />
                      <span className="truncate" title={o.shipping_address}>
                        {o.shipping_address}
                      </span>
                    </span>
                  </div>

                  {/* Created Date */}
                  <div className="hidden xl:block px-2 py-1.5 text-[10px] text-gray-500 truncate">
                    {new Date(o.created_at).toLocaleDateString()}
                  </div>

                  {/* Payment Date */}
                  <div className="hidden xl:block px-2 py-1.5 text-[10px] truncate">
                    {o.paid_at ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        {new Date(o.paid_at).toLocaleDateString()}
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </div>

                  {/* Delivery Date */}
                  <div className="hidden xl:block px-2 py-1.5 text-[10px] truncate">
                    {o.delivered_at ? (
                      <span className="text-blue-700 dark:text-blue-400 font-medium">
                        {new Date(o.delivered_at).toLocaleDateString()}
                      </span>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </div>

                  {/* Total */}
                  <div className="hidden xl:block px-2 py-1.5 text-right font-mono text-xs">
                    {o.total_amount}
                  </div>

                  {/* Items */}
                  <div className="hidden xl:block px-2 py-1.5 text-center text-xs">
                    {o.items.length}
                  </div>

                  {/* Status */}
                  <div className="px-2 py-1.5 xl:flex xl:items-center xl:gap-1">
                    <StatusPill status={o.status} label={o.status_display} />
                    {o.confirmed_by_customer && o.warranty_expires_at && (
                      <span
                        className={
                          "hidden 2xl:inline-flex items-center gap-0.5 text-[9px] px-1 py-0.5 rounded font-medium " +
                          (o.warranty_active
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-400")
                        }
                      >
                        {o.warranty_active ? (
                          <ShieldCheck size={9} />
                        ) : (
                          <ShieldAlert size={9} />
                        )}
                        {o.warranty_active ? "Warranty" : "Expired"}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Order details modal */}
      {selectedOrder && (
        <OrderModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onReviewRefund={() => navigate("/staff/refunds")}
          onOpenChat={(refundId) => {
            setChatRefundId(refundId);
          }}
        />
      )}

      {/* Chat modal */}
      {chatRefundId !== null && (
        <RefundChat
          refundId={chatRefundId}
          onClose={() => {
            setChatRefundId(null);
            setSelectedOrder(null);
            load();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Order details modal                                                 */
/* ------------------------------------------------------------------ */
function OrderModal({
  order,
  onClose,
  onReviewRefund,
  onOpenChat,
}: {
  order: Order;
  onClose: () => void;
  onReviewRefund: () => void;
  onOpenChat: (refundId: number) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-gray-900 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg shadow-xl border border-gray-200 dark:border-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 sticky top-0 bg-white dark:bg-gray-900 z-10">
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate">
              Order #{order.id.slice(0, 8)}
            </h2>
            <p className="text-[11px] text-gray-500">
              {new Date(order.created_at).toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill
              status={order.status}
              label={order.status_display}
            />
            <button
              onClick={onClose}
              className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              aria-label="Close"
            >
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 text-sm">
          {/* Customer */}
          <section>
            <h3 className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mb-1.5">
              Customer
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <p>
                <b>Name:</b> {order.full_name}
              </p>
              <p>
                <b>Phone:</b> {order.phone}
              </p>
              <p className="sm:col-span-2">
                <b>Address:</b> {order.shipping_address}
              </p>
            </div>
          </section>

          {/* Timeline */}
          <section>
            <h3 className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mb-1.5">
              Timeline
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
              <p>
                <b>Created:</b>{" "}
                {new Date(order.created_at).toLocaleString()}
              </p>
              {order.paid_at && (
                <p>
                  <b>Paid:</b> {new Date(order.paid_at).toLocaleString()}
                </p>
              )}
              {order.delivered_at && (
                <p>
                  <b>Delivered:</b>{" "}
                  {new Date(order.delivered_at).toLocaleString()}
                </p>
              )}
              {order.warranty_expires_at && (
                <p className="sm:col-span-2">
                  <b>Warranty expires:</b>{" "}
                  {new Date(order.warranty_expires_at).toLocaleString()}
                  {order.warranty_active && (
                    <span className="text-emerald-600 dark:text-emerald-400 ml-1">
                      (active)
                    </span>
                  )}
                </p>
              )}
            </div>
          </section>

          {/* Delivery condition */}
          {order.confirmed_by_customer && (
            <section>
              <h3 className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mb-1.5">
                Delivery condition
              </h3>
              <div
                className={
                  "text-xs rounded p-2 border " +
                  (order.delivery_condition === "ok"
                    ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300"
                    : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300")
                }
              >
                <p className="flex items-center gap-1 font-medium">
                  {order.delivery_condition === "ok" ? (
                    <>
                      <ShieldCheck className="w-3 h-3" />
                      Received in good condition
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3 h-3" />
                      Reported physically damaged
                    </>
                  )}
                </p>
                {order.delivery_condition_note && (
                  <p className="mt-1 opacity-90">
                    <b>Customer note:</b> {order.delivery_condition_note}
                  </p>
                )}
              </div>
            </section>
          )}

          {/* Items */}
          <section>
            <h3 className="text-[10px] uppercase tracking-wide text-gray-500 font-semibold mb-1.5">
              Items ({order.items.length})
            </h3>
            <div className="border border-gray-200 dark:border-gray-800 rounded overflow-hidden">
              <div className="grid grid-cols-[1fr_60px_100px] bg-gray-100 dark:bg-gray-900 text-[10px] uppercase tracking-wide text-gray-500 font-semibold px-2 py-1">
                <span>Product</span>
                <span className="text-center">Qty</span>
                <span className="text-right">Subtotal</span>
              </div>
              {order.items.map((it) => (
                <div
                  key={it.id}
                  className="grid grid-cols-[1fr_60px_100px] px-2 py-1.5 border-t border-gray-200 dark:border-gray-800 text-xs"
                >
                  <span className="truncate">
                    {it.product_name}
                    <span className="text-gray-400 ml-1">
                      ({it.unit_price} ETB)
                    </span>
                  </span>
                  <span className="text-center">{it.quantity}</span>
                  <span className="text-right font-mono">{it.subtotal}</span>
                </div>
              ))}
              <div className="grid grid-cols-[1fr_60px_100px] px-2 py-1.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-xs font-semibold">
                <span className="col-span-2 text-right">Total</span>
                <span className="text-right font-mono">
                  {order.total_amount} ETB
                </span>
              </div>
            </div>
          </section>

          {/* Paid notice */}
          {order.status === "paid" && (
            <div className="text-[11px] text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded p-2">
              ℹ️ Customer notified: expect delivery within 24 hours.
            </div>
          )}

          {/* Refund requested — chat + review */}
          {order.status === "refund_requested" && order.refund && (
            <section className="border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/30 rounded p-3 space-y-2">
              <p className="text-xs text-orange-800 dark:text-orange-300 font-medium flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Customer requested a refund
              </p>
              <p className="text-[11px] text-orange-800 dark:text-orange-300">
                <b>Reason type:</b> {order.refund.reason_type_display}
              </p>
              <p className="text-[11px] text-orange-800 dark:text-orange-300">
                <b>Reason:</b> {order.refund.reason}
              </p>

              <div className="flex gap-2 flex-wrap pt-1">
                {order.refund.has_chat && (
                  <button
                    onClick={() => onOpenChat(order.refund!.id)}
                    className={
                      "text-xs px-3 py-1.5 rounded flex items-center gap-1 font-medium " +
                      (order.refund.chat_status === "queued"
                        ? "bg-amber-600 text-white hover:bg-amber-700"
                        : "bg-blue-600 text-white hover:bg-blue-700")
                    }
                  >
                    <MessageSquare className="w-3 h-3" />
                    {order.refund.chat_status === "queued"
                      ? "Claim chat"
                      : "Open chat"}
                  </button>
                )}
                <button
                  onClick={onReviewRefund}
                  className="text-xs px-3 py-1.5 rounded border border-orange-300 dark:border-orange-800 text-orange-800 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-950/50"
                >
                  Review refund →
                </button>
              </div>
            </section>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 dark:border-gray-800 sticky bottom-0 bg-white dark:bg-gray-900">
          <button
            onClick={onClose}
            className="text-xs px-3 py-1.5 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status pill                                                         */
/* ------------------------------------------------------------------ */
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
        "text-[9px] px-1.5 py-0.5 rounded font-semibold uppercase whitespace-nowrap " +
        (colors[status] || "bg-gray-100 text-gray-800")
      }
    >
      {label}
    </span>
  );
}