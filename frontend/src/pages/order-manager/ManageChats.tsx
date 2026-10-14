import { useEffect, useState } from "react";
import {
  MessageSquare,
  Loader2,
  UserCheck,
  Clock,
  RefreshCw,
  Lock,
} from "lucide-react";
import api from "../../api/axios";
import RefundChat from "../customer/RefundChat";

type Thread = {
  id: string;
  refund: number;
  order_id: string;
  status: "queued" | "active" | "closed";
  status_display: string;
  customer_name: string;
  customer_email: string;
  manager_name?: string | null;
  assigned_manager?: string | null;
  created_at: string;
  updated_at: string;
};

type Scope = "queue" | "mine" | "active" | "closed" | "all";

export default function ManageChats() {
  const [scope, setScope] = useState<Scope>("queue");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [openRefundId, setOpenRefundId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/store/manage/chats/", {
        params: { scope },
      });
      setThreads(data);
      setErr("");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load chats.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
    // eslint-disable-next-line
  }, [scope]);

  const openThread = (refundId: number) => {
    setOpenRefundId(refundId);
  };

  const closeChat = () => {
    setOpenRefundId(null);
    load();
  };

  const tabs: { key: Scope; label: string; hint: string }[] = [
    { key: "queue", label: "Waiting", hint: "Not yet assigned" },
    { key: "mine", label: "Mine", hint: "Assigned to you" },
    { key: "active", label: "In progress", hint: "All active chats" },
    { key: "closed", label: "Closed", hint: "Ended conversations" },
    { key: "all", label: "All", hint: "Every thread" },
  ];

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">Chat Queue</h1>
          <span className="text-xs bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-2 py-0.5 rounded-full">
            {threads.length}
          </span>
        </div>
        <button
          onClick={load}
          className="border rounded px-3 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-800 dark:border-gray-700 flex items-center gap-1"
        >
          <RefreshCw size={12} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setScope(t.key)}
            title={t.hint}
            className={
              "px-3 py-1.5 rounded-full text-xs font-medium transition-colors " +
              (scope === t.key
                ? "bg-blue-600 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700")
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {err && (
        <p className="text-red-600 text-xs mb-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2">
          {err}
        </p>
      )}

      {loading ? (
        <p className="text-gray-500 text-sm flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading chats…
        </p>
      ) : threads.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 rounded-lg">
          <MessageSquare className="w-8 h-8 text-gray-400 mx-auto mb-2" />
          <p className="text-gray-500 text-sm">
            {scope === "queue"
              ? "No customers waiting. Queue is empty."
              : `No chats in this scope.`}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {threads.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-full bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0 text-xs font-bold">
                  {(t.customer_name || t.customer_email || "?")
                    .charAt(0)
                    .toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm truncate">
                    {t.customer_name || t.customer_email}
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    Order #{t.order_id.slice(0, 8)} ·{" "}
                    {new Date(t.created_at).toLocaleString()}
                    {t.manager_name ? ` · ${t.manager_name}` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={t.status} label={t.status_display} />

                <button
                  onClick={() => openThread(t.refund)}
                  className={
                    "text-xs px-3 py-1.5 rounded font-medium flex items-center gap-1 " +
                    (t.status === "queued"
                      ? "bg-amber-600 text-white hover:bg-amber-700"
                      : t.status === "closed"
                      ? "bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-300"
                      : "bg-blue-600 text-white hover:bg-blue-700")
                  }
                >
                  {t.status === "queued" ? (
                    <>
                      <UserCheck size={12} /> Claim & reply
                    </>
                  ) : t.status === "closed" ? (
                    <>
                      <Lock size={12} /> View
                    </>
                  ) : (
                    <>
                      <MessageSquare size={12} /> Open
                    </>
                  )}
                </button>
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

function StatusBadge({ status, label }: { status: string; label?: string }) {
  const map: Record<string, { cls: string; fallback: string; icon?: any }> = {
    queued: {
      cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
      fallback: "Waiting",
      icon: Clock,
    },
    active: {
      cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
      fallback: "Active",
    },
    closed: {
      cls: "bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-400",
      fallback: "Closed",
      icon: Lock,
    },
  };
  const cfg = map[status] || map.closed;
  const Icon = cfg.icon;
  return (
    <span
      className={
        "text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase flex items-center gap-1 " +
        cfg.cls
      }
    >
      {Icon && <Icon size={9} />}
      {label || cfg.fallback}
    </span>
  );
}