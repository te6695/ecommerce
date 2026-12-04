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
  Inbox,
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
  
  // NEW FIELDS for the scan flow
  return_pickup_verified: boolean;
  store_received: boolean;
  replacement_dispatched: boolean;
  customer_confirmed_replacement: boolean;
};

export default function ManageRefunds() {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [status, setStatus] = useState<"requested" | "approved" | "rejected" | "paid" | "all">("requested");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [openRefundId, setOpenRefundId] = useState<number | null>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());

  // Payment Modal State
  const [paymentModalId, setPaymentModalId] = useState<number | null>(null);
  const [paymentRef, setPaymentRef] = useState("");
  const [paymentProof, setPaymentProof] = useState<File | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/refunds/", { params: { status } });
      setRefunds(data);
      setErr("");
      setHiddenIds(new Set());
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load refunds.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [status]);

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
        headers: { "Content-Type": "multipart/form-data" }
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

  const handleDispatchReplacement = async (id: number) => {
    const tracking = prompt("Enter Courier Tracking Number (optional):") || "";
    const note = prompt("Note (optional):") || "";

    setBusy(id);
    try {
      await api.post(`/store/manage/refunds/${id}/review/`, { 
        action: "dispatch_replacement", 
        tracking_no: tracking,
        note 
      });
      load();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not dispatch replacement.");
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
      <div className="flex items-center justify-between mb-4">
        <h5 className="text-xl font-bold">Refunds</h5>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as any)}
          className="border rounded px-2 py-1.5 text-sm bg-white dark:bg-gray-800 dark:border-gray-700"
        >
          <option value="requested">Requested</option>
          <option value="approved">Approved (Needs Fulfillment)</option>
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
        <div className="space-y-2">
          {visibleRefunds.map((r) => {
            // Can only pay or dispatch if the store has received the item
            const canFulfill = r.store_received;

            return (
              <div
                key={r.id}
                className="relative border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900"
              >
                <button
                  onClick={() => closeCard(r.id)}
                  className="absolute top-2 right-2 p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                  title="Close this card from view"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-start justify-between mb-2 pr-8">
                  <div className="flex items-start gap-2 min-w-0">
                    <ReceiptText className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-sm">
                        Order #{r.order_id.slice(0, 8)}
                      </p>
                      <p className="text-[11px] text-gray-500 truncate">
                        {r.user_email} · {new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-bold text-sm">{r.amount} ETB</p>
                    <p className="text-[10px] text-gray-500 uppercase">{r.status}</p>
                  </div>
                </div>

                <div className="mb-2 flex items-center gap-2">
                  <span
                    className={
                      "inline-flex text-[11px] px-2 py-0.5 rounded font-medium " +
                      (r.reason_type === "unfunctional" || r.reason_type === "damaged"
                        ? "bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                        : "bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300")
                    }
                  >
                    {r.reason_type_display}
                  </span>
                  <span className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
                    Wants: {r.resolution_type === "replacement" ? "Replacement" : "Money"}
                  </span>
                </div>

                <p className="text-xs mb-2 whitespace-pre-wrap">
                  <b>Customer reason:</b> {r.reason}
                </p>

                <div className="mb-2">
                  <p className="text-[11px] text-gray-500 mb-1">Customer proof:</p>
                  {r.proof_image ? (
                    <a href={r.proof_image} target="_blank" rel="noopener noreferrer" className="inline-block">
                      <img
                        src={r.proof_image}
                        alt="Refund proof"
                        className="w-28 h-28 object-cover rounded border border-gray-200 dark:border-gray-700 hover:opacity-80 transition-opacity"
                      />
                    </a>
                  ) : (
                    <div className="w-28 h-28 flex items-center justify-center rounded border border-dashed border-gray-300 dark:border-gray-700 text-gray-400">
                      <ImageOff className="w-6 h-6" />
                    </div>
                  )}
                </div>

                {r.review_note && (
                  <p className="text-[11px] text-gray-500 italic mb-2">
                    Note: {r.review_note}
                  </p>
                )}

                {/* PROGRESS TRACKER FOR APPROVED REFUNDS */}
                {r.status === "approved" && (
                  <div className="mb-3 mt-3 p-2 bg-blue-50 dark:bg-blue-950/20 rounded border border-blue-100 dark:border-blue-900 text-[11px]">
                    <p className="font-semibold text-blue-800 dark:text-blue-300 mb-1">Refund Progress</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <span className={r.return_pickup_verified ? "text-emerald-600" : "text-gray-500"}>
                        {r.return_pickup_verified ? "✓" : "○"} Picked up by shipper
                      </span>
                      <span className={r.store_received ? "text-emerald-600" : "text-gray-500"}>
                        {r.store_received ? "✓" : "○"} Received at store
                      </span>
                      {r.resolution_type === "replacement" && (
                        <span className={r.replacement_dispatched ? "text-emerald-600" : "text-gray-500"}>
                          {r.replacement_dispatched ? "✓" : "○"} Replacement dispatched
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex gap-2 flex-wrap mt-3">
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
                      {r.chat_status === "queued" ? "Claim chat" : r.chat_status === "closed" ? "View closed chat" : "Open chat"}
                    </button>
                  )}

                  {r.status === "requested" && (
                    <>
                      <button
                        disabled={busy === r.id}
                        onClick={() => review(r.id, "approve")}
                        className="text-xs px-2.5 py-1 rounded bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" /> Approve
                      </button>
                      <button
                        disabled={busy === r.id}
                        onClick={() => review(r.id, "reject")}
                        className="text-xs px-2.5 py-1 rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 flex items-center gap-1"
                      >
                        <X className="w-3 h-3" /> Reject
                      </button>
                    </>
                  )}

                  {r.status === "approved" && r.resolution_type === "refund_amount" && (
                    <button
                      disabled={busy === r.id || !canFulfill}
                      onClick={() => setPaymentModalId(r.id)}
                      title={!canFulfill ? "You must scan the returned item at the store first." : ""}
                      className="text-xs px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
                    >
                      <DollarSign className="w-3 h-3" /> 
                      {canFulfill ? "Upload Payment Proof" : "Awaiting Return"}
                    </button>
                  )}

                  {r.status === "approved" && r.resolution_type === "replacement" && (
                    <button
                      disabled={busy === r.id || !canFulfill}
                      onClick={() => handleDispatchReplacement(r.id)}
                      title={!canFulfill ? "You must scan the returned item at the store first." : ""}
                      className="text-xs px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1"
                    >
                      <Truck className="w-3 h-3" /> 
                      {canFulfill ? "Dispatch Replacement" : "Awaiting Return"}
                    </button>
                  )}
                  
                  {/* MANAGER VIEW: See if customer confirmed */}
                  {r.status === "paid" && r.resolution_type === "refund_amount" && (
                    <div className="mt-2 text-xs font-medium w-full">
                      {r.customer_confirmed ? (
                        <p className="text-green-600 flex items-center gap-1"><CheckCircle2 size={14}/> Customer confirmed receiving money.</p>
                      ) : (
                        <p className="text-amber-600 flex items-center gap-1"><Clock size={14}/> Waiting for customer to confirm receipt.</p>
                      )}
                    </div>
                  )}

                  {r.status === "paid" && r.resolution_type === "replacement" && (
                    <div className="mt-2 text-xs font-medium w-full">
                      {r.customer_confirmed_replacement ? (
                        <p className="text-green-600 flex items-center gap-1"><CheckCircle2 size={14}/> Customer confirmed receiving replacement.</p>
                      ) : (
                        <p className="text-amber-600 flex items-center gap-1"><Clock size={14}/> Waiting for customer to scan and confirm receipt.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Payment Modal */}
      {paymentModalId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-lg p-5 w-full max-w-sm">
            <h3 className="font-bold text-lg mb-3">Upload Payment Proof</h3>
            <p className="text-xs text-gray-500 mb-3">You must upload a screenshot so the customer can verify.</p>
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
              <button onClick={() => setPaymentModalId(null)} className="px-3 py-1.5 text-sm border rounded">Cancel</button>
              <button onClick={submitPayment} disabled={busy === paymentModalId} className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded">Submit</button>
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