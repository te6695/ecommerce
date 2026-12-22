import { useEffect, useState } from "react";
import {
  ReceiptText,
  Check,
  X,
  DollarSign,
  ImageOff,
  MessageSquare,
  Truck,
  Clock,
  CheckCircle2,
  Eye,
} from "lucide-react";
import api from "../../api/axios";
import RefundChat from "./RefundChat";

type Refund = {
  id: number;
  order_id: string;
  user_email: string;
  reason: string;
  reason_type: "unfunctional" | "wrong_item" | "damaged";
  reason_type_display: string;
  resolution_type: "refund_amount" | "replacement";
  amount: string;
  status: "requested" | "approved" | "rejected" | "paid";
  review_note: string;
  created_at: string;
  proof_image: string | null;
  has_chat: boolean;
  chat_status: "queued" | "active" | "closed" | null;
  payment_reference: string;
  payment_proof: string | null;
  customer_confirmed: boolean;
  replacement_tracking_no: string;
  return_pickup_verified: boolean;
  store_received: boolean;
  dispatch_pickup_verified: boolean;
  replacement_dispatched: boolean;
  customer_confirmed_replacement: boolean;
};

type StatusFilter =
  | "all"
  | "requested"
  | "approved"
  | "money_awaiting_payment"
  | "rejected"
  | "paid";

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "requested", label: "Requested" },
  { value: "approved", label: "Approved" },
  { value: "money_awaiting_payment", label: "Money — Awaiting Payment" },
  { value: "rejected", label: "Rejected" },
  { value: "paid", label: "Resolved / Paid" },
];

