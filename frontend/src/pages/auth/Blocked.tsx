import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../../api/axios";
import { useTranslation } from "react-i18next";

export default function Blocked() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation() as {
    state?: { reason?: string; support_email?: string; email?: string };
  };
  
  const reason = location.state?.reason || "Blocked by admin";
  
  // ONLY use what the backend sent. No hardcoded fallback.
  const supportEmail = location.state?.support_email;

  const [email, setEmail] = useState(location.state?.email || "");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const form = new FormData();
      form.append("email", email);
      form.append("message", message);
      if (file) form.append("document", file);

      await api.post("/auth/appeal/", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setSent(true);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not send appeal.");
    } finally {
      setLoading(false);
    }
  };

  const gmailLink = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(supportEmail || "")}&su=${encodeURIComponent("Account Appeal - " + email)}&body=${encodeURIComponent("Hello Admin,\n\nMy account is blocked.\nEmail: " + email + "\n\nMessage: " + message)}`;

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-4 transition-colors">
      <div className="bg-white dark:bg-gray-900 p-5 rounded-xl shadow border border-gray-200 dark:border-gray-800 w-full max-w-md transition-colors">

        <h5 className="text-xl font-extrabold text-red-600 dark:text-red-400 text-center tracking-tight mb-2">
         {t("blocked.title")}
        </h5>

        <div className="bg-gray-50 dark:bg-gray-800/50 p-3 rounded-lg border border-gray-200 dark:border-gray-800 mb-3 space-y-1 text-xs">
          <p className="text-gray-800 dark:text-gray-200">
            <span className="font-bold text-gray-900 dark:text-gray-100">Reason:</span> {reason}
          </p>
          <p className="text-gray-600 dark:text-gray-400 leading-normal">
            {t("blocked.main")}
            {supportEmail && (
              <a 
                href={gmailLink}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-600 dark:text-blue-400 underline hover:text-blue-800 dark:hover:text-blue-300 transition-colors"
              >
                {supportEmail}
              </a>
            )}
            .
          </p>
        </div>

        {sent ? (
          <div className="bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 text-green-800 dark:text-green-300 p-3 rounded-lg text-xs font-medium flex items-center gap-2">
            ✔ {t("blocked.message")}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            {err && (
              <p className="text-red-600 dark:text-red-400 text-xs bg-red-50 dark:bg-red-950/40 p-2 rounded-lg border border-red-200 dark:border-red-900 font-medium">
                {err}
              </p>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-0.5">
               {t("blocked.email")}
              </label>
              <input
                type="email"
                value={email}
                placeholder={t("blocked.emailplace")}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-1.5 text-sm placeholder-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-0.5">
               {t("blocked.toadmin")}
              </label>
              <textarea
                value={message}
                placeholder={t("blocked.msgplace")}
                onChange={(e) => setMessage(e.target.value)}
                required
                rows={2}
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-lg px-3 py-1.5 text-sm placeholder-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-0.5">
                {t("blocked.doc")}
              </label>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-gray-500 dark:text-gray-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-bold file:bg-gray-100 dark:file:bg-gray-800 file:text-gray-700 dark:file:text-gray-200 hover:file:bg-gray-200 dark:hover:file:bg-gray-700 file:cursor-pointer transition"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white py-2 rounded-lg text-sm font-bold transition hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 shadow-sm"
            >
              {loading ? "Sending your appeal..." : "Send appeal"}
            </button>
          </form>
        )}

        <div className="mt-4 flex justify-center border-t border-gray-100 dark:border-gray-800 pt-3">
          <button
            onClick={() => navigate("/login")}
            className="flex items-center gap-1 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline transition"
          >
            ← {t("blocked.back")}
          </button>
        </div>
      </div>
    </div>
  );
}