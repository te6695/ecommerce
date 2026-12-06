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
  AlertCircle,
} from "lucide-react";
import api from "../../api/axios";
import RefundChat from "../customer/RefundChat";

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

  // Scan flow flags
  return_pickup_verified: boolean;
  store_received: boolean;
  replacement_dispatched: boolean;
  customer_confirmed_replacement: boolean;
};

export default function ManageRefunds() {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [status, setStatus] = useState<
    "requested" | "approved" | "rejected" | "paid" | "all"
  >("requested");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [openRefundId, setOpenRefundId] = useState<number | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());

  // Payment Modal State (money refunds only)
  const [paymentModalId, setPaymentModalId] = useState<number | null>(null);
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentProof, setPaymentProof] = useState<File | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/refunds/", {
        params: { status },
      });
      setRefunds(data);
      setErr("");
      setHiddenIds(new Set());
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load refunds.");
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

  const visibleRefunds = refunds.filter((r) => !hiddenIds.has(r.id));

  return (
    <div className="w-full">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h5 className="text-xl font-bold tracking-tight text-gray-900 dark:text-white">Refund Management</h5>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Review customer requests, track returns, and process resolutions.
          </p>
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as any)}
          className="w-full sm:w-auto min-w-[160px] border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 dark:border-gray-700 text-gray-800 dark:text-gray-100 shadow-sm outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
        >
          <option value="requested">Requested</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="paid">Resolved / Paid</option>
          <option value="all">All</option>
        </select>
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
          {refunds.length === 0
            ? `No ${status} refunds.`
            : "All refunds in this view have been closed."}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 items-stretch">
          {visibleRefunds.map((r) => {
            // Money refunds can only be paid once the returned item
            // has been scanned in at the store.
            const canPayMoney =
              r.resolution_type === "refund_amount" && r.store_received;

            const isReplacement = r.resolution_type === "replacement";

            return (
              <div
                key={r.id}
                className="relative flex h-full min-w-0 flex-col rounded-2xl border border-gray-200/90 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-blue-200 dark:hover:border-blue-900"
              >
                <button
                  onClick={() => closeCard(r.id)}
                  className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                  title="Close this card from view"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-start justify-between gap-3 mb-3 pr-8 pb-3 border-b border-gray-100 dark:border-gray-800">
                  <div className="flex items-start gap-2 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
                      <ReceiptText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">
                        Order #{r.order_id.slice(0, 8)}
                      </p>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
                        {r.user_email} ·{" "}
                        {new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-base text-gray-900 dark:text-white tabular-nums">{r.amount} ETB</p>
                    <p className="text-[10px] text-gray-500 uppercase tracking-wider">
                      {r.status}
                    </p>
                  </div>
                </div>

                <div className="mb-3 flex items-center gap-2 flex-wrap">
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
                  <span className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
                    Wants: {isReplacement ? "Replacement" : "Money"}
                  </span>
                </div>

                <div className="mb-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
                    Customer reason
                  </p>
                  <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                    {r.reason}
                  </p>
                </div>

                <div className="mb-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">
                    Customer proof
                  </p>
                  {r.proof_image ? (
                    <a
                      href={r.proof_image}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block"
                    >
                      <img
                        src={r.proof_image}
                        alt="Refund proof"
                        className="w-28 h-28 object-cover rounded-xl border border-gray-200 dark:border-gray-700 hover:opacity-80 transition-opacity shadow-sm"
                      />
                    </a>
                  ) : (
                    <div className="w-28 h-28 flex items-center justify-center rounded-xl border border-dashed border-gray-300 dark:border-gray-700 text-gray-400 bg-gray-50 dark:bg-gray-800/50">
                      <ImageOff className="w-6 h-6" />
                    </div>
                  )}
                </div>

                {r.review_note && (
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 italic mb-3 rounded-lg border border-gray-100 dark:border-gray-800 p-2.5">
                    <b className="not-italic">Manager note:</b> {r.review_note}
                  </p>
                )}

                {/* PROGRESS TRACKER FOR APPROVED REFUNDS */}
                {r.status === "approved" && (
                  <div className="mb-3 mt-3 p-2 bg-blue-50 dark:bg-blue-950/20 rounded border border-blue-100 dark:border-blue-900 text-[11px]">
                    <p className="font-semibold text-blue-800 dark:text-blue-300 mb-1">
                      Return Progress
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <span
                        className={
                          r.return_pickup_verified
                            ? "text-emerald-600"
                            : "text-gray-500"
                        }
                      >
                        {r.return_pickup_verified ? "✓" : "○"} Picked up by
                        shipper
                      </span>
                      <span
                        className={
                          r.store_received
                            ? "text-emerald-600"
                            : "text-gray-500"
                        }
                      >
                        {r.store_received ? "✓" : "○"} Received at store
                      </span>
                      {isReplacement && (
                        <span
                          className={
                            r.replacement_dispatched
                              ? "text-emerald-600"
                              : "text-gray-500"
                          }
                        >
                          {r.replacement_dispatched ? "✓" : "○"} Replacement
                          dispatched (automatic)
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex gap-2 flex-wrap mt-auto pt-4 border-t border-gray-100 dark:border-gray-800">
                  {r.has_chat && (
                    <button
                      onClick={() => setOpenRefundId(r.id)}
                      className={
                        "text-xs px-2.5 py-1 rounded flex items-center gap-1 font-medium " +
                        (r.chat_status === "queued"
                          ? "bg-amber-600 text-white hover:bg-amber-700"
                          : r.chat_status === "closed"
                          ? "bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-300"
                          : "bg-blue-600 text-white hover:bg-blue-700")
                      }
                    >
                      <MessageSquare className="w-3 h-3" />
                      {r.chat_status === "queued"
                        ? "Claim chat"
                        : r.chat_status === "closed"
                        ? "View closed chat"
                        : "Open chat"}
                    </button>
                  )}

                  {r.status === "requested" && (
                    <>
                      <button
                        disabled={busy === r.id}
                        onClick={() => review(r.id, "approve")}
                        className="text-xs px-3 py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 flex items-center gap-1.5 font-semibold transition-colors"
                      >
                        <Check className="w-3 h-3" /> Approve
                      </button>
                      <button
                        disabled={busy === r.id}
                        onClick={() => review(r.id, "reject")}
                        className="text-xs px-3 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-1.5 font-semibold transition-colors"
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                    </>
                  )}

                  {/* MONEY REFUND → manager uploads payment proof */}
                  {r.status === "approved" &&
                    r.resolution_type === "refund_amount" && (
                      <button
                        disabled={busy === r.id || !canPayMoney}
                        onClick={() => setPaymentModalId(r.id)}
                        title={
                          !canPayMoney
                            ? "You must scan the returned item at the store first."
                            : ""
                        }
                        className="text-xs px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5 font-semibold transition-colors"
                      >
                        <DollarSign className="w-3 h-3" />
                        {canPayMoney
                          ? "Upload Payment Proof"
                          : "Awaiting Return at Store"}
                      </button>
                    )}

                  {/* REPLACEMENT → no button, just a status line */}
                  {r.status === "approved" && isReplacement && (
                    <div className="mt-1 text-xs font-medium w-full text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                      {r.replacement_dispatched ? (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          Replacement dispatched automatically. No action
                          needed here.
                        </>
                      ) : r.store_received ? (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          Return received at store — replacement is being
                          dispatched automatically.
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          Waiting for the return to be scanned in at the store.
                          Dispatch will happen automatically.
                        </>
                      )}
                    </div>
                  )}

                  {/* MANAGER VIEW: Money refund receipt confirmation */}
                  {r.status === "paid" &&
                    r.resolution_type === "refund_amount" && (
                      <div className="mt-2 text-xs font-medium w-full">
                        {r.customer_confirmed ? (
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

                  {/* MANAGER VIEW: Replacement scan confirmation */}
                  {r.status === "paid" && isReplacement && (
                    <div className="mt-2 text-xs font-medium w-full">
                      {r.customer_confirmed_replacement ? (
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
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Payment Modal (money refunds only) */}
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