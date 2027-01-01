import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
  AlertTriangle,
  ScanLine,
  QrCode,
  Loader2,
  Camera,
  Inbox,
  Eye,
} from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import api from "../../api/axios";
import RefundChat from "./RefundChat";

type OrderItem = {
  id: string;
  product_name: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
  product_image_url?: string | null;
  image?: string | null;
  color?: string;
  size?: string;
};

type Refund = {
  id: number;
  status: "requested" | "approved" | "rejected" | "paid";
  reason: string;
  reason_type: "unfunctional" | "wrong_item" | "damaged";
  resolution_type: "refund_amount" | "replacement";
  reason_type_display: string;
  amount: string;
  review_note: string;
  proof_image: string | null;
  created_at: string;
  has_chat: boolean;
  chat_status: "queued" | "active" | "closed" | null;
  payment_reference: string;
  payment_proof: string | null;
  customer_confirmed: boolean;
  replacement_tracking_no: string;
  replacement_condition: "ok" | "damaged" | "";
  customer_confirmed_replacement: boolean;
  return_pickup_verified: boolean;
  store_received: boolean;
  dispatch_pickup_verified: boolean;
  replacement_dispatched: boolean;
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
const DELETABLE_STATUSES = ["delivered", "refunded", "canceled", "pending", "shipped"];

export default function MyOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [showHistory, setShowHistory] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const [refundOrder, setRefundOrder] = useState<Order | null>(null);
  const [refundReasonType, setRefundReasonType] = useState("");
  const [refundResolutionType, setRefundResolutionType] = useState("refund_amount");
  const [refundReason, setRefundReason] = useState("");
  const [refundFile, setRefundFile] = useState<File | null>(null);
  const [refundErr, setRefundErr] = useState("");
  const [refundLoading, setRefundLoading] = useState(false);

  const [chatRefundId, setChatRefundId] = useState<number | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [deleteInput, setDeleteInput] = useState("");
  const [deleteErr, setDeleteErr] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);

  const [scanOrder, setScanOrder] = useState<Order | null>(null);
  const [verifiedDeliveryOrders, setVerifiedDeliveryOrders] = useState<Set<string>>(new Set());
  const [scanVerifying, setScanVerifying] = useState(false);
  const [scanError, setScanError] = useState("");

  const load = () => {
    setLoading(true);
    setErr("");
    api
      .get("/store/orders/my/")
      .then(({ data }) => setOrders(data))
      .catch((e: any) =>
        setErr(e.response?.data?.error || t("common.could_not_load_orders"))
      )
      .finally(() => setLoading(false));
  };

  const loadUnreadCount = () => {
    api
      .get("/store/chats/unread-count/")
      .then(({ data }) => setUnreadCount(data.unread_count))
      .catch(() => { });
  };

  useEffect(() => {
    load();
    loadUnreadCount();
    const interval = setInterval(loadUnreadCount, 10000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ESC key handler for modals (A11y)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (expandedOrderId) setExpandedOrderId(null);
        else if (deleteTarget) setDeleteTarget(null);
        else if (refundOrder) closeRefund();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [expandedOrderId, deleteTarget, refundOrder]);

  const isReplacementLeg = (o: Order) =>
    o.refund?.resolution_type === "replacement" &&
    o.refund.status === "approved" &&
    o.refund.replacement_dispatched &&
    !o.refund.customer_confirmed_replacement;

  const canScan = (o: Order) => {
    if (o.refund?.resolution_type === "replacement") {
      return o.refund.replacement_dispatched && !o.refund.customer_confirmed_replacement;
    }
    return o.status === "shipped" && !o.confirmed_by_customer;
  };

  const openDeliveryScanner = (order: Order) => {
    setScanError("");
    setScanVerifying(false);
    setScanOrder(order);
  };

  const closeDeliveryScanner = () => {
    if (scanVerifying) return;
    setScanOrder(null);
    setScanError("");
  };

  const verifyScannedOrder = async (
    order: Order,
    scannedValue: string
  ): Promise<boolean> => {
    const scanned = scannedValue.trim().toLowerCase();
    const expected = order.id.trim().toLowerCase();

    if (!scanned) {
      setScanError(t("orders.err_no_code", "No package code detected."));
      return false;
    }

    if (scanned !== expected) {
      setScanError(t("orders.err_wrong_package", "This package does not belong to this order."));
      return false;
    }

    setScanVerifying(true);
    setScanError("");

    try {
      const response = await api.post("/store/orders/verify-delivery-scan/", {
        order_id: order.id,
        scanned_code: scannedValue.trim(),
      });

      if (response.data.verified) {
        setVerifiedDeliveryOrders((prev) => {
          const next = new Set(prev);
          next.add(order.id);
          return next;
        });
        setScanError("");
        setScanOrder(null);
        load();
        return true;
      }

      setScanError(t("orders.err_verify_failed", "Package verification failed."));
      return false;
    } catch (error: any) {
      setScanError(error.response?.data?.error || t("orders.err_verify_failed", "Package verification failed."));
      return false;
    } finally {
      setScanVerifying(false);
    }
  };

  const requestDelete = (order: Order) => {
    if (!DELETABLE_STATUSES.includes(order.status)) return;
    setDeleteTarget(order);
    setDeleteInput("");
    setDeleteErr("");
  };

  const executeDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await api.delete(`/store/orders/${id}/`);
      setOrders((prev) => prev.filter((o) => o.id !== id));
      setDeleteTarget(null);
      setDeleteInput("");
      setDeleteErr("");
    } catch (e: any) {
      setDeleteErr(e.response?.data?.error || t("common.could_not_delete"));
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmTypingDelete = () => {
    if (!deleteTarget) return;
    if (deleteInput.trim() !== t("orders.delete_confirm_word", "I am sure to delete")) {
      setDeleteErr(t("orders.err_delete_mismatch", "The sentence does not match exactly."));
      return;
    }
    executeDelete(deleteTarget.id);
  };

  const submitRefund = async (e: FormEvent) => {
    e.preventDefault();
    if (!refundOrder || refundLoading) return;
    if (!refundReasonType) {
      setRefundErr(t("common.please_select_reason"));
      return;
    }

    setRefundErr("");
    setRefundLoading(true);

    try {
      const fd = new FormData();
      fd.append("reason_type", refundReasonType);
      fd.append("resolution_type", refundResolutionType);
      fd.append("reason", refundReason);
      if (refundFile) fd.append("proof_image", refundFile);

      await api.post(`/store/orders/${refundOrder.id}/refund/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const orderId = refundOrder.id;

      setRefundOrder(null);
      setRefundReasonType("");
      setRefundResolutionType("refund_amount");
      setRefundReason("");
      setRefundFile(null);

      await load();

      const refreshed = await api.get("/store/orders/my/");
      const updated = refreshed.data.find((o: Order) => o.id === orderId);
      if (updated?.refund?.has_chat) {
        setChatRefundId(updated.refund.id);
      }
    } catch (e: any) {
      const d = e.response?.data;
      setRefundErr(
        (typeof d === "object" && d?.error) ||
        (typeof d === "string" && d) ||
        t("common.could_not_submit_refund")
      );
    } finally {
      setRefundLoading(false);
    }
  };

  const openRefund = (o: Order) => {
    setRefundOrder(o);
    setRefundReasonType("");
    setRefundResolutionType("refund_amount");
    setRefundReason("");
    setRefundFile(null);
    setRefundErr("");
  };

  const closeRefund = () => {
    if (refundLoading) return;
    setRefundOrder(null);
  };

  const activeOrders = orders.filter((o) => !HISTORY_STATUSES.includes(o.status));
  const historyOrders = orders.filter((o) => HISTORY_STATUSES.includes(o.status));
  const visibleOrders = showHistory ? historyOrders : activeOrders;

  return (
    <div className="w-full max-w-7xl mx-auto py-8 px-4 sm:px-6">
      {/* HEADER */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <h3 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            {t("orders.title", "My Orders")}
          </h3>
        </div>

        <button
          onClick={() => setShowHistory((v) => !v)}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold shadow-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${showHistory
            ? "bg-gray-900 text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
            : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 dark:bg-gray-900 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
            }`}
        >
          {showHistory ? (
            <><List className="w-4 h-4" />{t("orders.active_orders", "Active Orders")}</>
          ) : (
            <><History className="w-4 h-4" />{t("orders.order_history", "Order History")}</>
          )}
        </button>
      </div>

      {err && (
        <div className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl px-4 py-3 mb-6 flex items-center gap-2" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {err}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20" role="status">
          <Loader2 className="w-8 h-8 animate-spin text-gray-400 mb-4" />
          <p className="text-gray-500 font-medium">{t("orders.loading", "Loading orders...")}</p>
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-2xl">
          <ReceiptText className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
          <h4 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
            {showHistory
              ? t("orders.empty_history_title", "No previous orders")
              : t("orders.empty_active_title", "No active orders")}
          </h4>
          <p className="text-gray-500 text-sm max-w-md mx-auto">
            {showHistory
              ? t("orders.empty_history_desc", "When you complete an order, it will appear here.")
              : t("orders.empty_active_desc", "You don't have any orders in progress right now.")}
          </p>
        </div>
      ) : (
        /* ===================== ORDERS TABLE ===================== */
        <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-600 dark:text-gray-300 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Order</th>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Items</th>
                <th className="text-left px-4 py-3">Total</th>
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Refund</th>
                <th className="text-right px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {visibleOrders.map((o) => {
                const scanVerified = verifiedDeliveryOrders.has(o.id);
                const showScanner = canScan(o);

                return (
                  <tr
                    key={o.id}
                    className={`border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors ${deletingId === o.id ? "opacity-40 pointer-events-none" : ""
                      }`}
                  >
                    <td className="px-4 py-3 font-mono font-bold text-gray-800 dark:text-gray-100 whitespace-nowrap">
                      #{o.id.slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {new Date(o.created_at).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">
                      {o.items.reduce((sum, it) => sum + it.quantity, 0)}
                    </td>
                    <td className="px-4 py-3 font-bold text-gray-900 dark:text-white whitespace-nowrap">
                      {o.total_amount} {t("common.etb", "ETB")}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <StatusPill status={o.status} label={o.status_display} />
                        {showScanner && !scanVerified && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                            <QrCode className="w-3 h-3" /> Scan needed
                          </span>
                        )}
                        {scanVerified && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" /> Verified
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {o.refund ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-[10px] font-bold uppercase text-orange-700 dark:text-orange-400">
                            {o.refund.resolution_type === "replacement"
                              ? t("orders.replacement", "Replacement")
                              : t("orders.money_refund", "Money Refund")}
                          </span>
                          <RefundMiniStatus refund={o.refund} />
                        </div>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(o.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold py-1.5 px-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {t("orders.details", "Details")}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* FULL DETAILS MODAL — all detailed info lives here */}
      {expandedOrderId && (
        <div
          className="fixed inset-0 z-[55] flex items-center justify-center bg-black/60 p-4 sm:p-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-details-title"
          onClick={() => setExpandedOrderId(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl dark:bg-gray-900 border border-gray-200 dark:border-gray-800"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const o = orders.find((x) => x.id === expandedOrderId);
              if (!o) return null;

              const scanVerified = verifiedDeliveryOrders.has(o.id);
              const showScanner = canScan(o);
              const replacementLeg = isReplacementLeg(o);

              return (
                <>
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white/90 px-6 py-4 backdrop-blur-md dark:border-gray-800 dark:bg-gray-900/90">
                    <div>
                      <h3 id="order-details-title" className="text-lg font-bold text-gray-900 dark:text-white">
                        {t("orders.order_details", "Order Details")}
                      </h3>
                      <p className="text-xs text-gray-500 mt-1">#{o.id}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusPill status={o.status} label={o.status_display} />
                      <button
                        onClick={() => setExpandedOrderId(null)}
                        aria-label={t("common.close", "Close")}
                        className="rounded-full p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="p-6 space-y-6">
                    {/* ORDER PROGRESS */}
                    <OrderProgress order={o} />

                    {/* REFUND CARD */}
                    {o.refund && (
                      <div className="relative rounded-xl border border-orange-200 bg-orange-50/50 p-4 dark:border-orange-900/50 dark:bg-orange-950/20">
                        <div className="flex items-start justify-between gap-3 mb-4">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                              {o.refund.resolution_type === "replacement" ? t("orders.replacement", "Replacement") : t("orders.money_refund", "Money Refund")}
                            </p>
                            <p className="text-sm font-semibold text-gray-900 dark:text-white mt-1">
                              #{`RF-${o.refund.id}`}
                            </p>
                            <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">
                              {o.refund.amount} {t("common.etb", "ETB")}
                            </p>
                          </div>
                          <RefundMiniStatus refund={o.refund} />
                        </div>
                        <RefundProgress refund={o.refund} />
                      </div>
                    )}

                    <div className="space-y-2">
                      {o.status === "paid" && (
                        <Notice color="blue" icon={<Clock className="w-4 h-4" />}>
                          {t("orders.notice_paid", "Payment received. We are preparing your order.")}
                        </Notice>
                      )}
                      {o.status === "refund_approved" && (
                        <Notice color="amber" icon={<Truck className="w-4 h-4" />}>
                          {t("orders.notice_refund_approved", "Refund approved. A shipper will pick up the item.")}
                        </Notice>
                      )}
                      {o.status === "returning_to_store" && (
                        <Notice color="blue" icon={<Truck className="w-4 h-4" />}>
                          {t("orders.notice_returning", "Returned item is on its way to the store.")}
                        </Notice>
                      )}
                      {o.status === "returned_to_store" && (
                        <Notice color="emerald" icon={<Inbox className="w-4 h-4" />}>
                          {t("orders.notice_store_received", "Store received your item.")}
                        </Notice>
                      )}
                    </div>

                    {showScanner && !scanVerified && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
                        <div className="flex gap-3">
                          <QrCode className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-blue-900 dark:text-blue-300">
                              {replacementLeg ? t("orders.verify_replacement", "Verify Replacement") : t("orders.verify_package", "Verify Package")}
                            </p>
                            <p className="text-xs text-blue-700 dark:text-blue-400 mt-1 mb-3">
                              {t("orders.scan_package_desc", "Scan the QR code on the package to confirm delivery.")}
                            </p>
                            <button
                              onClick={() => openDeliveryScanner(o)}
                              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              <ScanLine className="w-4 h-4" />
                              {t("orders.scan_package", "Scan Package")}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {scanVerified && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          {t("orders.package_verified", "Package Verified")}
                        </div>
                        <button
                          onClick={() => openDeliveryScanner(o)}
                          className="text-xs font-semibold underline hover:text-emerald-900 dark:hover:text-emerald-200"
                        >
                          {t("orders.scan_again", "Scan again")}
                        </button>
                      </div>
                    )}

                    {o.confirmed_by_customer && o.delivery_condition === "damaged" && (
                      <Notice color="amber">
                        {t("orders.notice_damaged", "You reported this item as damaged upon delivery.")}
                      </Notice>
                    )}

                    {o.confirmed_by_customer && o.warranty_expires_at && (
                      <Notice
                        color={o.warranty_active ? "emerald" : "gray"}
                        icon={o.warranty_active ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                      >
                        {o.warranty_active ? (
                          <>{t("orders.warranty_active_until", "Warranty active until")} <b>{new Date(o.warranty_expires_at).toLocaleDateString()}</b></>
                        ) : (
                          <>{t("orders.warranty_expired_on", "Warranty expired on")} {new Date(o.warranty_expires_at).toLocaleDateString()}</>
                        )}
                      </Notice>
                    )}

                    <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                      <div className="bg-gray-50 px-4 py-2 border-b border-gray-200 dark:bg-gray-800 dark:border-gray-700">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">{t("orders.items", "Items")}</h4>
                      </div>
                      <div className="divide-y divide-gray-100 dark:divide-gray-800">
                        {o.items.map((it) => {
                          const imgSrc = it.image || it.product_image_url || null;
                          return (
                            <div key={it.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                              <div className="w-14 h-14 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 shrink-0">
                                <ImgWithFallback
                                  src={imgSrc}
                                  alt={it.product_name}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-gray-900 dark:text-white truncate">{it.product_name}</p>
                                <p className="text-gray-500 text-xs mt-0.5">
                                  {t("orders.qty", "Qty")}: {it.quantity} × {it.unit_price} {t("common.etb", "ETB")}
                                </p>
                                {(it.color || it.size) && (
                                  <p className="text-[11px] text-gray-400 mt-0.5">
                                    {it.color && <span>{t("common.color", "Color")}: {it.color}</span>}
                                    {it.color && it.size && <span className="mx-1">·</span>}
                                    {it.size && <span>{t("common.size", "Size")}: {it.size}</span>}
                                  </p>
                                )}
                              </div>
                              <p className="font-semibold text-gray-900 dark:text-white shrink-0">
                                {it.subtotal} {t("common.etb", "ETB")}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                      <div className="bg-gray-50 px-4 py-3 border-t border-gray-200 dark:bg-gray-800 dark:border-gray-700 flex justify-between items-center">
                        <span className="font-bold text-gray-700 dark:text-gray-300">{t("orders.total", "Total")}</span>
                        <span className="font-bold text-lg text-gray-900 dark:text-white">{o.total_amount} {t("common.etb", "ETB")}</span>
                      </div>
                    </div>

                    {o.refund && (
                      <div className="rounded-xl border border-orange-200 dark:border-orange-900/50 p-4 bg-orange-50/30 dark:bg-orange-950/10">
                        <div className="flex items-center justify-between mb-4">
                          <h4 className="text-sm font-bold text-orange-800 dark:text-orange-300">
                            {t("orders.refund_information", "Refund Information")}
                          </h4>
                          <RefundMiniStatus refund={o.refund} />
                        </div>

                        <div className="grid grid-cols-2 gap-4 text-sm mb-4">
                          <div>
                            <p className="text-gray-500 text-xs mb-1">{t("orders.type", "Type")}</p>
                            <p className="font-medium text-gray-900 dark:text-white capitalize">{o.refund.resolution_type.replace("_", " ")}</p>
                          </div>
                          <div>
                            <p className="text-gray-500 text-xs mb-1">{t("orders.reason", "Reason")}</p>
                            <p className="font-medium text-gray-900 dark:text-white">{o.refund.reason}</p>
                          </div>
                          {o.refund.replacement_tracking_no && (
                            <div className="col-span-2">
                              <p className="text-gray-500 text-xs mb-1">{t("orders.tracking_number", "Tracking Number")}</p>
                              <p className="font-mono font-medium text-gray-900 dark:text-white bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded inline-block">{o.refund.replacement_tracking_no}</p>
                            </div>
                          )}
                        </div>

                        <div className="pt-4 border-t border-orange-200/50 dark:border-orange-900/50">
                          <RefundStatus refund={o.refund} onRefresh={load} onOpenChat={setChatRefundId} />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between pt-4 border-t border-gray-100 dark:border-gray-800 gap-3">
                      <div className="flex gap-2">
                        {o.refund && o.refund.has_chat && (
                          <button
                            onClick={() => { setExpandedOrderId(null); setChatRefundId(o.refund!.id); }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            <MessageSquare className="w-4 h-4" />
                            {t("orders.open_chat", "Open Chat")}
                          </button>
                        )}

                        {o.status === "delivered" &&
                          o.warranty_active &&
                          (!o.refund ||
                            (o.refund.resolution_type === "replacement" &&
                              o.refund.status === "paid" &&
                              o.refund.replacement_condition === "damaged")) && (
                            <button
                              onClick={() => { setExpandedOrderId(null); openRefund(o); }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                            >
                              <Truck className="w-4 h-4" />
                              {o.refund ? t("orders.request_refund_again", "Request Refund Again") : t("orders.request_refund", "Request Refund")}
                            </button>
                          )}
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => { setExpandedOrderId(null); navigate(`/orders/${o.id}/receipt`); }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <FileText className="w-4 h-4" />
                          {t("orders.receipt", "Receipt")}
                        </button>

                        {DELETABLE_STATUSES.includes(o.status) && (
                          <button
                            onClick={() => { setExpandedOrderId(null); requestDelete(o); }}
                            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                          >
                            <Trash2 className="w-4 h-4" />
                            {t("orders.delete", "Delete")}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* SCANNER MODAL */}
      {scanOrder && (
        <DeliveryScannerModal
          order={scanOrder}
          isReplacement={isReplacementLeg(scanOrder)}
          error={scanError}
          verifying={scanVerifying}
          onClose={closeDeliveryScanner}
          onVerified={verifyScannedOrder}
        />
      )}

      {/* DELETE MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-900 rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-3 mb-4 text-red-600">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {t("orders.hide_order", "Hide Order")}
              </h3>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              {t("orders.delete_desc_1", "You are about to remove Order")} <b>#{deleteTarget.id.slice(0, 8)}</b> {t("orders.delete_desc_2", "from your order page.")}
            </p>
            <p className="text-sm text-gray-700 dark:text-gray-300 mb-2 font-medium">
              {t("orders.delete_confirm_prompt", "To confirm, please type the following sentence exactly:")}
            </p>
            <code className="block bg-gray-100 dark:bg-gray-800 p-2 rounded text-xs text-red-600 dark:text-red-400 font-mono mb-3 select-all">
              {t("orders.delete_confirm_word", "I am sure to delete")}
            </code>
            <input
              type="text"
              value={deleteInput}
              onChange={(e) => setDeleteInput(e.target.value)}
              placeholder={t("orders.type_here", "Type the sentence here...")}
              className="w-full border border-gray-300 dark:border-gray-700 rounded-lg p-2.5 text-sm mb-2 outline-none focus:ring-2 focus:ring-red-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
            />
            {deleteErr && <p className="text-red-500 text-xs mb-3">{deleteErr}</p>}
            <div className="flex gap-2 justify-end mt-4">
              <button
                onClick={() => { setDeleteTarget(null); setDeleteInput(""); setDeleteErr(""); }}
                className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-500"
              >
                {t("common.cancel", "Cancel")}
              </button>
              <button
                onClick={handleConfirmTypingDelete}
                disabled={!deleteInput}
                className="px-4 py-2 text-sm text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                {t("orders.confirm_delete", "Confirm Delete")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REFUND REQUEST MODAL */}
      {refundOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg w-full max-w-md p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-5 h-5 text-blue-600" />
                <h5 className="text-base font-bold text-gray-900 dark:text-white">
                  {t("orders.request_refund_title", "Request Refund")}
                </h5>
              </div>
              <button
                onClick={closeRefund}
                aria-label={t("common.close", "Close")}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-gray-500 mb-4">
              {t("orders.order_label", "Order")} #{refundOrder.id.slice(0, 8)} ·{" "}
              <span className="font-semibold text-gray-800 dark:text-gray-100">
                {refundOrder.total_amount} {t("common.etb", "ETB")}
              </span>
            </p>

            {refundErr && (
              <p className="text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-2.5 py-2 mb-3">
                {refundErr}
              </p>
            )}

            <form onSubmit={submitRefund} className="space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t("orders.reason", "Reason")}
                </span>
                <select
                  required
                  value={refundReasonType}
                  onChange={(e) => setRefundReasonType(e.target.value)}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="">{t("orders.select_reason", "Select a reason")}</option>
                  <option value="unfunctional">{t("orders.unfunctional", "Unfunctional")}</option>
                  <option value="wrong_item">{t("orders.wrong_item", "Wrong Item")}</option>
                  <option value="damaged">{t("orders.damaged", "Damaged")}</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t("orders.customer_refund", "Resolution")}
                </span>
                <select
                  required
                  value={refundResolutionType}
                  onChange={(e) => setRefundResolutionType(e.target.value)}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="refund_amount">{t("orders.many_refund", "Refund Amount")}</option>
                  <option value="replacement">{t("orders.swap_product", "Replacement")}</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t("orders.describe_issue", "Describe Issue")}
                </span>
                <textarea
                  required
                  rows={3}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder={t("orders.describe_placeholder", "Please describe the issue...")}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t("orders.proof", "Upload Proof (Optional)")}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setRefundFile(e.target.files?.[0] || null)}
                  className="mt-1 w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </label>

              <p className="text-[11px] text-gray-500 leading-relaxed">
                {t("orders.chat_note", "A chat channel will be opened with the manager to review your request.")}
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeRefund}
                  disabled={refundLoading}
                  className="flex-1 border border-gray-300 dark:border-gray-700 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors"
                >
                  {t("common.cancel", "Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={refundLoading}
                  className="flex-1 bg-blue-600 text-white py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {refundLoading ? t("orders.submitting", "Submitting...") : t("orders.submit", "Submit")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CHAT */}
      {chatRefundId !== null && (
        <RefundChat
          refundId={chatRefundId}
          onClose={() => {
            setChatRefundId(null);
            loadUnreadCount();
          }}
        />
      )}
    </div>
  );
}

function ImgWithFallback({
    src,
    alt,
    className = "",
  }: {
    src?: string | null;
    alt: string;
    className?: string;
  }) {
    const [failed, setFailed] = useState(false);

    if (!src || failed) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-400 text-[10px]">
          {alt?.slice(0, 2).toUpperCase() || "—"}
        </div>
      );
    }
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

/* ========================================================== */
/* PERFECTED PROGRESS COMPONENT                               */
/* ========================================================== */
function HorizontalProgressStep({
  label,
  done,
  current,
  last = false,
}: {
  label: string;
  done: boolean;
  current?: boolean;
  last?: boolean;
}) {
  return (
    <div className="relative flex flex-1 flex-col items-center">
      {!last && (
        <div
          className={`absolute left-1/2 top-2.5 -z-0 h-[2px] w-full ${done ? "bg-sky-500" : "bg-gray-200 dark:bg-gray-700"
            }`}
        />
      )}

      <div
        className={`relative z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${done
          ? "bg-sky-500 text-white shadow-[0_0_0_3px_rgba(14,165,233,0.2)]"
          : current
            ? "bg-white border-2 border-sky-500 ring-4 ring-sky-100 dark:bg-gray-900 dark:ring-sky-900/30"
            : "bg-gray-200 dark:bg-gray-700 border-2 border-transparent"
          }`}
      >
        {done ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-white" strokeWidth={3} />
        ) : current ? (
          <div className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
        ) : null}
      </div>

      <span
        className={`mt-2 max-w-[76px] text-center text-[10px] leading-tight transition-colors ${done || current
          ? "font-bold text-gray-900 dark:text-gray-100"
          : "font-medium text-gray-400 dark:text-gray-500"
          }`}
      >
        {label}
      </span>
    </div>
  );
}

function OrderProgress({ order }: { order: Order }) {
  const { t } = useTranslation();
  const steps = [
    { key: "pending", label: t("orders.progress_placed", "Placed") },
    { key: "paid", label: t("orders.progress_paid", "Paid") },
    { key: "processing", label: t("orders.progress_processing", "Preparing") },
    { key: "shipped", label: t("orders.progress_shipped", "Shipped") },
    { key: "delivered", label: t("orders.progress_delivered", "Delivered") },
  ];
  const statusIndex: Record<string, number> = {
    pending: 0,
    paid: 1,
    processing: 2,
    shipped: 3,
    delivered: 4,
    refund_requested: 4,
    refund_approved: 4,
    returning_to_store: 4,
    returned_to_store: 4,
    replacement_ready: 4,
    refunded: 4,
  };
  const currentIndex = statusIndex[order.status] ?? -1;

  return (
    <div className="rounded-xl border border-gray-100 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900/50">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          {t("orders.order_progress", "Order Progress")}
        </p>
        {(order.status === "delivered" || order.status === "refunded") && (
          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">
            {t("orders.completed", "Completed")}
          </span>
        )}
      </div>
      {order.status === "canceled" ? (
        <div className="flex items-center gap-2 text-xs font-medium text-red-600 dark:text-red-400">
          <XCircle className="h-4 w-4" />
          {t("orders.order_canceled", "This order was canceled")}
        </div>
      ) : (
        <div className="overflow-x-auto pb-1 no-scrollbar">
          <div className="flex min-w-[360px] items-start">
            {steps.map((step, index) => (
              <HorizontalProgressStep
                key={step.key}
                label={step.label}
                done={currentIndex >= index}
                current={currentIndex === index}
                last={index === steps.length - 1}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function RefundMiniStatus({ refund }: { refund: Refund }) {
  const { t } = useTranslation();
  let label = "";
  let cls = "";

  if (refund.status === "rejected") {
    label = t("orders.rejected", "Rejected");
    cls = "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300";
  } else if (refund.resolution_type === "replacement") {
    if (refund.customer_confirmed_replacement) {
      label = t("orders.completed", "Completed");
      cls = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
    } else if (refund.replacement_dispatched) {
      label = t("orders.dispatched", "Dispatched");
      cls = "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300";
    } else if (refund.dispatch_pickup_verified) {
      label = t("orders.picked_from_store", "Picked from Store");
      cls = "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300";
    } else if (refund.store_received) {
      label = t("orders.at_store", "At Store");
      cls = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
    } else if (refund.return_pickup_verified) {
      label = t("orders.returning", "Returning");
      cls = "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300";
    } else {
      label = t("orders.approved", "Approved");
      cls = "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300";
    }
  } else {
    if (refund.status === "paid") {
      label = t("orders.refunded", "Refunded");
      cls = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
    } else if (refund.store_received) {
      label = t("orders.at_store", "At Store");
      cls = "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
    } else if (refund.return_pickup_verified) {
      label = t("orders.returning", "Returning");
      cls = "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300";
    } else if (refund.status === "approved") {
      label = t("orders.approved", "Approved");
      cls = "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300";
    } else {
      label = t("orders.requested", "Requested");
      cls = "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300";
    }
  }

  return (
    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${cls}`}>
      {label}
    </span>
  );
}

function RefundProgress({ refund }: { refund: Refund }) {
  const { t } = useTranslation();
  if (refund.status === "rejected") {
    return (
      <div className="mt-2 text-[11px] font-medium text-red-700 dark:text-red-300 flex items-center gap-1.5">
        <XCircle className="h-4 w-4" />
        {t("orders.refund_rejected_msg", "This refund request was rejected.")}
      </div>
    );
  }

  const isReplacement = refund.resolution_type === "replacement";

  const steps = [
    { label: t("orders.refund_step_submitted", "Submitted"), done: true },
    { label: t("orders.refund_step_approved", "Approved"), done: refund.status !== "requested" },
    { label: t("orders.refund_step_picked", "Picked Up"), done: refund.return_pickup_verified },
    { label: t("orders.refund_step_store", "At Store"), done: refund.store_received },
    ...(isReplacement
      ? [
        {
          label: t("orders.refund_step_dispatch_pickup", "Picked from Store"),
          done: refund.dispatch_pickup_verified,
        },
        {
          label: t("orders.refund_step_dispatched", "Dispatched"),
          done: refund.replacement_dispatched,
        },
        {
          label: t("orders.refund_step_received", "Received"),
          done: refund.customer_confirmed_replacement,
        },
      ]
      : [
        {
          label: t("orders.refund_step_sent", "Sent"),
          done: refund.status === "paid",
        },
        {
          label: t("orders.refund_step_confirmed", "Confirmed"),
          done: refund.customer_confirmed,
        },
      ]),
  ];

  return (
    <div className="mt-2">
      <div className="overflow-x-auto pb-1 no-scrollbar">
        <div className="flex min-w-[520px] items-start">
          {steps.map((step, index) => {
            const laterDone = steps.slice(index + 1).some((s) => s.done);
            const current =
              !step.done &&
              !laterDone &&
              steps.slice(0, index).every((item) => item.done);

            return (
              <HorizontalProgressStep
                key={index}
                label={step.label}
                done={step.done}
                current={current}
                last={index === steps.length - 1}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ========================================================== */
/* SCANNER MODAL                                              */
/* ========================================================== */
function DeliveryScannerModal({
  order,
  isReplacement,
  error,
  verifying,
  onClose,
  onVerified,
}: {
  order: Order;
  isReplacement?: boolean;
  error: string;
  verifying: boolean;
  onClose: () => void;
  onVerified: (order: Order, scannedValue: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [scannerError, setScannerError] = useState("");
  const [starting, setStarting] = useState(true);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const startedRef = useRef(false);
  const stoppedRef = useRef(false);
  const lockedRef = useRef(false);

  const scannerId = `customer-delivery-qr-reader-${isReplacement ? "repl" : "std"}-${order.id.slice(0, 5)}`;

  useEffect(() => {
    let cancelled = false;

    const startScanner = async () => {
      setStarting(true);
      setScannerError("");
      lockedRef.current = false;
      stoppedRef.current = false;

      try {
        if (
          !window.isSecureContext &&
          window.location.hostname !== "localhost" &&
          window.location.hostname !== "127.0.0.1"
        ) {
          throw new Error(t("orders.err_https", "Camera access requires HTTPS or localhost."));
        }

        const element = document.getElementById(scannerId);
        if (!element) throw new Error(t("orders.err_container", "Scanner container not ready."));
        if (scannerRef.current || startedRef.current) return;

        try {
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw new Error(t("orders.err_no_camera", "No camera found on this device."));
          }
        } catch (e) {
          // ignore
        }

        const scanner = new Html5Qrcode(scannerId);
        scannerRef.current = scanner;

        let cameraId: string | null = null;
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (cameras && cameras.length > 0) {
            const rearCamera = cameras.find((camera) => {
              const label = camera.label.toLowerCase();
              return (
                label.includes("back") ||
                label.includes("rear") ||
                label.includes("environment")
              );
            });
            cameraId = rearCamera?.id || cameras[0].id;
          }
        } catch {
          cameraId = null;
        }

        if (cancelled) return;

        const config = {
          fps: 10,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
        };

        const onScanSuccess = async (decodedText: string) => {
          if (lockedRef.current || cancelled) return;
          lockedRef.current = true;
          const verified = await onVerified(order, decodedText);
          if (!verified) lockedRef.current = false;
        };

        const onScanFailure = () => { };

        if (cameraId) {
          await scanner.start(cameraId, config, onScanSuccess, onScanFailure);
        } else {
          await scanner.start(
            { facingMode: "environment" },
            config,
            onScanSuccess,
            onScanFailure
          );
        }

        if (!cancelled) {
          startedRef.current = true;
          setStarting(false);
        }
      } catch (e: any) {
        if (cancelled) return;
        setStarting(false);
        setScannerError(e?.message || t("orders.err_start", "Could not start the camera."));
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      const scanner = scannerRef.current;
      scannerRef.current = null;
      startedRef.current = false;

      if (scanner && !stoppedRef.current) {
        stoppedRef.current = true;
        Promise.resolve()
          .then(() => scanner.stop())
          .then(() => scanner.clear())
          .catch(() => { });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id, scannerId]);

  const close = () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    startedRef.current = false;

    if (scanner && !stoppedRef.current) {
      stoppedRef.current = true;
      Promise.resolve()
        .then(() => scanner.stop())
        .then(() => scanner.clear())
        .catch(() => { })
        .finally(() => onClose());
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <div className="bg-blue-100 dark:bg-blue-900/40 p-1.5 rounded-lg">
              <ScanLine className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                {isReplacement
                  ? t("orders.verify_repl_title", "Verify Replacement")
                  : t("orders.verify_pkg_title", "Verify Package")}
              </h3>
              <p className="text-[11px] text-gray-500">
                {t("orders.order_label", "Order")} #{order.id.slice(0, 8)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={verifying}
            aria-label={t("common.close", "Close")}
            className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4">
          <div className="relative w-full aspect-square max-h-[300px] overflow-hidden rounded-xl bg-black border border-gray-200 dark:border-gray-800 flex items-center justify-center">
            <div id={scannerId} className="w-full h-full [&>video]:object-cover [&>video]:w-full [&>video]:h-full" />

            {starting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white z-10">
                <Loader2 className="w-8 h-8 animate-spin mb-3 text-blue-500" />
                <p className="text-xs font-medium">
                  {t("orders.starting_camera", "Starting camera...")}
                </p>
              </div>
            )}
            {verifying && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white z-20">
                <Loader2 className="w-8 h-8 animate-spin mb-3 text-emerald-500" />
                <p className="text-xs font-medium">
                  {t("orders.verifying_pkg", "Verifying package...")}
                </p>
              </div>
            )}
          </div>

          {scannerError && (
            <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 px-3 py-2.5">
              <div className="flex gap-2.5">
                <Camera className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                    {t("orders.camera_err_title", "Camera could not start")}
                  </p>
                  <p className="text-[11px] text-red-600/90 dark:text-red-400/90 mt-0.5 leading-relaxed">
                    {scannerError}
                  </p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/20 px-3 py-2.5">
              <p className="text-xs font-semibold text-red-700 dark:text-red-400">
                {t("orders.verify_failed", "Verification failed")}
              </p>
              <p className="text-[11px] text-red-600/90 dark:text-red-400/90 mt-0.5">
                {error}
              </p>
            </div>
          )}

          <div className="mt-4 flex gap-3 items-start bg-gray-50 dark:bg-gray-800/50 rounded-xl p-3 border border-gray-100 dark:border-gray-800">
            <div className="bg-white dark:bg-gray-800 p-1.5 rounded-md shadow-sm border border-gray-200 dark:border-gray-700 shrink-0">
              <QrCode className="w-4 h-4 text-gray-500" />
            </div>
            <div>
              <p className="text-[13px] font-semibold text-gray-800 dark:text-gray-200">
                {t("orders.scan_pkg_code", "Scan the package code")}
              </p>
              <p className="text-[11px] text-gray-500 leading-relaxed mt-0.5">
                {isReplacement
                  ? t("orders.scan_repl_instr", "Point your camera at the QR code printed on the replacement package.")
                  : t("orders.scan_pkg_instr", "Point your camera at the QR code or barcode printed on the package.")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Notice({
  color,
  icon,
  children,
}: {
  color: "blue" | "amber" | "emerald" | "gray";
  icon?: ReactNode;
  children: ReactNode;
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
      className={`flex items-start gap-2 text-[11px] px-3 py-2 rounded-lg border ${styles[color]}`}
    >
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="leading-snug">{children}</div>
    </div>
  );
}

function StatusPill({ status, label }: { status: string; label: string }) {
  const colors: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
    paid: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
    processing: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
    shipped: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300",
    delivered: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
    canceled: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
    refund_requested: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
    refund_approved: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
    returning_to_store: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300",
    returned_to_store: "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300",
    refunded: "bg-gray-200 text-gray-800 dark:bg-gray-800 dark:text-gray-300",
    replacement_ready: "bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/30 dark:text-fuchsia-300",
  };
  return (
    <span
      className={
        "text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wide whitespace-nowrap shadow-sm " +
        (colors[status] || "bg-gray-100 text-gray-800")
      }
    >
      {label}
    </span>
  );
}

function RefundStatus({
  refund,
  onRefresh,
  onOpenChat,
}: {
  refund: Refund;
  onRefresh: () => void;
  onOpenChat: (id: number) => void;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);

  const handleConfirmRefund = async () => {
    if (
      !confirm(
        t(
          "orders.confirm_receipt_msg",
          "Have you received the money in your bank/telebirr?"
        )
      )
    )
      return;
    setConfirming(true);
    try {
      await api.post(`/store/refunds/${refund.id}/confirm-receipt/`, {
        action: "confirm_refund",
      });
      onRefresh();
    } catch (e: any) {
      alert(
        e.response?.data?.error ||
        t("orders.err_confirm_refund", "Failed to confirm refund.")
      );
    } finally {
      setConfirming(false);
    }
  };

  const isMoney = refund.resolution_type === "refund_amount";
  const isActuallyPaid = isMoney
    ? refund.status === "paid"
    : refund.customer_confirmed_replacement;

  return (
    <div className="space-y-3">
      {/* Payment proof from manager — visible to customer when money refund is paid */}
      {isMoney && refund.status === "paid" && (refund.payment_reference || refund.payment_proof) && (
        <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 p-3 space-y-2">
          <p className="text-xs font-semibold text-blue-900 dark:text-blue-300">
            {t("orders.payment_details", "Payment Details")}
          </p>

          {refund.payment_reference && (
            <p className="text-xs text-blue-800 dark:text-blue-200">
              <b>{t("orders.payment_reference", "Reference")}:</b>{" "}
              <span className="font-mono">{refund.payment_reference}</span>
            </p>
          )}

          {refund.payment_proof && (
            <div>
              <p className="text-[11px] text-blue-800 dark:text-blue-200 mb-1">
                {t("orders.payment_proof", "Payment Screenshot")}
              </p>
              <a
                href={refund.payment_proof}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block"
              >
                <img
                  src={refund.payment_proof}
                  alt={t("orders.payment_proof", "Payment Screenshot")}
                  className="w-40 h-40 object-cover rounded-lg border border-blue-200 dark:border-blue-800 hover:opacity-80 transition-opacity"
                />
              </a>
            </div>
          )}
        </div>
      )}

      {isMoney && isActuallyPaid && !refund.customer_confirmed && (
        <div className="rounded-lg bg-green-50 p-3 border border-green-200 dark:bg-green-950/30 dark:border-green-900/50">
          <p className="text-xs text-green-800 dark:text-green-300 font-medium mb-2">
            {t(
              "orders.manager_sent_refund",
              "Manager sent the refund. Please confirm receipt."
            )}
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleConfirmRefund}
              disabled={confirming}
              className="flex-1 bg-green-600 text-white py-1.5 rounded-md hover:bg-green-700 font-medium text-xs disabled:opacity-50"
            >
              {t("orders.confirm_received_money", "I Have Received the Money")}
            </button>
            {refund.has_chat && (
              <button
                onClick={() => onOpenChat(refund.id)}
                className="flex-1 bg-white text-green-700 border border-green-200 py-1.5 rounded-md hover:bg-green-50 font-medium text-xs flex justify-center items-center gap-1 dark:bg-transparent dark:border-green-800 dark:text-green-400"
              >
                <MessageSquare size={12} />{" "}
                {t("orders.issue_chat", "Issue? Chat")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}