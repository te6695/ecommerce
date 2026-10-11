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
  const [status, setStatus] = useState<"pending" | "approved" | "rejected" | "all">(
    "pending"
  );
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.get("/auth/appeals/", {
        params: { status },
      });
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
    <div className="p-8 max-w-5xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Account appeals</h1>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as any)}
          className="border rounded px-3 py-2 bg-white dark:bg-gray-800 dark:border-gray-700"
        >
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All</option>
        </select>
      </div>

      {err && (
        <p className="text-red-600 text-sm bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 mb-4">
          {err}
        </p>
      )}

      {loading && <p className="text-gray-500 text-center py-8">Loading…</p>}

      {!loading && appeals.length === 0 && (
        <p className="text-gray-500 text-center py-12">
          No {status !== "all" ? status : ""} appeals to show.
        </p>
      )}

      <div className="space-y-4">
        {appeals.map((a) => (
          <div
            key={a.id}
            className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-5 shadow-sm"
          >
            <div className="flex justify-between items-start mb-3">
              <div>
                <div className="font-semibold">{a.user_email}</div>
                <div className="text-sm text-gray-500">
                  {a.user_full_name || "—"} ·{" "}
                  {new Date(a.created_at).toLocaleString()}
                </div>
              </div>
              <span
                className={
                  "text-xs px-2 py-1 rounded font-medium " +
                  (a.status === "pending"
                    ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300"
                    : a.status === "approved"
                    ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
                    : "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300")
                }
              >
                {a.status}
              </span>
            </div>

            <p className="text-sm mb-3 whitespace-pre-wrap">{a.message}</p>

            {a.document_url && (
              <a
                href={a.document_url}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-blue-600 dark:text-blue-400 hover:underline"
              >
                📎 View supporting document
              </a>
            )}

            {a.status === "pending" && (
              <div className="mt-4 flex gap-2">
                <button
                  disabled={busy === a.id}
                  onClick={() => review(a.id, "approve")}
                  className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 disabled:opacity-50"
                >
                  {busy === a.id ? "Saving…" : "Approve & unblock"}
                </button>
                <button
                  disabled={busy === a.id}
                  onClick={() => review(a.id, "reject")}
                  className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700 disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            )}

            {a.review_note && (
              <p className="text-xs text-gray-500 mt-3 italic">
                Review note: {a.review_note}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}