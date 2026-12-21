import { useEffect, useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Send, Loader2, X, Paperclip, MessageSquare, Lock, RotateCcw, FileText } from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

type Message = {
  id: string; sender: string; sender_name: string; sender_email: string;
  sender_role: string; text: string; image: string | null; created_at: string;
};
type Thread = {
  id: string; status: "queued" | "active" | "closed"; status_display: string;
  messages: Message[]; manager_name?: string | null;
  customer_name?: string; customer_email?: string;
};

export default function RefundChat({ refundId, onClose }: { refundId: number; onClose: () => void }) {
  const { t } = useTranslation();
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

  const load = async (isBackground = false) => {
    try {
      const { data } = await api.get(`/store/refunds/${refundId}/chat/`);
      setThread(data);
      setErr(""); // Clear errors on successful load
    } catch (e: any) {
      if (!isBackground) {
        setErr(e.response?.data?.error || "Failed to load chat. It may be closed or unavailable.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false); 
    const interval = setInterval(() => load(true), 5000); 
    return () => clearInterval(interval);
  }, [refundId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [thread?.messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!text.trim() && !image) || sending) return;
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
      setErr(e.response?.data?.error || t("common.could_not_submit_refund"));
    } finally {
      setSending(false);
    }
  };

  const endChat = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(`/store/refunds/${refundId}/chat/close/`);
      await load();
      if (isCustomer) onClose();
    } catch (e: any) {
      setErr(e.response?.data?.error || "Failed to close chat.");
    } finally {
      setBusy(false);
    }
  };

  const reopenChat = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(`/store/refunds/${refundId}/chat/reopen/`);
      await load();
    } catch (e: any) {
      setErr(e.response?.data?.error || t("common.could_not_cancel"));
    } finally {
      setBusy(false);
    }
  };

  const isClosed = thread?.status === "closed";
  const isQueued = thread?.status === "queued";

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-xl w-full max-w-lg h-[600px] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-600" />
            <div>
              <h5 className="text-sm font-bold">{t("chat.title")}</h5>
              {thread && (
                <p className="text-[10px] text-gray-500">
                  {isQueued ? t("chat.waiting") :
                   isClosed ? t("chat.closed") :
                   thread.manager_name ? `${t("chat.connected")} ${thread.manager_name}` :
                   t("chat.waiting")}
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50 dark:bg-gray-950/50">
          {loading ? (
            <div className="flex items-center justify-center h-full text-gray-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : !thread?.messages.length ? (
            <div className="flex flex-col items-center justify-center h-full text-center text-gray-400">
              <MessageSquare className="w-8 h-8 mb-2 opacity-50" />
              <p className="text-xs">{t("chat.no_messages")}</p>
              <p className="text-[10px] mt-1">{t("chat.start_conversation")}</p>
            </div>
          ) : (
            thread.messages.map((m) => {
              const mine = m.sender === user?.id || m.sender_email === user?.email;
              const isManagerMsg = m.sender_role === "order_manager";
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[75%] rounded-lg px-3 py-2 text-xs ${
                    mine ? "bg-blue-600 text-white" :
                    isManagerMsg ? "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700" :
                    "bg-gray-200 dark:bg-gray-800"
                  }`}>
                    {!mine && (
                      <p className="text-[10px] font-semibold mb-0.5 opacity-70">
                        {isManagerMsg ? `${t("chat.chat_with")} ${m.sender_name || m.sender_email}` : (m.sender_name || m.sender_email)}
                      </p>
                    )}
                    {m.image && (
                      m.image.endsWith('.pdf') ? (
                        <a href={m.image} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-blue-200 underline mb-1">
                           <FileText className="w-4 h-4" /> View Document
                        </a>
                      ) : (
                        <img src={m.image} alt="attachment" className="rounded mb-1 max-w-full max-h-40 object-cover" />
                      )
                    )}
                    {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                    <p className={`text-[9px] mt-1 ${mine ? "text-blue-100" : "text-gray-400"}`}>
                      {new Date(m.created_at).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Banner for closed/queued */}
        {isClosed && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border-t border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <Lock className="w-3 h-3 shrink-0" />
            <span className="flex-1">
              {isCustomer ? t("chat.customer_closed_banner") : t("chat.manager_closed_banner")}
            </span>
            <button onClick={reopenChat} disabled={busy} className="font-medium underline hover:no-underline flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> {t("chat.reopen")}
            </button>
          </div>
        )}

        {err && (
          <p className="px-4 py-1 text-[10px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border-t border-red-200 dark:border-red-900">{err}</p>
        )}

        {/* Input */}
        {!isClosed ? (
          <form onSubmit={send} className="p-3 border-t border-gray-200 dark:border-gray-800 flex items-center gap-2 bg-white dark:bg-gray-900">
            <input
              type="file"
              accept="image/*,.pdf,.doc,.docx"
              ref={inputFileRef}
              onChange={(e) => setImage(e.target.files?.[0] || null)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => inputFileRef.current?.click()}
              className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
              title={t("chat.attach")}
            >
              <Paperclip className="w-4 h-4" />
            </button>
            {image && (
              <span className="text-[10px] text-gray-500 max-w-[100px] truncate" title={image.name}>
                {image.name}
              </span>
            )}
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("chat.type_message")}
              className="flex-1 border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-2 text-xs bg-white dark:bg-gray-800 outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={sending || (!text.trim() && !image)}
              className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        ) : (
          <div className="p-3 border-t border-gray-200 dark:border-gray-800 text-center text-[11px] text-gray-400 bg-gray-50 dark:bg-gray-900">
            {t("chat.closed_placeholder")}
          </div>
        )}

        {/* End Chat button for customer */}
        {isCustomer && thread?.status === "active" && (
          <div className="px-3 pb-3 bg-white dark:bg-gray-900">
            <button
              onClick={endChat}
              disabled={busy}
              className="w-full py-1.5 text-[11px] text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded border border-red-200 dark:border-red-900 font-medium transition-colors"
            >
              {t("chat.end_chat")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}