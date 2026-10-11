import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../../api/axios";

export default function Blocked() {
  const navigate = useNavigate();
  const location = useLocation() as {
    state?: { reason?: string; support_email?: string; email?: string };
  };

  const reason = location.state?.reason || "Blocked by admin";
  const supportEmail = location.state?.support_email || "support@aistore.local";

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

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 py-4">
      <div className="bg-white p-5 rounded-xl shadow border border-gray-200 w-full max-w-md">
        
        {/* Compact Header Block */}
        <h1 className="text-xl font-extrabold text-red-600 text-center tracking-tight mb-2">
          Your account is blocked
        </h1>

        {/* Shrunk Info Box */}
        <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 mb-3 space-y-1 text-xs">
          <p className="text-gray-800">
            <span className="font-bold text-gray-900">Reason:</span> {reason}
          </p>
          <p className="text-gray-600 leading-normal">
            To appeal, send a message with a supporting document (national ID,
            passport, license). Our admin will review it at{" "}
            <span className="font-semibold text-blue-600 underline">{supportEmail}</span>.
          </p>
        </div>

        {sent ? (
          <div className="bg-green-50 border border-green-200 text-green-800 p-3 rounded-lg text-xs font-medium flex items-center gap-2">
            ✔ Your appeal has been sent. Please wait for admin approval.
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            {err && (
              <p className="text-red-600 text-xs bg-red-50 p-2 rounded-lg border border-red-200 font-medium">
                {err}
              </p>
            )}

            {/* Email Field Wrapper */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-0.5">
                Your email
              </label>
              <input
                type="email"
                value={email}
                placeholder="Enter your registration email"
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition"
              />
            </div>

            {/* Message Block Wrapper - Shrunk from rows={4} to rows={2} */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-0.5">
                Message to admin
              </label>
              <textarea
                value={message}
                placeholder="Explain your case to the system administrator..."
                onChange={(e) => setMessage(e.target.value)}
                required
                rows={2}
                className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition resize-none"
              />
            </div>

            {/* Styled File Upload Interface */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-0.5">
                Supporting document
              </label>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-bold file:bg-gray-100 file:text-gray-700 hover:file:bg-gray-200 file:cursor-pointer transition"
              />
            </div>

            {/* Compact Submit Button Node */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white py-2 rounded-lg text-sm font-bold transition hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50 shadow-sm"
            >
              {loading ? "Sending your appeal..." : "Send appeal"}
            </button>
          </form>
        )}

        {/* Tight Navigation Footer Element */}
        <div className="mt-4 flex justify-center border-t border-gray-100 pt-3">
          <button
            onClick={() => navigate("/login")}
            className="flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-blue-600 hover:underline transition"
          >
            ← Back to login
          </button>
        </div>

      </div>
    </div>
  );
}
