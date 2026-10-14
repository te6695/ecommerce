import { useEffect, useState } from "react";
import {
  ReceiptText,
  Check,
  X,
  DollarSign,
  ImageOff,
  MessageSquare,
} from "lucide-react";
import api from "../../api/axios";
import RefundChat from "../customer/RefundChat";

type Refund = {
  id: number;
  order_id: string;
  user_email: string;
  reason: string;
  reason_type: "unfunctional" | "wrong_item";
  reason_type_display: string;
  amount: string;
  status: "requested" | "approved" | "rejected" | "paid";
  review_note: string;
  created_at: string;
  proof_image: string | null;
  has_chat: boolean;
  chat_status: "queued" | "active" | "closed" | null;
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

  // UI-only: IDs that the manager has closed/hidden from the current view
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/refunds/", {
        params: { status },
      });
      setRefunds(data);
      setErr("");
      // Reset hidden set on reload so fresh data shows up
      setHiddenIds(new Set());
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load refunds.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [status]);

  const review = async (
    id: number,
    action: "approve" | "reject" | "paid"
  ) => {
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

  // Filter out hidden cards (UI-only)
  const visibleRefunds = refunds.filter((r) => !hiddenIds.has(r.id));

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold">Refunds</h1>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as any)}
          className="border rounded px-2 py-1.5 text-sm bg-white dark:bg-gray-800 dark:border-gray-700"
        >
          <option value="requested">Requested</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="paid">Paid</option>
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
          {visibleRefunds.map((r) => (
            <div
              key={r.id}
              className="relative border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900"
            >
              {/* Close (UI-only) */}
              <button
                onClick={() => closeCard(r.id)}
                className="absolute top-2 right-2 p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                title="Close this card from view"
                aria-label="Close"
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
                      {r.user_email} ·{" "}
                      {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-sm">{r.amount} ETB</p>
                  <p className="text-[10px] text-gray-500 uppercase">
                    {r.status}
                  </p>
                </div>
              </div>

              <div className="mb-2">
                <span
                  className={
                    "inline-flex text-[11px] px-2 py-0.5 rounded font-medium " +
                    (r.reason_type === "unfunctional"
                      ? "bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                      : "bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300")
                  }
                >
                  {r.reason_type_display}
                </span>
              </div>

              <p className="text-xs mb-2 whitespace-pre-wrap">
                <b>Customer reason:</b> {r.reason}
              </p>

              <div className="mb-2">
                <p className="text-[11px] text-gray-500 mb-1">
                  Customer proof:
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

              <div className="flex gap-2 flex-wrap">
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

                {r.status === "approved" && (
                  <button
                    disabled={busy === r.id}
                    onClick={() => review(r.id, "paid")}
                    className="text-xs px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
                  >
                    <DollarSign className="w-3 h-3" /> Mark as paid
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {openRefundId !== null && (
        <RefundChat refundId={openRefundId} onClose={closeChat} />
      )}
    </div>
  );
}