import { useEffect, useState, useRef } from "react";
import {
  Send,
  Loader2,
  X,
  Paperclip,
  MessageSquare,
  Lock,
  RotateCcw,
} from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

type Message = {
  id: string;
  sender: string;
  sender_name: string;
  sender_email: string;
  sender_role: string;
  text: string;
  image: string | null;
  created_at: string;
};

type Thread = {
  id: string;
  status: "queued" | "active" | "closed";
  status_display: string;
  messages: Message[];
  manager_name?: string | null;
  customer_name?: string;
  customer_email?: string;
};

export default function RefundChat({
  refundId,
  onClose,
}: {
  refundId: number;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [thread, setThread] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputFileRef = useRef<HTMLInputElement>(null);

  const isCustomer = user?.role === "customer";
  const isManager = user?.role === "order_manager";

  const load = async () => {
    try {
      const { data } = await api.get(`/store/refunds/${refundId}/chat/`);
      setThread(data);
      setErr("");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not load chat.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
    // eslint-disable-next-line
  }, [refundId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [thread?.messages.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !image) return;
    setSending(true);
    setErr("");
    try {
      const fd = new FormData();
      if (text.trim()) fd.append("text", text.trim());
      if (image) fd.append("image", image);
      await api.post(`/store/refunds/${refundId}/chat/`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setText("");
      setImage(null);
      if (inputFileRef.current) inputFileRef.current.value = "";
      await load();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  // Manager ends the conversation
  const closeConversation = async () => {
    if (
      !confirm(
        "End this conversation?\n\n" +
          "The customer will not be able to send new messages until they " +
          "reopen the chat."
      )
    )
      return;
    setBusy(true);
    try {
      await api.post(`/store/refunds/${refundId}/chat/close/`);
      await load();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not close chat.");
    } finally {
      setBusy(false);
    }
  };

  // Customer reopens a closed conversation
  const reopenConversation = async () => {
    if (
      !confirm(
        "Reopen this conversation?\n\n" +
          "A manager will be notified that you have more questions."
      )
    )
      return;
    setBusy(true);
    try {
      await api.post(`/store/refunds/${refundId}/chat/reopen/`);
      await load();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not reopen chat.");
    } finally {
      setBusy(false);
    }
  };

  const isClosed = thread?.status === "closed";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-gray-900 rounded-lg shadow-xl border border-gray-200 dark:border-gray-800 w-full max-w-lg h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-600" />
            <div>
              <h2 className="font-bold text-sm">Refund chat</h2>
              {thread?.status === "queued" && (
                <p className="text-[11px] text-amber-600 flex items-center gap-1">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  Waiting for an order manager…
                </p>
              )}
              {thread?.status === "active" && (
                <p className="text-[11px] text-emerald-600">
                  {isCustomer && thread.manager_name
                    ? `Connected with ${thread.manager_name}`
                    : `Chat with ${thread.customer_name || "customer"}`}
                </p>
              )}
              {isClosed && (
                <p className="text-[11px] text-gray-500 flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Conversation closed
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            {/* Manager: end conversation */}
            {isManager && !isClosed && (
              <button
                onClick={closeConversation}
                disabled={busy}
                className="text-[11px] px-2.5 py-1 rounded border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50 flex items-center gap-1"
                title="End the conversation"
              >
                <Lock className="w-3 h-3" />
                End chat
              </button>
            )}

            {/* Customer: reopen a closed conversation */}
            {isCustomer && isClosed && (
              <button
                onClick={reopenConversation}
                disabled={busy}
                className="text-[11px] px-2.5 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
                title="Reopen the conversation"
              >
                <RotateCcw className="w-3 h-3" />
                Reopen
              </button>
            )}

            <button
              onClick={onClose}
              className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
              aria-label="Close chat"
            >
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50 dark:bg-gray-950"
        >
          {loading ? (
            <p className="text-xs text-gray-500 flex items-center gap-2">
              <Loader2 className="w-3 h-3 animate-spin" /> Loading chat…
            </p>
          ) : !thread || thread.messages.length === 0 ? (
            <div className="text-center text-xs text-gray-500 mt-8">
              <p>No messages yet.</p>
              <p className="mt-1">
                {isCustomer
                  ? "Describe the issue below."
                  : "Start the conversation with the customer."}
              </p>
            </div>
          ) : (
            thread.messages.map((m) => {
              const mine = m.sender === user?.id;
              return (
                <div
                  key={m.id}
                  className={"flex " + (mine ? "justify-end" : "justify-start")}
                >
                  <div
                    className={
                      "max-w-[80%] rounded-lg px-3 py-2 text-sm " +
                      (mine
                        ? "bg-blue-600 text-white"
                        : "bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700")
                    }
                  >
                    <p className="text-[10px] opacity-70 mb-0.5">
                      {m.sender_name || m.sender_email} ·{" "}
                      {new Date(m.created_at).toLocaleTimeString()}
                    </p>
                    {m.text && (
                      <p className="whitespace-pre-wrap break-words">
                        {m.text}
                      </p>
                    )}
                    {m.image && (
                      <a
                        href={m.image}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <img
                          src={m.image}
                          alt="attachment"
                          className="mt-2 rounded max-w-full max-h-64 cursor-zoom-in"
                        />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Closed banner for the customer */}
        {isClosed && isCustomer && (
          <div className="px-4 py-2 text-[11px] text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
            <span>
              The manager has ended this conversation. Reopen it if you have
              more questions.
            </span>
          </div>
        )}

        {/* Closed banner for the manager */}
        {isClosed && isManager && (
          <div className="px-4 py-2 text-[11px] text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700">
            You closed this conversation. The customer may reopen it later.
          </div>
        )}

        {/* Error banner */}
        {err && (
          <p className="px-4 py-2 text-red-600 text-xs bg-red-50 dark:bg-red-950/40 border-t border-red-200 dark:border-red-900">
            {err}
          </p>
        )}

        {/* Composer */}
        <form
          onSubmit={send}
          className="border-t border-gray-200 dark:border-gray-800 p-3"
        >
          {image && (
            <div className="mb-2 flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 rounded px-2 py-1">
              <span className="truncate">
                📎 {image.name} ({Math.round(image.size / 1024)} KB)
              </span>
              <button
                type="button"
                onClick={() => {
                  setImage(null);
                  if (inputFileRef.current) inputFileRef.current.value = "";
                }}
                className="text-red-500 hover:underline ml-2 shrink-0"
              >
                remove
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                isClosed
                  ? isCustomer
                    ? "Reopen the chat to send a message."
                    : "This conversation is closed."
                  : "Type your message…"
              }
              rows={1}
              disabled={isClosed}
              className="flex-1 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 text-sm resize-none focus:ring-1 focus:ring-blue-500 focus:outline-none disabled:opacity-50"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(e as any);
                }
              }}
            />

            <input
              ref={inputFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setImage(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              onClick={() => inputFileRef.current?.click()}
              disabled={isClosed}
              className="p-2 rounded border border-gray-300 dark:border-gray-700 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
              title="Attach an image"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="submit"
              disabled={sending || isClosed || (!text.trim() && !image)}
              className="bg-blue-600 text-white rounded-lg px-3 py-2 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Send"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}