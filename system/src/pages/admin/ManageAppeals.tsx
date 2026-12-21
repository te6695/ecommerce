import { useEffect, useState } from "react";
import api from "../../api/axios";

type Appeal = {
  id: number;
  user_email: string;
  user_full_name: string;
  message: string;
  document_url: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  review_note: string;
  reviewed_by_email: string | null;
};

export default function ManageAppeals() {
  const [appeals, setAppeals] = useState<Appeal[]>([]);
  const [status, setStatus] = useState<
    "pending" | "approved" | "rejected" | "all"
  >("pending");
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.get("/auth/appeals/", { params: { status } });
      setAppeals(data);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load appeals.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [status]);

  const review = async (id: number, action: "approve" | "reject") => {
    const note =
      action === "approve"
        ? "Approved — user unblocked"
        : "Rejected — account stays blocked";
    setBusy(id);
    try {
      await api.post(`/auth/appeals/${id}/review/`, { action, note });
      await load();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not save decision.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="w-full p-3 md:p-6 transition-colors">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <h5 className="text-lg md:text-xl font-bold">Account appeals</h5>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as any)}
          className="border rounded px-2.5 py-1.5 text-sm bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:ring-1 focus:ring-blue-500 outline-none w-full sm:w-auto"
        >
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All</option>
        </select>
      </div>

      {err && (
        <p className="text-red-600 dark:text-red-400 text-xs md:text-sm bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 mb-3">
          {err}
        </p>
      )}

      {loading && (
        <p className="text-gray-500 dark:text-gray-400 text-center text-sm py-8">
          Loading…
        </p>
      )}

      {!loading && appeals.length === 0 && (
        <div className="text-center py-12 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-800 rounded-lg">
          <p className="text-gray-500 dark:text-gray-400 text-sm">
            No {status !== "all" ? status : ""} appeals to show.
          </p>
        </div>
      )}

      <div className="space-y-2">
        {appeals.map((a) => (
          <div
            key={a.id}
            className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-4 shadow-sm"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="min-w-0">
                <p className="font-semibold text-sm truncate">
                  {a.user_email}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {a.user_full_name || "—"} ·{" "}
                  {new Date(a.created_at).toLocaleString()}
                </p>
              </div>
              <span
                className={
                  "text-[10px] px-2 py-0.5 rounded font-semibold uppercase whitespace-nowrap shrink-0 " +
                  (a.status === "pending"
                    ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300"
                    : a.status === "approved"
                    ? "bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-300"
                    : "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300")
                }
              >
                {a.status}
              </span>
            </div>

            {/* Message */}
            <p className="text-xs md:text-sm mb-2 whitespace-pre-wrap break-words">
              {a.message}
            </p>

            {/* Document */}
            {a.document_url && (
              <a
                href={a.document_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline mb-2"
              >
                📎 View supporting document
              </a>
            )}

            {/* Actions */}
            {a.status === "pending" && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  disabled={busy === a.id}
                  onClick={() => review(a.id, "approve")}
                  className="bg-green-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-green-700 disabled:opacity-50 transition-colors"
                >
                  {busy === a.id ? "Saving…" : "Approve & unblock"}
                </button>
                <button
                  disabled={busy === a.id}
                  onClick={() => review(a.id, "reject")}
                  className="bg-red-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  Reject
                </button>
              </div>
            )}

            {/* Review note */}
            {a.review_note && (
              <p className="text-[11px] text-gray-500 dark:text-gray-400 italic mt-2">
                Review note: {a.review_note}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}