export default function ManageRefunds() {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [status, setStatus] = useState<StatusFilter>("requested");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [openRefundId, setOpenRefundId] = useState<number | null>(null);
  const [selectedRefundId, setSelectedRefundId] = useState<number | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());

  const [paymentModalId, setPaymentModalId] = useState<number | null>(null);
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentProof, setPaymentProof] = useState<File | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      // When the virtual "money_awaiting_payment" tab is active,
      // fetch all approved refunds and filter client-side for store_received money refunds.
      const backendStatus =
        status === "money_awaiting_payment" ? "approved" : status;

      const { data } = await api.get("/store/manage/refunds/", {
        params: { status: backendStatus },
      });
      setRefunds(data);
      setErr("");
      setHiddenIds(new Set());
    } catch (e: any) {
      setErr(
        e.response?.data?.error ||
          e.response?.data?.detail ||
          "Could not load refunds."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  const review = async (id: number, action: "approve" | "reject") => {
    const note = prompt("Note (optional):") || "";
    setBusy(id);
    try {
      await api.post(`/store/manage/refunds/${id}/review/`, { action, note });
      load();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not save.");
    } finally {
      setBusy(null);
    }
  };

  const submitPayment = async () => {
    if (!paymentModalId || !paymentRef || !paymentProof) {
      alert("Please enter a reference and upload the payment screenshot.");
      return;
    }
    setBusy(paymentModalId);
    try {
      const fd = new FormData();
      fd.append("action", "paid");
      fd.append("payment_reference", paymentRef);
      fd.append("payment_proof", paymentProof);

      await api.post(`/store/manage/refunds/${paymentModalId}/review/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setPaymentModalId(null);
      setPaymentRef("");
      setPaymentProof(null);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || "Could not mark as paid.");
    } finally {
      setBusy(null);
    }
  };

  const closeCard = (id: number) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const closeChat = () => {
    setOpenRefundId(null);
    load();
  };

  const visibleRefunds = refunds.filter((r) => {
    if (hiddenIds.has(r.id)) return false;

    if (status === "money_awaiting_payment") {
      return (
        r.resolution_type === "refund_amount" &&
        r.status === "approved" &&
        r.store_received
      );
    }

    return true;
  });

  const selectedRefund =
    refunds.find((r) => r.id === selectedRefundId) || null;

  const pillBase =
    "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
  const pillActive = "bg-blue-600 text-white shadow-sm";
  const pillInactive =
    "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700";

  return (
    <div className="w-full">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h5 className="text-xl font-bold tracking-tight text-gray-900 dark:text-white">
            Refund Management
          </h5>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Review customer requests, track returns, and process resolutions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setStatus(f.value)}
              className={`${pillBase} ${
                status === f.value ? pillActive : pillInactive
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {err && (
        <p className="text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 mb-3">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 text-sm">Loading…</p>
      ) : visibleRefunds.length === 0 ? (
        <p className="text-gray-500 text-sm">
          {status === "money_awaiting_payment"
            ? "No money refunds awaiting payment."
            : refunds.length === 0
            ? `No ${status} refunds.`
            : "No refunds in this view."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-600 dark:text-gray-300 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="text-left px-3 py-3">Order</th>
                <th className="text-left px-3 py-3">Customer</th>
                <th className="text-left px-3 py-3">Reason</th>
                <th className="text-left px-3 py-3">Wants</th>
                <th className="text-left px-3 py-3">Amount</th>
                <th className="text-left px-3 py-3">Status</th>
                <th className="text-left px-3 py-3">Created</th>
                <th className="text-right px-3 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {visibleRefunds.map((r) => {
                const isReplacement = r.resolution_type === "replacement";
                return (
                  <tr
                    key={r.id}
                    className="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors"
                  >
                    <td className="px-3 py-3 font-mono font-bold text-gray-800 dark:text-gray-100 whitespace-nowrap">
                      #{r.order_id.slice(0, 8)}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-gray-900 dark:text-gray-100 truncate max-w-[200px]">
                        {r.user_email}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={
                          "inline-flex text-[10px] px-2.5 py-1 rounded-full font-semibold " +
                          (r.reason_type === "unfunctional" ||
                          r.reason_type === "damaged"
                            ? "bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                            : "bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300")
                        }
                      >
                        {r.reason_type_display}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[11px] font-bold text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {isReplacement ? "Replacement" : "Money"}
                    </td>
                    <td className="px-3 py-3 font-bold text-gray-900 dark:text-white tabular-nums whitespace-nowrap">
                      {r.amount} ETB
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={
                          "inline-flex text-[10px] px-2.5 py-1 rounded-full font-semibold uppercase " +
                          (r.status === "requested"
                            ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400"
                            : r.status === "approved"
                            ? "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400"
                            : r.status === "rejected"
                            ? "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400"
                            : "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400")
                        }
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {new Date(r.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedRefundId(r.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold py-1.5 px-3 transition-colors"
                      >
                        <Eye size={13} /> View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* DETAILS MODAL */}
      {selectedRefund && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setSelectedRefundId(null)}
        >
          <div
            className="bg-white dark:bg-gray-900 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4 pr-2 pb-3 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-start gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
                  <ReceiptText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-base text-gray-900 dark:text-gray-100">
                    Order #{selectedRefund.order_id.slice(0, 8)}
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
                    {selectedRefund.user_email} ·{" "}
                    {new Date(selectedRefund.created_at).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <p className="font-bold text-base text-gray-900 dark:text-white tabular-nums">
                  {selectedRefund.amount} ETB
                </p>
                <button
                  onClick={() => setSelectedRefundId(null)}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={
                    "inline-flex text-[10px] px-2.5 py-1 rounded-full font-semibold " +
                    (selectedRefund.reason_type === "unfunctional" ||
                    selectedRefund.reason_type === "damaged"
                      ? "bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                      : "bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300")
                  }
                >
                  {selectedRefund.reason_type_display}
                </span>
                <span className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
                  Wants:{" "}
                  {selectedRefund.resolution_type === "replacement"
                    ? "Replacement"
                    : "Money"}
                </span>
              </div>

              <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
                  Customer reason
                </p>
                <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                  {selectedRefund.reason}
                </p>
              </div>

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                  Customer proof
                </p>
                {selectedRefund.proof_image ? (
                  <a
                    href={selectedRefund.proof_image}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block"
                  >
                    <img
                      src={selectedRefund.proof_image}
                      alt="Refund proof"
                      className="w-32 h-32 object-cover rounded-xl border border-gray-200 dark:border-gray-700 hover:opacity-80 transition-opacity shadow-sm"
                    />
                  </a>
                ) : (
                  <div className="w-32 h-32 flex items-center justify-center rounded-xl border border-dashed border-gray-300 dark:border-gray-700 text-gray-400 bg-gray-50 dark:bg-gray-800/50">
                    <ImageOff className="w-6 h-6" />
                  </div>
                )}
              </div>

              {selectedRefund.review_note && (
                <p className="text-[11px] text-gray-500 dark:text-gray-400 italic rounded-lg border border-gray-100 dark:border-gray-800 p-2.5">
                  <b className="not-italic">Manager note:</b>{" "}
                  {selectedRefund.review_note}
                </p>
              )}

              {selectedRefund.status === "approved" && (
                <div className="p-2 bg-blue-50 dark:bg-blue-950/20 rounded border border-blue-100 dark:border-blue-900 text-[11px]">
                  <p className="font-semibold text-blue-800 dark:text-blue-300 mb-1">
                    Return Progress
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <span
                      className={
                        selectedRefund.return_pickup_verified
                          ? "text-emerald-600"
                          : "text-gray-500"
                      }
                    >
                      {selectedRefund.return_pickup_verified ? "✓" : "○"} Picked
                      up by shipper
                    </span>
                    <span
                      className={
                        selectedRefund.store_received
                          ? "text-emerald-600"
                          : "text-gray-500"
                      }
                    >
                      {selectedRefund.store_received ? "✓" : "○"} Received at
                      store
                    </span>
                    {selectedRefund.resolution_type === "replacement" && (
                      <>
                        <span
                          className={
                            selectedRefund.dispatch_pickup_verified
                              ? "text-emerald-600"
                              : "text-gray-500"
                          }
                        >
                          {selectedRefund.dispatch_pickup_verified ? "✓" : "○"}{" "}
                          Picked from store
                        </span>
                        <span
                          className={
                            selectedRefund.replacement_dispatched
                              ? "text-emerald-600"
                              : "text-gray-500"
                          }
                        >
                          {selectedRefund.replacement_dispatched ? "✓" : "○"}{" "}
                          Replacement dispatched
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* ACTIONS */}
              <div className="flex gap-2 flex-wrap pt-4 border-t border-gray-100 dark:border-gray-800">
                {selectedRefund.has_chat && (
                  <button
                    onClick={() => {
                      const id = selectedRefund.id;
                      setSelectedRefundId(null);
                      setOpenRefundId(id);
                    }}
                    className={
                      "text-xs px-2.5 py-1.5 rounded flex items-center gap-1 font-medium " +
                      (selectedRefund.chat_status === "queued"
                        ? "bg-amber-600 text-white hover:bg-amber-700"
                        : selectedRefund.chat_status === "closed"
                        ? "bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-300"
                        : "bg-blue-600 text-white hover:bg-blue-700")
                    }
                  >
                    <MessageSquare className="w-3 h-3" />
                    {selectedRefund.chat_status === "queued"
                      ? "Claim chat"
                      : selectedRefund.chat_status === "closed"
                      ? "View closed chat"
                      : "Open chat"}
                  </button>
                )}

                {selectedRefund.status === "requested" && (
                  <>
                    <button
                      disabled={busy === selectedRefund.id}
                      onClick={() => {
                        review(selectedRefund.id, "approve");
                        setSelectedRefundId(null);
                      }}
                      className="text-xs px-3 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 flex items-center gap-1.5 font-semibold transition-colors"
                    >
                      <Check className="w-3 h-3" /> Approve
                    </button>
                    <button
                      disabled={busy === selectedRefund.id}
                      onClick={() => {
                        review(selectedRefund.id, "reject");
                        setSelectedRefundId(null);
                      }}
                      className="text-xs px-3 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-1.5 font-semibold transition-colors"
                    >
                      <X className="w-3 h-3" /> Reject
                    </button>
                  </>
                )}

                {selectedRefund.status === "approved" &&
                  selectedRefund.resolution_type === "refund_amount" && (
                    <button
                      disabled={
                        busy === selectedRefund.id ||
                        !selectedRefund.store_received
                      }
                      onClick={() => {
                        setPaymentModalId(selectedRefund.id);
                        setSelectedRefundId(null);
                      }}
                      title={
                        !selectedRefund.store_received
                          ? "You must scan the returned item at the store first."
                          : ""
                      }
                      className="text-xs px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5 font-semibold transition-colors"
                    >
                      <DollarSign className="w-3 h-3" />
                      {selectedRefund.store_received
                        ? "Upload Payment Proof"
                        : "Awaiting Return at Store"}
                    </button>
                  )}

                {selectedRefund.status === "approved" &&
                  selectedRefund.resolution_type === "replacement" && (
                    <div className="mt-1 text-xs font-medium w-full text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      {selectedRefund.replacement_dispatched ? (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          Replacement dispatched automatically. No action needed
                          here.
                        </>
                      ) : selectedRefund.store_received ? (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          Return received at store — replacement is being
                          dispatched automatically.
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          Waiting for the return to be scanned in at the store.
                        </>
                      )}
                    </div>
                  )}

                {selectedRefund.status === "paid" &&
                  selectedRefund.resolution_type === "refund_amount" && (
                    <div className="mt-2 text-xs font-medium w-full">
                      {selectedRefund.customer_confirmed ? (
                        <p className="text-green-600 flex items-center gap-1">
                          <CheckCircle2 size={14} /> Customer confirmed
                          receiving money.
                        </p>
                      ) : (
                        <p className="text-amber-600 flex items-center gap-1">
                          <Clock size={14} /> Waiting for customer to confirm
                          receipt.
                        </p>
                      )}
                    </div>
                  )}

                {selectedRefund.status === "paid" &&
                  selectedRefund.resolution_type === "replacement" && (
                    <div className="mt-2 text-xs font-medium w-full">
                      {selectedRefund.customer_confirmed_replacement ? (
                        <p className="text-green-600 flex items-center gap-1">
                          <CheckCircle2 size={14} /> Customer confirmed
                          receiving replacement.
                        </p>
                      ) : (
                        <p className="text-amber-600 flex items-center gap-1">
                          <Clock size={14} /> Waiting for customer to scan and
                          confirm receipt.
                        </p>
                      )}
                    </div>
                  )}

                <button
                  onClick={() => {
                    closeCard(selectedRefund.id);
                    setSelectedRefundId(null);
                  }}
                  className="text-xs px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 font-medium ml-auto"
                >
                  Hide
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {paymentModalId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-lg p-5 w-full max-w-sm">
            <h3 className="font-bold text-lg mb-3">Upload Payment Proof</h3>
            <p className="text-xs text-gray-500 mb-3">
              You must upload a screenshot so the customer can verify.
            </p>
            <input
              type="text"
              placeholder="Bank / Telebirr Reference"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              className="w-full border p-2 rounded mb-3 text-sm dark:bg-gray-800 dark:border-gray-700"
            />
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPaymentProof(e.target.files?.[0] || null)}
              className="w-full text-sm mb-4"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setPaymentModalId(null)}
                className="px-3 py-1.5 text-sm border rounded"
              >
                Cancel
              </button>
              <button
                onClick={submitPayment}
                disabled={busy === paymentModalId}
                className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded"
              >
                Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {openRefundId !== null && (
        <RefundChat refundId={openRefundId} onClose={closeChat} />
      )}
    </div>
  );
}