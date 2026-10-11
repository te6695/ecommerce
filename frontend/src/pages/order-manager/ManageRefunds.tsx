import { useEffect, useState } from "react";
import { ReceiptText, Check, X, DollarSign, ImageOff } from "lucide-react";
import api from "../../api/axios";

type Refund = {
  id: number;
  order_id: string;
  user_email: string;
  reason: string;
  amount: string;
  status: "requested" | "approved" | "rejected" | "paid";
  review_note: string;
  created_at: string;
  proof_image: string | null;   // NEW
};

export default function ManageRefunds() {
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [status, setStatus] = useState<
    "requested" | "approved" | "rejected" | "paid" | "all"
  >("requested");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/refunds/", {
        params: { status },
      });
      setRefunds(data);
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
      ) : refunds.length === 0 ? (
        <p className="text-gray-500 text-sm">No {status} refunds.</p>
      ) : (
        <div className="space-y-2">
          {refunds.map((r) => (
            <div
              key={r.id}
              className="border border-gray-200 dark:border-gray-800 rounded-lg p-3 bg-white dark:bg-gray-900"
            >
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-start gap-2">
                  <ReceiptText className="w-4 h-4 text-gray-400 mt-0.5" />
                  <div>
                    <p className="font-medium text-sm">
                      Order #{r.order_id.slice(0, 8)}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {r.user_email} ·{" "}
                      {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-bold text-sm">{r.amount} ETB</p>
                  <p className="text-[10px] text-gray-500 uppercase">
                    {r.status}
                  </p>
                </div>
              </div>

              {/* Reason */}
              <p className="text-xs mb-2 whitespace-pre-wrap">
                <b>Reason:</b> {r.reason}
              </p>

              {/* Proof image */}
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

              {r.status === "requested" && (
                <div className="flex gap-2">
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
                </div>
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
          ))}
        </div>
      )}
    </div>
  );
}