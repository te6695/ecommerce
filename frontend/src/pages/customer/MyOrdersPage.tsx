import {
  useEffect,
  useState,
  useRef,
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
  Camera,
  ScanLine,
  QrCode,
  LockKeyhole,
  UserCheck,
  PackageCheck,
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
  status:
    | "requested"
    | "approved"
    | "rejected"
    | "paid";
  reason: string;
  reason_type:
    | "unfunctional"
    | "wrong_item"
    | "damaged";
  resolution_type:
    | "refund_amount"
    | "replacement";
  reason_type_display: string;
  amount: string;
  review_note: string;
  proof_image: string | null;
  created_at: string;
  has_chat: boolean;
  chat_status:
    | "queued"
    | "active"
    | "closed"
    | null;
  payment_reference: string;
  payment_proof: string | null;
  customer_confirmed: boolean;
  replacement_tracking_no: string;
  replacement_condition:
    | "ok"
    | "damaged"
    | "";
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
];

type ScanState =
  | "idle"
  | "scanning"
  | "verifying"
  | "verified"
  | "error";

export default function MyOrdersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<Order[]>(
    []
  );

  const [loading, setLoading] =
    useState(true);

  const [err, setErr] = useState("");

  const [showHistory, setShowHistory] =
    useState(false);

  const [refundOrder, setRefundOrder] =
    useState<Order | null>(null);

  const [refundReasonType, setRefundReasonType] =
    useState("");

  const [
    refundResolutionType,
    setRefundResolutionType,
  ] = useState("refund_amount");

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
  // DELIVERY QR VERIFICATION
  // ----------------------------------------------------------

  const [
    scanTargetOrder,
    setScanTargetOrder,
  ] = useState<Order | null>(null);

  const [scanState, setScanState] =
    useState<ScanState>("idle");

  const [scanError, setScanError] =
    useState("");

  const [
    verifiedOrderId,
    setVerifiedOrderId,
  ] = useState<string | null>(null);

  const scannerRef =
    useRef<Html5Qrcode | null>(null);

  const scanLockRef =
    useRef(false);

  const load = () => {
    setLoading(true);

    api
      .get("/store/orders/my/")
      .then(({ data }) => {
        setOrders(data);
      })
      .catch((e: any) =>
        setErr(
          e.response?.data?.error ||
            t(
              "common.could_not_load_orders"
            )
        )
      )
      .finally(() => {
        setLoading(false);
      });
  };

  const loadUnreadCount = () => {
    api
      .get("/store/chats/unread-count/")
      .then(({ data }) =>
        setUnreadCount(
          data.unread_count
        )
      )
      .catch(() => {});
  };

  useEffect(() => {
    load();
    loadUnreadCount();

    const interval = setInterval(
      loadUnreadCount,
      10000
    );

    return () =>
      clearInterval(interval);
  }, []);

  // ----------------------------------------------------------
  // SCANNER CLEANUP
  // ----------------------------------------------------------

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .catch(() => {});

        scannerRef.current = null;
      }
    };
  }, []);

  const stopDeliveryScanner =
    async () => {
      if (scannerRef.current) {
        try {
          await scannerRef.current.stop();
        } catch (_) {}

        try {
          scannerRef.current.clear();
        } catch (_) {}

        scannerRef.current = null;
      }

      scanLockRef.current = false;

      setScanState("idle");
    };

  const openDeliveryScanner = (
    order: Order
  ) => {
    setScanTargetOrder(order);
    setVerifiedOrderId(null);
    setScanError("");
    setScanState("scanning");

    scanLockRef.current = false;

    setTimeout(() => {
      startDeliveryScanner();
    }, 250);
  };

  const closeDeliveryScanner =
    async () => {
      await stopDeliveryScanner();

      setScanTargetOrder(null);
      setVerifiedOrderId(null);
      setScanError("");
    };

  const startDeliveryScanner =
    async () => {
      if (
        !scanTargetOrder ||
        scanState !== "scanning"
      ) {
        return;
      }

      if (scannerRef.current) {
        return;
      }

      try {
        const scanner =
          new Html5Qrcode(
            "customer-delivery-reader"
          );

        scannerRef.current =
          scanner;

        await scanner.start(
          {
            facingMode:
              "environment",
          },
          {
            fps: 10,
            qrbox: {
              width: 240,
              height: 240,
            },
            aspectRatio: 1,
          },
          async (decodedText) => {
            if (
              scanLockRef.current
            ) {
              return;
            }

            scanLockRef.current =
              true;

            await scanner.stop();

            try {
              scanner.clear();
            } catch (_) {}

            scannerRef.current =
              null;

            await verifyDeliveryCode(
              decodedText
            );
          },
          () => {
            // Ignore individual
            // camera-frame scan errors.
          }
        );
      } catch (error: any) {
        scannerRef.current =
          null;

        setScanState("error");

        setScanError(
          "Could not access the camera. Please allow camera permission and try again."
        );
      }
    };

  const verifyDeliveryCode =
    async (
      scannedValue: string
    ) => {
      if (!scanTargetOrder) {
        return;
      }

      setScanState("verifying");
      setScanError("");

      const cleanValue =
        scannedValue
          .replace(/\*/g, "")
          .trim();

      /*
       * First check:
       * The QR must identify the exact order
       * currently being viewed.
       */
      if (
        cleanValue !==
        scanTargetOrder.id
      ) {
        setScanState("error");

        setScanError(
          `This QR code does not belong to order #${scanTargetOrder.id.slice(
            0,
            8
          )}. Please scan the QR code printed with this order.`
        );

        scanLockRef.current =
          false;

        return;
      }

      /*
       * Second check:
       * Ask the backend to verify that the
       * authenticated customer actually owns
       * this order and that the order is eligible
       * for delivery verification.
       *
       * This prevents frontend-only verification
       * from being treated as security.
       */
      try {
        await api.post(
          "/store/orders/verify-delivery-scan/",
          {
            order_id:
              scanTargetOrder.id,
          }
        );

        setVerifiedOrderId(
          scanTargetOrder.id
        );

        setScanState(
          "verified"
        );

        scanLockRef.current =
          false;
      } catch (e: any) {
        setScanState("error");

        setScanError(
          e.response?.data?.error ||
            "The order could not be verified. Please make sure this package belongs to you."
        );

        scanLockRef.current =
          false;
      }
    };

  const retryDeliveryScanner =
    async () => {
      setScanError("");
      setVerifiedOrderId(null);
      setScanState("scanning");

      scanLockRef.current = false;

      setTimeout(() => {
        startDeliveryScanner();
      }, 250);
    };

  // ----------------------------------------------------------
  // FINAL DELIVERY CONFIRMATION
  // ----------------------------------------------------------

  const confirmDelivery =
    async (
      order: Order,
      when: string,
      condition: string
    ) => {
      if (
        verifiedOrderId !==
        order.id
      ) {
        setScanError(
          "Please scan and verify the package before confirming delivery."
        );

        setScanState("error");

        return;
      }

      if (
        !confirm(
          t(
            "common.confirm_received"
          )
        )
      ) {
        return;
      }

      try {
        await api.post(
          `/store/orders/${order.id}/confirm-delivery/`,
          {
            when,
            delivery_condition:
              condition,
          }
        );

        await closeDeliveryScanner();

        load();
      } catch (e: any) {
        alert(
          e.response?.data?.error ||
            t(
              "common.could_not_confirm_delivery"
            )
        );
      }
    };

  const requestDelete = (
    order: Order
  ) => {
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

  const executeDelete = async (
    id: string
  ) => {
    setDeletingId(id);

    try {
      await api.delete(
        `/store/orders/${id}/`
      );

      setOrders((prev) =>
        prev.filter(
          (o) => o.id !== id
        )
      );

      setDeleteTarget(null);
      setDeleteInput("");
      setDeleteErr("");
    } catch (e: any) {
      setDeleteErr(
        e.response?.data?.error ||
          t(
            "common.could_not_delete"
          )
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmTypingDelete =
    () => {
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

      executeDelete(
        deleteTarget.id
      );
    };

  // ----------------------------------------------------------
  // REFUND
  // ----------------------------------------------------------

  const submitRefund = async (
    e: React.FormEvent
  ) => {
    e.preventDefault();

    if (!refundOrder) {
      return;
    }

    if (!refundReasonType) {
      setRefundErr(
        t(
          "common.please_select_reason"
        )
      );

      return;
    }

    setRefundErr("");
    setRefundLoading(true);

    try {
      const fd =
        new FormData();

      fd.append(
        "reason_type",
        refundReasonType
      );

      fd.append(
        "resolution_type",
        refundResolutionType
      );

      fd.append(
        "reason",
        refundReason
      );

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

      const orderId =
        refundOrder.id;

      setRefundOrder(null);
      setRefundReasonType("");
      setRefundResolutionType(
        "refund_amount"
      );
      setRefundReason("");
      setRefundFile(null);

      await load();

      const refreshed =
        await api.get(
          "/store/orders/my/"
        );

      const updated =
        refreshed.data.find(
          (o: Order) =>
            o.id === orderId
        );

      if (
        updated?.refund
          ?.has_chat
      ) {
        setChatRefundId(
          updated.refund.id
        );
      }
    } catch (e: any) {
      const d =
        e.response?.data;

      setRefundErr(
        (typeof d ===
          "object" &&
          d?.error) ||
          (typeof d ===
            "string" &&
            d) ||
          t(
            "common.could_not_submit_refund"
          )
      );
    } finally {
      setRefundLoading(false);
    }
  };

  const openRefund = (
    o: Order
  ) => {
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

  const activeOrders =
    orders.filter(
      (o) =>
        !HISTORY_STATUSES.includes(
          o.status
        )
    );

  const historyOrders =
    orders.filter((o) =>
      HISTORY_STATUSES.includes(
        o.status
      )
    );

  const visibleOrders =
    showHistory
      ? historyOrders
      : activeOrders;

  return (
    <div className="w-full">

      {/* HEADER */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">

        <h3 className="text-lg font-bold">
          {t("orders.title")}
        </h3>

        <button
          onClick={() =>
            setShowHistory(
              (v) => !v
            )
          }
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
            showHistory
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

      {err && (
        <p className="text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1 mb-2">
          {err}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-gray-500 text-sm py-8">
          <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          {t("orders.loading")}
        </div>
      ) : visibleOrders.length ===
        0 ? (
        <div className="text-center py-10 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
          <p className="text-gray-500 text-sm">
            {showHistory
              ? t(
                  "orders.no_history"
                )
              : t(
                  "orders.no_active"
                )}
          </p>
        </div>
      ) : (
        <div className="space-y-2">

          {visibleOrders.map(
            (o) => (
              <div
                key={o.id}
                className={`border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900 transition-opacity ${
                  deletingId ===
                  o.id
                    ? "opacity-40 pointer-events-none"
                    : ""
                }`}
              >

                {/* ORDER HEADER */}
                <div className="flex items-center justify-between gap-2 mb-2">

                  <div className="min-w-0">

                    <p className="font-semibold text-sm flex items-center gap-1.5">

                      <ReceiptText className="w-3.5 h-3.5 text-gray-400 shrink-0" />

                      {t("orders.order")} #
                      {o.id.slice(
                        0,
                        8
                      )}

                    </p>

                    <p className="text-[11px] text-gray-500 truncate">
                      {new Date(
                        o.created_at
                      ).toLocaleString()}
                    </p>

                  </div>

                  <StatusPill
                    status={
                      o.status
                    }
                    label={
                      o.status_display
                    }
                  />

                </div>

                {/* ITEMS */}
                <div className="space-y-0.5 mb-2 text-xs">

                  {o.items.map(
                    (it) => (
                      <div
                        key={
                          it.id
                        }
                        className="flex justify-between gap-2"
                      >
                        <span className="truncate">
                          {
                            it.product_name
                          }{" "}
                          ×{" "}
                          {
                            it.quantity
                          }
                        </span>

                        <span className="text-gray-500 shrink-0">
                          {
                            it.subtotal
                          }{" "}
                          {t(
                            "common.etb"
                          )}
                        </span>

                      </div>
                    )
                  )}

                </div>

                {/* TOTAL */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-200 dark:border-gray-800 text-sm">

                  <span className="text-gray-500 text-xs">
                    {t(
                      "orders.total"
                    )}
                  </span>

                  <div className="flex items-center gap-3">

                    <span className="font-bold">
                      {
                        o.total_amount
                      }{" "}
                      {t(
                        "common.etb"
                      )}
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
                      {t(
                        "orders.receipt"
                      )}
                    </button>

                  </div>

                </div>

                {/* DELIVERY */}
                <div className="mt-2 space-y-1.5">

                  {o.status ===
                    "paid" && (
                    <Notice color="blue">
                      {t(
                        "orders.payment_received"
                      )}
                    </Notice>
                  )}

                  {[
                    "paid",
                    "processing",
                    "shipped",
                  ].includes(
                    o.status
                  ) &&
                    !o.confirmed_by_customer && (
                      <DeliveryVerification
                        order={o}
                        scanState={
                          scanTargetOrder?.id ===
                          o.id
                            ? scanState
                            : "idle"
                        }
                        scanError={
                          scanTargetOrder?.id ===
                          o.id
                            ? scanError
                            : ""
                        }
                        verified={
                          verifiedOrderId ===
                          o.id
                        }
                        onStartScan={() =>
                          openDeliveryScanner(
                            o
                          )
                        }
                        onCloseScan={
                          closeDeliveryScanner
                        }
                        onRetryScan={
                          retryDeliveryScanner
                        }
                        onConfirm={
                          confirmDelivery
                        }
                      />
                    )}

                  {o.confirmed_by_customer &&
                    o.delivery_condition ===
                      "damaged" && (
                      <Notice color="amber">
                        {t(
                          "orders.damage_notice"
                        )}
                      </Notice>
                    )}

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

                {/* ACTIONS */}
                <div className="flex justify-end items-center gap-3 flex-wrap mt-2 text-xs">

                  {/* NO CANCEL BUTTON */}

                  {o.status ===
                    "delivered" &&
                    !o.refund &&
                    o.warranty_active && (
                      <button
                        onClick={() =>
                          openRefund(
                            o
                          )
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
                            o.refund!
                              .id
                          )
                        }
                        className={`font-medium flex items-center gap-1 hover:underline ${
                          o.refund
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
                              {
                                unreadCount
                              }
                            </span>
                          )}
                      </button>
                    )}

                  {DELETABLE_STATUSES.includes(
                    o.status
                  ) && (
                    <button
                      onClick={() =>
                        requestDelete(
                          o
                        )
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

                {o.refund && (
                  <RefundStatus
                    refund={
                      o.refund
                    }
                    onRefresh={() => {
                      load();
                      loadUnreadCount();
                    }}
                    onOpenChat={(
                      id
                    ) =>
                      setChatRefundId(
                        id
                      )
                    }
                  />
                )}

              </div>
            )
          )}

        </div>
      )}

      {/* DELETE MODAL */}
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
              value={
                deleteInput
              }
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
                {
                  deleteErr
                }
              </p>
            )}

            <div className="flex gap-2 justify-end mt-4">

              <button
                onClick={() => {
                  setDeleteTarget(
                    null
                  );
                  setDeleteInput(
                    ""
                  );
                  setDeleteErr(
                    ""
                  );
                }}
                className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
              >
                Cancel
              </button>

              <button
                onClick={
                  handleConfirmTypingDelete
                }
                disabled={
                  !deleteInput
                }
                className="px-4 py-2 text-sm text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded font-medium"
              >
                Confirm Delete
              </button>

            </div>

          </div>
        </div>
      )}

      {/* REFUND MODAL */}
      {refundOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">

          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-lg w-full max-w-md p-5">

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
                onClick={
                  closeRefund
                }
                className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                <X className="w-4 h-4" />
              </button>

            </div>

            <p className="text-xs text-gray-500 mb-3">
              {t(
                "orders.order"
              )}{" "}
              #
              {refundOrder.id.slice(
                0,
                8
              )}{" "}
              ·{" "}
              <span className="font-semibold text-gray-800 dark:text-gray-100">
                {
                  refundOrder.total_amount
                }{" "}
                {t(
                  "common.etb"
                )}
              </span>
            </p>

            {refundErr && (
              <p className="text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded px-2 py-1 mb-3">
                {
                  refundErr
                }
              </p>
            )}

            <form
              onSubmit={
                submitRefund
              }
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
                  onChange={(
                    e
                  ) =>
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
                  onChange={(
                    e
                  ) =>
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
                  value={
                    refundReason
                  }
                  onChange={(
                    e
                  ) =>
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
                  {t(
                    "orders.proof"
                  )}
                </span>

                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(
                    e
                  ) =>
                    setRefundFile(
                      e.target
                        .files?.[0] ||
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
                  onClick={
                    closeRefund
                  }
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

      {chatRefundId !==
        null && (
        <RefundChat
          refundId={
            chatRefundId
          }
          onClose={() => {
            setChatRefundId(
              null
            );
            loadUnreadCount();
          }}
        />
      )}

    </div>
  );
}

/* ==========================================================
   DELIVERY VERIFICATION
========================================================== */

function DeliveryVerification({
  order,
  scanState,
  scanError,
  verified,
  onStartScan,
  onCloseScan,
  onRetryScan,
  onConfirm,
}: {
  order: Order;
  scanState: ScanState;
  scanError: string;
  verified: boolean;
  onStartScan: () => void;
  onCloseScan: () => void;
  onRetryScan: () => void;
  onConfirm: (
    order: Order,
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

  const [
    condition,
    setCondition,
  ] = useState<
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

  /* IDLE */
  if (
    scanState ===
      "idle" &&
    !verified
  ) {
    return (
      <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/20 overflow-hidden">

        <div className="p-3 sm:p-4">

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">

            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <QrCode className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1">

              <div className="flex items-center gap-2">

                <p className="text-xs sm:text-sm font-bold text-blue-900 dark:text-blue-200">
                  Verify your package before receiving it
                </p>

                <LockKeyhole className="w-3.5 h-3.5 text-blue-600 shrink-0" />

              </div>

              <p className="text-[11px] sm:text-xs text-blue-800/80 dark:text-blue-300/80 mt-1 leading-relaxed">
                Scan the QR code printed on the
                package. The system will verify that
                the package belongs to this order.
              </p>

            </div>

            <button
              type="button"
              onClick={
                onStartScan
              }
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
            >
              <Camera className="w-4 h-4" />
              Scan & Verify
            </button>

          </div>

        </div>

      </div>
    );
  }

  /* SCANNING */
  if (
    scanState ===
    "scanning"
  ) {
    return (
      <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-gray-950 overflow-hidden">

        <div className="p-3 sm:p-4">

          <div className="flex items-center justify-between gap-3 mb-3">

            <div className="flex items-center gap-2 min-w-0">

              <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </div>

              <div className="min-w-0">

                <p className="text-xs sm:text-sm font-bold text-white">
                  Scan package QR code
                </p>

                <p className="text-[10px] text-gray-400">
                  Point your camera at the printed code
                </p>

              </div>

            </div>

            <button
              type="button"
              onClick={
                onCloseScan
              }
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Close scanner"
            >
              <X className="w-4 h-4" />
            </button>

          </div>

          <div className="relative w-full max-w-md mx-auto overflow-hidden rounded-2xl border border-white/10 bg-black">

            <div
              id="customer-delivery-reader"
              className="w-full min-h-[280px] sm:min-h-[330px]"
            />

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">

              <div className="w-52 h-52 sm:w-60 sm:h-60 border-2 border-blue-400 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />

            </div>

          </div>

          <div className="mt-3 flex items-start gap-2 text-[10px] text-gray-400">

            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />

            <p>
              The QR code is checked against
              this order before delivery
              confirmation becomes available.
            </p>

          </div>

        </div>

      </div>
    );
  }

  /* VERIFYING */
  if (
    scanState ===
    "verifying"
  ) {
    return (
      <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/20 p-4">

        <div className="flex items-center gap-3">

          <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center">
            <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>

          <div>
            <p className="text-sm font-bold text-blue-900 dark:text-blue-200">
              Verifying package...
            </p>

            <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
              Checking that this QR code belongs
              to your order.
            </p>
          </div>

        </div>

      </div>
    );
  }

  /* ERROR */
  if (
    scanState ===
    "error"
  ) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/20 overflow-hidden">

        <div className="p-4">

          <div className="flex items-start gap-3">

            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/40 text-red-600 flex items-center justify-center shrink-0">
              <XCircle className="w-5 h-5" />
            </div>

            <div className="min-w-0">

              <p className="text-sm font-bold text-red-800 dark:text-red-300">
                Verification failed
              </p>

              <p className="text-xs text-red-700 dark:text-red-400 mt-1 leading-relaxed">
                {scanError ||
                  "The scanned package could not be verified."}
              </p>

            </div>

          </div>

          <div className="flex flex-col sm:flex-row gap-2 mt-4">

            <button
              type="button"
              onClick={
                onRetryScan
              }
              className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-colors"
            >
              <Camera className="w-4 h-4" />
              Scan Again
            </button>

            <button
              type="button"
              onClick={
                onCloseScan
              }
              className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 rounded-xl text-xs font-semibold hover:bg-white dark:hover:bg-gray-800 transition-colors"
            >
              Close
            </button>

          </div>

        </div>

      </div>
    );
  }

  /* VERIFIED */
  return (
    <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/20 overflow-hidden">

      <div className="p-3 sm:p-4">

        <div className="flex items-start gap-3 mb-4">

          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <UserCheck className="w-5 h-5" />
          </div>

          <div>

            <div className="flex items-center gap-2">

              <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                Order verified successfully
              </p>

              <CheckCircle2 className="w-4 h-4 text-emerald-600" />

            </div>

            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
              This package matches order #
              {order.id.slice(0, 8)}.
              You can now confirm the condition
              and received time.
            </p>

          </div>

        </div>

        {/* VERIFIED BADGE */}
        <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg bg-white/70 dark:bg-gray-900/50 border border-emerald-200 dark:border-emerald-900">

          <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0" />

          <div className="min-w-0">

            <p className="text-[10px] uppercase tracking-wide font-bold text-emerald-700 dark:text-emerald-400">
              Package matched
            </p>

            <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate">
              Order #{order.id.slice(0, 8)}
            </p>

          </div>

        </div>

        {/* CONDITION + TIME */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

          <div>

            <label className="block text-[10px] uppercase tracking-wide font-bold text-gray-500 dark:text-gray-400 mb-1.5">
              Delivery condition
            </label>

            <select
              value={
                condition
              }
              onChange={(
                e
              ) =>
                setCondition(
                  e.target
                    .value as
                    | "ok"
                    | "damaged"
                )
              }
              className="w-full border border-gray-300 dark:border-gray-700 rounded-xl px-3 py-2.5 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500"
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

          </div>

          <div>

            <label className="block text-[10px] uppercase tracking-wide font-bold text-gray-500 dark:text-gray-400 mb-1.5">
              When did you receive it?
            </label>

            <select
              value={
                when
              }
              onChange={(
                e
              ) =>
                setWhen(
                  e.target
                    .value as
                    | ""
                    | "now"
                    | "1h"
                    | "24h"
                )
              }
              className="w-full border border-gray-300 dark:border-gray-700 rounded-xl px-3 py-2.5 text-xs bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500"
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

          </div>

        </div>

        {/* FINAL CONFIRM */}
        <div className="mt-3">

          <button
            type="button"
            disabled={
              !when
            }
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
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-sm disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="w-4 h-4" />
            Confirm I Received This Order
          </button>

        </div>

        <div className="mt-2 flex items-start gap-1.5 text-[10px] text-gray-500 dark:text-gray-400">

          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600" />

          <p>
            Your confirmation is available only
            after the package QR code has been
            successfully matched with this order.
          </p>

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
  color:
    | "blue"
    | "amber"
    | "emerald"
    | "gray";
  icon?: React.ReactNode;
  children: React.ReactNode;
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

      setConfirming(true);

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
      setConfirming(true);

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
            {
              refund.reason
            }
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
                    Confirm you received the
                    money or chat if there's an
                    issue:
                  </p>

                  <div className="flex gap-2">

                    <button
                      onClick={
                        handleConfirmRefund
                      }
                      disabled={
                        confirming
                      }
                      className="flex-1 bg-green-600 text-white py-1.5 rounded hover:bg-green-700 font-medium"
                    >
                      I Have Received the
                      Money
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
                        <MessageSquare
                          size={12}
                        />
                        Not Received? Chat
                      </button>
                    )}

                  </div>

                </div>
              ) : (
                <p className="mt-1 text-green-700 font-medium flex items-center gap-1">
                  <CheckCircle2
                    size={12}
                  />
                  You confirmed receiving
                  the refund.
                </p>
              )}

            </>
          )}

          {refund.resolution_type ===
            "replacement" && (
            <></>
          )}

        </div>
      )}

    </div>
  );
}