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

const HISTORY_STATUSES = [
  "delivered",
  "refunded",
  "canceled",
];

const DELETABLE_STATUSES = [
  "delivered",
  "refunded",
  "canceled",
  "pending",
];

const SCANNABLE_STATUSES = [
  "shipped",
];

export default function MyOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const [showHistory, setShowHistory] = useState(false);

  const [refundOrder, setRefundOrder] =
    useState<Order | null>(null);

  const [refundReasonType, setRefundReasonType] =
    useState("");

  const [refundResolutionType, setRefundResolutionType] =
    useState("refund_amount");

  const [refundReason, setRefundReason] =
    useState("");

  const [refundFile, setRefundFile] =
    useState<File | null>(null);

  const [refundErr, setRefundErr] =
    useState("");

  const [refundLoading, setRefundLoading] =
    useState(false);

  const [chatRefundId, setChatRefundId] =
    useState<number | null>(null);

  // ----------------------------------------------------------
  // DELETE / HIDE
  // ----------------------------------------------------------

  const [deletingId, setDeletingId] =
    useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] =
    useState<Order | null>(null);

  const [deleteInput, setDeleteInput] =
    useState("");

  const [deleteErr, setDeleteErr] =
    useState("");

  const [unreadCount, setUnreadCount] =
    useState(0);

  // ----------------------------------------------------------
  // DELIVERY QR / BARCODE VERIFICATION
  // ----------------------------------------------------------

  const [scanOrder, setScanOrder] =
    useState<Order | null>(null);

  const [verifiedDeliveryOrders, setVerifiedDeliveryOrders] =
    useState<Set<string>>(new Set());

  const [scanVerifying, setScanVerifying] =
    useState(false);

  const [scanError, setScanError] =
    useState("");

  const load = () => {
    setLoading(true);
    setErr("");

    api
      .get("/store/orders/my/")
      .then(({ data }) => {
        setOrders(data);
      })
      .catch((e: any) =>
        setErr(
          e.response?.data?.error ||
          t("common.could_not_load_orders")
        )
      )
      .finally(() => setLoading(false));
  };

  const loadUnreadCount = () => {
    api
      .get("/store/chats/unread-count/")
      .then(({ data }) =>
        setUnreadCount(data.unread_count)
      )
      .catch(() => { });
  };

  useEffect(() => {
    load();
    loadUnreadCount();

    const interval = setInterval(
      loadUnreadCount,
      10000
    );

    return () => clearInterval(interval);
  }, []);

  // ----------------------------------------------------------
  // DELIVERY SCAN
  // ----------------------------------------------------------

  const openDeliveryScanner = (order: Order) => {
    setScanError("");
    setScanVerifying(false);
    setScanOrder(order);
  };

  const closeDeliveryScanner = () => {
    if (scanVerifying) {
      return;
    }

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
      setScanError("No package code detected.");
      return false;
    }

    if (scanned !== expected) {
      setScanError(
        "This package does not belong to this order."
      );
      return false;
    }

    setScanVerifying(true);
    setScanError("");

    try {
      const response = await api.post(
        "/store/orders/verify-delivery-scan/",
        {
          order_id: order.id,
          scanned_code: scannedValue.trim(),
        }
      );

      if (response.data.verified) {
        setVerifiedDeliveryOrders((prev) => {
          const next = new Set(prev);
          next.add(order.id);
          return next;
        });

        setScanError("");
        setScanOrder(null);

        return true;
      }

      setScanError("Package verification failed.");
      return false;
    } catch (error: any) {
      setScanError(
        error.response?.data?.error ||
        "Package verification failed."
      );

      return false;
    } finally {
      setScanVerifying(false);
    }
  };
  // ----------------------------------------------------------
  // DELIVERY CONFIRMATION
  // ----------------------------------------------------------

  const confirmDelivery = async (
    order: Order,
    when: string,
    condition: string
  ) => {
    if (!verifiedDeliveryOrders.has(order.id)) {
      alert(
        "Please scan and verify the package before confirming receipt."
      );
      return;
    }

    if (!confirm(t("common.confirm_received"))) {
      return;
    }

    try {
      await api.post(
        `/store/orders/${order.id}/confirm-delivery/`,
        {
          when,
          delivery_condition: condition,
        }
      );

      setVerifiedDeliveryOrders((prev) => {
        const next = new Set(prev);
        next.delete(order.id);
        return next;
      });

      load();
    } catch (e: any) {
      alert(
        e.response?.data?.error ||
        t("common.could_not_confirm_delivery")
      );
    }
  };

  // ----------------------------------------------------------
  // DELETE / HIDE
  // ----------------------------------------------------------

  const requestDelete = (order: Order) => {
    if (
      !DELETABLE_STATUSES.includes(
        order.status
      )
    ) {
      return;
    }

    setDeleteTarget(order);
    setDeleteInput("");
    setDeleteErr("");
  };

  const executeDelete = async (id: string) => {
    setDeletingId(id);

    try {
      await api.delete(`/store/orders/${id}/`);

      /*
       * This only removes the order from the customer's
       * visible list.
       *
       * The backend must perform a customer-side
       * soft delete/hide, not delete the actual
       * order record from the database.
       */
      setOrders((prev) =>
        prev.filter((o) => o.id !== id)
      );

      setDeleteTarget(null);
      setDeleteInput("");
      setDeleteErr("");
    } catch (e: any) {
      setDeleteErr(
        e.response?.data?.error ||
        t("common.could_not_delete")
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmTypingDelete = () => {
    if (!deleteTarget) {
      return;
    }

    if (
      deleteInput.trim() !==
      "I am sure to delete"
    ) {
      setDeleteErr(
        "The sentence does not match exactly."
      );
      return;
    }

    executeDelete(deleteTarget.id);
  };

  // ----------------------------------------------------------
  // REFUND
  // ----------------------------------------------------------

  const submitRefund = async (
    e: FormEvent
  ) => {
    e.preventDefault();

    if (!refundOrder) {
      return;
    }

    if (!refundReasonType) {
      setRefundErr(
        t("common.please_select_reason")
      );
      return;
    }

    setRefundErr("");
    setRefundLoading(true);

    try {
      const fd = new FormData();

      fd.append(
        "reason_type",
        refundReasonType
      );

      fd.append(
        "resolution_type",
        refundResolutionType
      );

      fd.append("reason", refundReason);

      if (refundFile) {
        fd.append(
          "proof_image",
          refundFile
        );
      }

      await api.post(
        `/store/orders/${refundOrder.id}/refund/`,
        fd,
        {
          headers: {
            "Content-Type":
              "multipart/form-data",
          },
        }
      );

      const orderId = refundOrder.id;

      setRefundOrder(null);
      setRefundReasonType("");
      setRefundResolutionType(
        "refund_amount"
      );
      setRefundReason("");
      setRefundFile(null);

      await load();

      const refreshed = await api.get(
        "/store/orders/my/"
      );

      const updated = refreshed.data.find(
        (o: Order) => o.id === orderId
      );

      if (updated?.refund?.has_chat) {
        setChatRefundId(
          updated.refund.id
        );
      }
    } catch (e: any) {
      const d = e.response?.data;

      setRefundErr(
        (typeof d === "object" &&
          d?.error) ||
        (typeof d === "string" &&
          d) ||
        t(
          "common.could_not_submit_refund"
        )
      );
    } finally {
      setRefundLoading(false);
    }
  };

  const openRefund = (o: Order) => {
    setRefundOrder(o);
    setRefundReasonType("");
    setRefundResolutionType(
      "refund_amount"
    );
    setRefundReason("");
    setRefundFile(null);
    setRefundErr("");
  };

  const closeRefund = () => {
    if (refundLoading) {
      return;
    }

    setRefundOrder(null);
  };

  // ----------------------------------------------------------
  // ORDER FILTERING
  // ----------------------------------------------------------

  const activeOrders = orders.filter(
    (o) =>
      !HISTORY_STATUSES.includes(
        o.status
      )
  );

  const historyOrders = orders.filter(
    (o) =>
      HISTORY_STATUSES.includes(
        o.status
      )
  );

  const visibleOrders = showHistory
    ? historyOrders
    : activeOrders;

  return (
    <div className="w-full">
      {/* ---------------------------------------------------- */}
      {/* HEADER */}
      {/* ---------------------------------------------------- */}

      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h3 className="text-lg font-bold">
          {t("orders.title")}
        </h3>

        <button
          onClick={() =>
            setShowHistory((v) => !v)
          }
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${showHistory
            ? "bg-blue-600 text-white border-blue-600 hover:bg-blue-700"
            : "bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
            }`}
        >
          {showHistory ? (
            <>
              <List className="w-3.5 h-3.5" />
              {t("orders.active")}
            </>
          ) : (
            <>
              <History className="w-3.5 h-3.5" />
              {t("orders.history")}
            </>
          )}
        </button>
      </div>

      {/* ---------------------------------------------------- */}
      {/* ERROR */}
      {/* ---------------------------------------------------- */}

      {err && (
        <p className="text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1 mb-2">
          {err}
        </p>
      )}

      {/* ---------------------------------------------------- */}
      {/* LOADING / EMPTY */}
      {/* ---------------------------------------------------- */}

      {loading ? (
        <p className="text-gray-500 text-sm">
          {t("orders.loading")}
        </p>
      ) : visibleOrders.length === 0 ? (
        <div className="text-center py-10 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
          <p className="text-gray-500 text-sm">
            {showHistory
              ? t("orders.no_history")
              : t("orders.no_active")}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleOrders.map((o) => {
            const scanVerified =
              verifiedDeliveryOrders.has(
                o.id
              );

            const canScan =
              SCANNABLE_STATUSES.includes(
                o.status
              ) &&
              !o.confirmed_by_customer;

            return (
              <div
                key={o.id}
                className={`border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900 transition-opacity ${deletingId === o.id
                  ? "opacity-40 pointer-events-none"
                  : ""
                  }`}
              >
                {/* ------------------------------------------ */}
                {/* ORDER HEADER */}
                {/* ------------------------------------------ */}

                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm flex items-center gap-1.5">
                      <ReceiptText className="w-3.5 h-3.5 text-gray-400 shrink-0" />

                      {t("orders.order")} #
                      {o.id.slice(0, 8)}
                    </p>

                    <p className="text-[11px] text-gray-500 truncate">
                      {new Date(
                        o.created_at
                      ).toLocaleString()}
                    </p>
                  </div>

                  <StatusPill
                    status={o.status}
                    label={
                      o.status_display
                    }
                  />
                </div>

                {/* ------------------------------------------ */}
                {/* ITEMS */}
                {/* ------------------------------------------ */}

                <div className="space-y-0.5 mb-2 text-xs">
                  {o.items.map((it) => (
                    <div
                      key={it.id}
                      className="flex justify-between gap-2"
                    >
                      <span className="truncate">
                        {it.product_name} ×{" "}
                        {it.quantity}
                      </span>

                      <span className="text-gray-500 shrink-0">
                        {it.subtotal}{" "}
                        {t("common.etb")}
                      </span>
                    </div>
                  ))}
                </div>

                {/* ------------------------------------------ */}
                {/* TOTAL */}
                {/* ------------------------------------------ */}

                <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-gray-800 text-sm">
                  <span className="text-gray-500 text-xs">
                    {t("orders.total")}
                  </span>

                  <div className="flex items-center gap-3">
                    <span className="font-bold">
                      {o.total_amount}{" "}
                      {t("common.etb")}
                    </span>

                    <button
                      onClick={() =>
                        navigate(
                          `/orders/${o.id}/receipt`
                        )
                      }
                      className="text-xs text-blue-600 hover:underline flex items-center gap-1 font-medium"
                    >
                      <FileText className="w-3.5 h-3.5" />

                      {t("orders.receipt")}
                    </button>
                  </div>
                </div>

                {/* ------------------------------------------ */}
                {/* NOTICES */}
                {/* ------------------------------------------ */}

                <div className="mt-2 space-y-1.5">
                  {o.status ===
                    "paid" && (
                      <Notice color="blue">
                        {t(
                          "orders.payment_received"
                        )}
                      </Notice>
                    )}

                  {/* ---------------------------------------- */}
                  {/* SCAN PACKAGE */}
                  {/* ---------------------------------------- */}

                  {canScan &&
                    !scanVerified && (
                      <div className="border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 rounded px-2 py-2">
                        <div className="flex items-start gap-2">
                          <QrCode className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />

                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-blue-800 dark:text-blue-300">
                              Verify your package
                            </p>

                            <p className="text-[10px] text-blue-700 dark:text-blue-400 mt-0.5">
                              Scan the QR code or barcode printed on your package before confirming that you received the order.
                            </p>

                            <button
                              type="button"
                              onClick={() =>
                                openDeliveryScanner(
                                  o
                                )
                              }
                              className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium"
                            >
                              <ScanLine className="w-3.5 h-3.5" />
                              Scan Package
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                  {/* ---------------------------------------- */}
                  {/* VERIFIED */}
                  {/* ---------------------------------------- */}

                  {scanVerified && (
                    <Notice
                      color="emerald"
                      icon={
                        <CheckCircle2 className="w-3 h-3" />
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          Package verified successfully. You can now confirm receipt.
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            openDeliveryScanner(
                              o
                            )
                          }
                          className="text-[10px] underline whitespace-nowrap"
                        >
                          Scan again
                        </button>
                      </div>
                    </Notice>
                  )}

                  {/* ---------------------------------------- */}
                  {/* DELIVERY CONFIRMATION */}
                  {/* ---------------------------------------- */}

                  {SCANNABLE_STATUSES.includes(
                    o.status
                  ) &&
                    !o.confirmed_by_customer &&
                    scanVerified && (
                      <DeliveryConfirmForm
                        order={o}
                        onConfirm={
                          confirmDelivery
                        }
                      />
                    )}

                  {/* ---------------------------------------- */}
                  {/* DAMAGE NOTICE */}
                  {/* ---------------------------------------- */}

                  {o.confirmed_by_customer &&
                    o.delivery_condition ===
                    "damaged" && (
                      <Notice color="amber">
                        {t(
                          "orders.damage_notice"
                        )}
                      </Notice>
                    )}

                  {/* ---------------------------------------- */}
                  {/* WARRANTY */}
                  {/* ---------------------------------------- */}

                  {o.confirmed_by_customer &&
                    o.warranty_expires_at && (
                      <Notice
                        color={
                          o.warranty_active
                            ? "emerald"
                            : "gray"
                        }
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
                            {t(
                              "orders.warranty_active"
                            )}{" "}
                            <b>
                              {new Date(
                                o.warranty_expires_at
                              ).toLocaleString()}
                            </b>
                          </>
                        ) : (
                          <>
                            {t(
                              "orders.warranty_expired"
                            )}{" "}
                            {new Date(
                              o.warranty_expires_at
                            ).toLocaleDateString()}
                          </>
                        )}
                      </Notice>
                    )}
                </div>

                {/* ------------------------------------------ */}
                {/* ACTIONS */}
                {/* ------------------------------------------ */}

                <div className="flex justify-end items-center gap-3 flex-wrap mt-2 text-xs">
                  {/* NO CANCEL BUTTON */}

                  {o.status ===
                    "delivered" &&
                    !o.refund &&
                    o.warranty_active && (
                      <button
                        onClick={() =>
                          openRefund(o)
                        }
                        className="text-blue-600 hover:underline font-medium flex items-center gap-1"
                      >
                        <Truck className="w-3 h-3" />

                        {t(
                          "orders.request_refund"
                        )}
                      </button>
                    )}

                  {o.refund &&
                    o.refund.has_chat && (
                      <button
                        onClick={() =>
                          setChatRefundId(
                            o.refund!.id
                          )
                        }
                        className={`font-medium flex items-center gap-1 hover:underline ${o.refund
                          .chat_status ===
                          "queued"
                          ? "text-amber-600"
                          : "text-blue-600"
                          }`}
                      >
                        <MessageSquare className="w-3 h-3" />

                        {o.refund
                          .chat_status ===
                          "queued"
                          ? t(
                            "orders.waiting_manager"
                          )
                          : t(
                            "orders.open_chat"
                          )}

                        {unreadCount >
                          0 &&
                          o.refund
                            .chat_status ===
                          "active" && (
                            <span className="bg-red-500 text-white text-[9px] px-1.5 rounded-full ml-1 animate-pulse">
                              {unreadCount}
                            </span>
                          )}
                      </button>
                    )}

                  {/* DELETE/HIDE ONLY FOR TERMINAL ORDERS */}

                  {DELETABLE_STATUSES.includes(
                    o.status
                  ) && (
                      <button
                        onClick={() =>
                          requestDelete(o)
                        }
                        disabled={
                          deletingId ===
                          o.id
                        }
                        className="text-red-600 hover:underline font-medium flex items-center gap-1 disabled:opacity-50 ml-auto"
                      >
                        <Trash2 className="w-3 h-3" />

                        {deletingId ===
                          o.id
                          ? "…"
                          : t(
                            "orders.delete"
                          )}
                      </button>
                    )}
                </div>

                {/* ------------------------------------------ */}
                {/* REFUND STATUS */}
                {/* ------------------------------------------ */}

                {o.refund && (
                  <RefundStatus
                    refund={o.refund}
                    onRefresh={() => {
                      load();
                      loadUnreadCount();
                    }}
                    onOpenChat={(id) =>
                      setChatRefundId(id)
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ==================================================== */}
      {/* QR / BARCODE SCANNER MODAL */}
      {/* ==================================================== */}

      {scanOrder && (
        <DeliveryScannerModal
          order={scanOrder}
          error={scanError}
          verifying={scanVerifying}
          onClose={
            closeDeliveryScanner
          }
          onVerified={
            verifyScannedOrder
          }
        />
      )}

      {/* ==================================================== */}
      {/* DELETE / HIDE CONFIRMATION */}
      {/* ==================================================== */}

      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-900 rounded-xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center gap-3 mb-4 text-red-600">
              <AlertTriangle className="w-6 h-6" />

              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Hide Order
              </h3>
            </div>

            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              You are about to remove Order{" "}
              <b>
                #
                {deleteTarget.id.slice(
                  0,
                  8
                )}
              </b>{" "}
              from your order page.

              <br />
            </p>

            <p className="text-sm text-gray-700 dark:text-gray-300 mb-2 font-medium">
              To confirm, please type the
              following sentence exactly:
            </p>

            <code className="block bg-gray-100 dark:bg-gray-800 p-2 rounded text-xs text-red-600 dark:text-red-400 font-mono mb-3 select-all">
              I am sure to delete
            </code>

            <input
              type="text"
              value={deleteInput}
              onChange={(e) =>
                setDeleteInput(
                  e.target.value
                )
              }
              placeholder="Type the sentence here..."
              className="w-full border border-gray-300 dark:border-gray-700 rounded p-2 text-sm mb-2 outline-none focus:ring-2 focus:ring-red-500 bg-white dark:bg-gray-800"
            />

            {deleteErr && (
              <p className="text-red-500 text-xs mb-3">
                {deleteErr}
              </p>
            )}

            <div className="flex gap-2 justify-end mt-4">
              <button
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteInput("");
                  setDeleteErr("");
                }}
                className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
              >
                Cancel
              </button>

              <button
                onClick={
                  handleConfirmTypingDelete
                }
                disabled={!deleteInput}
                className="px-4 py-2 text-sm text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded font-medium"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* REFUND MODAL */}
      {/* ==================================================== */}

      {refundOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg w-full max-w-md p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-blue-600" />

                <h5 className="text-base font-bold">
                  {t(
                    "orders.request_refund_title"
                  )}
                </h5>
              </div>

              <button
                onClick={closeRefund}
                className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-500 mb-3">
              {t("orders.order")} #
              {refundOrder.id.slice(
                0,
                8
              )}{" "}
              ·{" "}
              <span className="font-semibold text-gray-800 dark:text-gray-100">
                {refundOrder.total_amount}{" "}
                {t("common.etb")}
              </span>
            </p>

            {refundErr && (
              <p className="text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1 mb-3">
                {refundErr}
              </p>
            )}

            <form
              onSubmit={submitRefund}
              className="space-y-3"
            >
              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t(
                    "orders.reason"
                  )}
                </span>

                <select
                  required
                  value={
                    refundReasonType
                  }
                  onChange={(e) =>
                    setRefundReasonType(
                      e.target.value
                    )
                  }
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="">
                    {t(
                      "orders.select_reason"
                    )}
                  </option>

                  <option value="unfunctional">
                    {t(
                      "orders.unfunctional"
                    )}
                  </option>

                  <option value="wrong_item">
                    {t(
                      "orders.wrong_item"
                    )}
                  </option>

                  <option value="damaged">
                    {t(
                      "orders.damaged"
                    )}
                  </option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t(
                    "orders.customer_refund"
                  )}
                </span>

                <select
                  required
                  value={
                    refundResolutionType
                  }
                  onChange={(e) =>
                    setRefundResolutionType(
                      e.target.value
                    )
                  }
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="refund_amount">
                    {t(
                      "orders.many_refund"
                    )}
                  </option>

                  <option value="replacement">
                    {t(
                      "orders.swap_product"
                    )}
                  </option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t(
                    "orders.describe_issue"
                  )}
                </span>

                <textarea
                  required
                  rows={3}
                  value={refundReason}
                  onChange={(e) =>
                    setRefundReason(
                      e.target.value
                    )
                  }
                  placeholder={t(
                    "orders.describe_placeholder"
                  )}
                  className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-2.5 py-1.5 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none resize-none"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {t("orders.proof")}
                </span>

                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) =>
                    setRefundFile(
                      e.target.files?.[0] ||
                      null
                    )
                  }
                  className="mt-1 w-full text-[11px] text-gray-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </label>

              <p className="text-[10px] text-gray-500">
                {t(
                  "orders.chat_note"
                )}
              </p>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeRefund}
                  disabled={
                    refundLoading
                  }
                  className="flex-1 border border-gray-300 dark:border-gray-700 py-1.5 rounded text-sm hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
                >
                  {t(
                    "orders.cancel"
                  )}
                </button>

                <button
                  type="submit"
                  disabled={
                    refundLoading
                  }
                  className="flex-1 bg-blue-600 text-white py-1.5 rounded text-sm hover:bg-blue-700 disabled:opacity-50"
                >
                  {refundLoading
                    ? t(
                      "orders.submitting"
                    )
                    : t(
                      "orders.submit"
                    )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* REFUND CHAT */}
      {/* ==================================================== */}

      {chatRefundId !== null && (
        <RefundChat
          refundId={
            chatRefundId
          }
          onClose={() => {
            setChatRefundId(null);
            loadUnreadCount();
          }}
        />
      )}
    </div>
  );
}

/* ========================================================== */
/* DELIVERY SCANNER MODAL                                     */
/* ========================================================== */

function DeliveryScannerModal({
  order,
  error,
  verifying,
  onClose,
  onVerified,
}: {
  order: Order;
  error: string;
  verifying: boolean;
  onClose: () => void;
  onVerified: (
    order: Order,
    scannedValue: string
  ) => Promise<boolean>;
}) {
  const [scannerError, setScannerError] =
    useState("");

  const [starting, setStarting] =
    useState(true);

  const scannerRef =
    useRef<Html5Qrcode | null>(null);

  const startedRef =
    useRef(false);

  const lockedRef =
    useRef(false);

  const scannerId =
    "customer-delivery-qr-reader";

  useEffect(() => {
    let cancelled = false;

    const startScanner = async () => {
      setStarting(true);
      setScannerError("");
      lockedRef.current = false;

      try {
        if (
          !window.isSecureContext &&
          window.location.hostname !==
          "localhost" &&
          window.location.hostname !==
          "127.0.0.1"
        ) {
          throw new Error(
            "Camera access requires HTTPS or localhost."
          );
        }

        const element =
          document.getElementById(
            scannerId
          );

        if (!element) {
          throw new Error(
            "Scanner element was not found."
          );
        }

        if (
          scannerRef.current ||
          startedRef.current
        ) {
          return;
        }

        const scanner =
          new Html5Qrcode(
            scannerId
          );

        scannerRef.current =
          scanner;

        let cameraId:
          | string
          | null = null;

        try {
          const cameras =
            await Html5Qrcode.getCameras();

          if (
            cameras &&
            cameras.length > 0
          ) {
            const rearCamera =
              cameras.find((camera) => {
                const label =
                  camera.label.toLowerCase();

                return (
                  label.includes(
                    "back"
                  ) ||
                  label.includes(
                    "rear"
                  ) ||
                  label.includes(
                    "environment"
                  )
                );
              });

            cameraId =
              rearCamera?.id ||
              cameras[0].id;
          }
        } catch {
          cameraId = null;
        }

        if (cancelled) {
          return;
        }

        const config = {
          fps: 10,
          qrbox: {
            width: 220,
            height: 220,
          },
          aspectRatio: 1,
          rememberLastUsedCamera: true,
        };

        const onScanSuccess = async (
          decodedText: string
        ) => {
          if (lockedRef.current || cancelled) {
            return;
          }

          lockedRef.current = true;

          const verified = await onVerified(
            order,
            decodedText
          );

          if (!verified) {
            lockedRef.current = false;
          }
        };
        const onScanFailure = () => {
          /*
           * html5-qrcode calls this continuously
           * when no code is detected.
           *
           * Do not display an error here.
           */
        };

        if (cameraId) {
          await scanner.start(
            cameraId,
            config,
            onScanSuccess,
            onScanFailure
          );
        } else {
          await scanner.start(
            {
              facingMode:
                "environment",
            },
            config,
            onScanSuccess,
            onScanFailure
          );
        }

        if (
          !cancelled
        ) {
          startedRef.current =
            true;

          setStarting(false);
        }
      } catch (e: any) {
        if (cancelled) {
          return;
        }

        setStarting(false);

        setScannerError(
          e?.message ||
          "Could not start the camera."
        );
      }
    };

    startScanner();

    return () => {
      cancelled = true;

      const scanner =
        scannerRef.current;

      scannerRef.current =
        null;

      startedRef.current =
        false;

      if (scanner) {
        scanner
          .stop()
          .catch(() => { })
          .finally(() => {
            try {
              scanner.clear();
            } catch {
              // Already cleared.
            }
          });
      }
    };
  }, [order.id]);

  const close = () => {
    const scanner =
      scannerRef.current;

    scannerRef.current = null;
    startedRef.current = false;

    if (scanner) {
      scanner
        .stop()
        .catch(() => { })
        .finally(() => {
          try {
            scanner.clear();
          } catch {
            // Already cleared.
          }

          onClose();
        });
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
        {/* Header */}

        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-blue-600" />

            <div>
              <h3 className="text-sm font-bold">
                Verify Package
              </h3>

              <p className="text-[10px] text-gray-500">
                Order #
                {order.id.slice(
                  0,
                  8
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={close}
            disabled={verifying}
            className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scanner */}

        <div className="p-4">
          <div className="relative w-full overflow-hidden rounded-lg bg-black">
            <div
              id={scannerId}
              className="w-full min-h-[280px]"
            />

            {starting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white">
                <Loader2 className="w-7 h-7 animate-spin mb-2" />

                <p className="text-xs">
                  Starting camera...
                </p>
              </div>
            )}

            {verifying && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-white">
                <Loader2 className="w-8 h-8 animate-spin mb-2" />

                <p className="text-xs font-medium">
                  Verifying package...
                </p>
              </div>
            )}
          </div>

          {/* Camera error */}

          {scannerError && (
            <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2">
              <div className="flex gap-2">
                <Camera className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />

                <div>
                  <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                    Camera could not start
                  </p>

                  <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">
                    {scannerError}
                  </p>

                  <p className="text-[10px] text-red-600 dark:text-red-400 mt-1">
                    Allow camera permission and make sure the site is running on HTTPS or localhost.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Verification error */}

          {error && (
            <div className="mt-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2">
              <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                Verification failed
              </p>

              <p className="text-[10px] text-red-600 dark:text-red-400 mt-0.5">
                {error}
              </p>
            </div>
          )}

          {/* Instructions */}

          <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 px-3 py-2">
            <div className="flex gap-2">
              <QrCode className="w-4 h-4 text-gray-500 shrink-0 mt-0.5" />

              <div>
                <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  Scan the package code
                </p>

                <p className="text-[10px] text-gray-500 mt-0.5">
                  Point your camera at the QR code or barcode printed on the package.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={close}
            disabled={verifying}
            className="w-full mt-3 px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-lg text-xs font-medium hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/* ========================================================== */
/* NOTICE                                                      */
/* ========================================================== */

function Notice({
  color,
  icon,
  children,
}: {
  color:
  | "blue"
  | "amber"
  | "emerald"
  | "gray";
  icon?: ReactNode;
  children: ReactNode;
}) {
  const styles: Record<
    string,
    string
  > = {
    blue:
      "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-300",

    amber:
      "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300",

    emerald:
      "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300",

    gray:
      "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400",
  };

  return (
    <div
      className={`flex items-start gap-1.5 text-[11px] px-2 py-1.5 rounded border ${styles[color]}`}
    >
      {icon && (
        <span className="mt-0.5 shrink-0">
          {icon}
        </span>
      )}

      <div className="leading-snug">
        {children}
      </div>
    </div>
  );
}

/* ========================================================== */
/* DELIVERY CONFIRMATION FORM                                  */
/* ========================================================== */

function DeliveryConfirmForm({
  order,
  onConfirm,
}: {
  order: Order;
  onConfirm: (
    o: Order,
    when: string,
    condition: string
  ) => void;
}) {
  const { t } =
    useTranslation();

  const [when, setWhen] =
    useState<
      "" | "now" | "1h" | "24h"
    >("");

  const [condition, setCondition] =
    useState<
      "ok" | "damaged"
    >("ok");

  const computeWhen = (
    key:
      | "now"
      | "1h"
      | "24h"
  ): string => {
    const now =
      Date.now();

    if (
      key === "now"
    ) {
      return new Date(
        now
      ).toISOString();
    }

    if (
      key === "1h"
    ) {
      return new Date(
        now -
        3600_000
      ).toISOString();
    }

    return new Date(
      now -
      86400_000
    ).toISOString();
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 rounded px-2 py-1.5">
      <span className="font-medium text-gray-600 dark:text-gray-400">
        {t(
          "orders.confirm_delivery"
        )}
        :
      </span>

      <select
        value={condition}
        onChange={(e) =>
          setCondition(
            e.target
              .value as
            | "ok"
            | "damaged"
          )
        }
        className="border rounded px-1.5 py-0.5 text-[11px] bg-white dark:bg-gray-800 dark:border-gray-700"
      >
        <option value="ok">
          {t(
            "orders.good_condition"
          )}
        </option>

        <option value="damaged">
          {t(
            "orders.damaged"
          )}
        </option>
      </select>

      <select
        value={when}
        onChange={(e) =>
          setWhen(
            e.target
              .value as any
          )
        }
        className="border rounded px-1.5 py-0.5 text-[11px] bg-white dark:bg-gray-800 dark:border-gray-700"
      >
        <option value="">
          {t(
            "orders.select_time"
          )}
        </option>

        <option value="now">
          {t(
            "orders.now"
          )}
        </option>

        <option value="1h">
          {t(
            "orders.1h_ago"
          )}
        </option>

        <option value="24h">
          {t(
            "orders.24h_ago"
          )}
        </option>
      </select>

      <button
        type="button"
        onClick={() => {
          if (!when) {
            alert(
              t(
                "common.please_select_time"
              )
            );
            return;
          }

          onConfirm(
            order,
            computeWhen(
              when
            ),
            condition
          );
        }}
        className="px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 text-[11px]"
      >
        {t(
          "orders.confirm"
        )}
      </button>
    </div>
  );
}

/* ========================================================== */
/* STATUS PILL                                                  */
/* ========================================================== */

function StatusPill({
  status,
  label,
}: {
  status: string;
  label: string;
}) {
  const colors: Record<
    string,
    string
  > = {
    pending:
      "bg-yellow-100 text-yellow-800",

    paid:
      "bg-blue-100 text-blue-800",

    processing:
      "bg-purple-100 text-purple-800",

    shipped:
      "bg-indigo-100 text-indigo-800",

    delivered:
      "bg-green-100 text-green-800",

    canceled:
      "bg-red-100 text-red-800",

    refund_requested:
      "bg-orange-100 text-orange-800",

    refunded:
      "bg-gray-200 text-gray-800",
  };

  return (
    <span
      className={
        "text-[10px] px-2 py-0.5 rounded font-medium whitespace-nowrap " +
        (colors[
          status
        ] ||
          "bg-gray-100 text-gray-800")
      }
    >
      {label}
    </span>
  );
}

/* ========================================================== */
/* REFUND STATUS                                                */
/* ========================================================== */

function RefundStatus({
  refund,
  onRefresh,
  onOpenChat,
}: {
  refund: Refund;
  onRefresh: () => void;
  onOpenChat: (
    id: number
  ) => void;
}) {
  const { t } =
    useTranslation();

  const [confirming, setConfirming] =
    useState(false);

  const handleConfirmRefund =
    async () => {
      if (
        !confirm(
          "Have you received the money in your bank/telebirr?"
        )
      ) {
        return;
      }

      setConfirming(
        true
      );

      try {
        await api.post(
          `/store/refunds/${refund.id}/confirm-receipt/`,
          {
            action:
              "confirm_refund",
          }
        );

        onRefresh();
      } catch (e: any) {
        alert(
          e.response
            ?.data?.error ||
          "Failed to confirm refund."
        );
      } finally {
        setConfirming(
          false
        );
      }
    };

  const handleConfirmReplacement =
    async (
      condition:
        | "ok"
        | "damaged"
    ) => {
      setConfirming(
        true
      );

      try {
        await api.post(
          `/store/refunds/${refund.id}/confirm-receipt/`,
          {
            action:
              "confirm_replacement",
            condition,
          }
        );

        onRefresh();
      } catch (e: any) {
        alert(
          e.response
            ?.data?.error ||
          "Failed to confirm replacement."
        );
      } finally {
        setConfirming(
          false
        );
      }
    };

  const map = {
    requested: {
      icon: Clock,
      label: t(
        "orders.refund_requested"
      ),
      color:
        "bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-900 text-orange-800 dark:text-orange-300",
    },

    approved: {
      icon: AlertCircle,
      label: t(
        "orders.refund_approved"
      ),
      color:
        "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-300",
    },

    rejected: {
      icon: XCircle,
      label: t(
        "orders.refund_rejected"
      ),
      color:
        "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300",
    },

    paid: {
      icon: CheckCircle2,
      label: t(
        "orders.refund_paid"
      ),
      color:
        "bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-900 text-green-800 dark:text-green-300",
    },
  } as const;

  const cfg =
    map[refund.status];

  const Icon =
    cfg.icon;

  return (
    <div
      className={
        "mt-2 border rounded px-2 py-1.5 text-[11px] flex flex-col gap-1 " +
        cfg.color
      }
    >
      <div className="flex items-start gap-1.5">
        <Icon className="w-3 h-3 mt-0.5 shrink-0" />

        <div className="leading-snug">
          <p className="font-medium">
            {cfg.label} (
            {refund.resolution_type ===
              "replacement"
              ? "Replacement"
              : "Money"}
            )
          </p>

          <p className="opacity-80">
            <b>
              {t(
                "orders.reason_label"
              )}
              :
            </b>{" "}
            {refund.reason}
          </p>
        </div>
      </div>

      {refund.status ===
        "paid" && (
          <div className="mt-2 pt-2 border-t border-green-200 dark:border-green-800">
            {refund.resolution_type ===
              "refund_amount" && (
                <>
                  <p className="font-semibold text-green-800 dark:text-green-300 mb-1">
                    Manager sent the refund!
                  </p>

                  {refund.payment_reference && (
                    <p>
                      <b>
                        Ref:
                      </b>{" "}
                      {
                        refund.payment_reference
                      }
                    </p>
                  )}

                  {refund.payment_proof && (
                    <a
                      href={
                        refund.payment_proof
                      }
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 underline block mb-2 font-medium"
                    >
                      View Payment Screenshot
                    </a>
                  )}

                  {!refund.customer_confirmed ? (
                    <div className="mt-2 flex flex-col gap-2">
                      <p className="text-gray-600 dark:text-gray-400">
                        Confirm you received the money or chat if there's an issue:
                      </p>

                      <div className="flex gap-2">
                        <button
                          onClick={
                            handleConfirmRefund
                          }
                          disabled={
                            confirming
                          }
                          className="flex-1 bg-green-600 text-white py-1.5 rounded hover:bg-green-700 font-medium disabled:opacity-50"
                        >
                          I Have Received the Money
                        </button>

                        {refund.has_chat && (
                          <button
                            onClick={() =>
                              onOpenChat(
                                refund.id
                              )
                            }
                            className="flex-1 bg-blue-600 text-white py-1.5 rounded hover:bg-blue-700 font-medium flex items-center justify-center gap-1"
                          >
                            <MessageSquare size={12} />
                            Not Received? Chat
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-green-700 font-medium flex items-center gap-1">
                      <CheckCircle2 size={12} />
                      You confirmed receiving the refund.
                    </p>
                  )}
                </>
              )}

            {refund.resolution_type ===
              "replacement" && (
                <>
                  {refund.replacement_tracking_no && (
                    <p className="mt-1">
                      <b>
                        Tracking:
                      </b>{" "}
                      {
                        refund.replacement_tracking_no
                      }
                    </p>
                  )}

                  {!refund.customer_confirmed_replacement ? (
                    <div className="mt-2">
                      <p className="text-gray-600 dark:text-gray-400 mb-2">
                        Confirm the condition of the replacement product:
                      </p>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={
                            confirming
                          }
                          onClick={() =>
                            handleConfirmReplacement(
                              "ok"
                            )
                          }
                          className="flex-1 bg-green-600 text-white py-1.5 rounded hover:bg-green-700 disabled:opacity-50"
                        >
                          Good
                        </button>

                        <button
                          type="button"
                          disabled={
                            confirming
                          }
                          onClick={() =>
                            handleConfirmReplacement(
                              "damaged"
                            )
                          }
                          className="flex-1 bg-red-600 text-white py-1.5 rounded hover:bg-red-700 disabled:opacity-50"
                        >
                          Damaged
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1 text-green-700 font-medium flex items-center gap-1">
                      <CheckCircle2 size={12} />
                      You confirmed receiving the replacement.
                    </p>
                  )}
                </>
              )}
          </div>
        )}
    </div>
  );
}