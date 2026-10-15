import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import api from "../../api/axios";

export default function VerifyOTP() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialEmail = (location.state as any)?.email || "";

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const onVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setInfo("");
    setLoading(true);
    try {
      await api.post("/auth/password/reset/verify/", { email, code });
      // Only AFTER backend confirms OTP is valid → go to reset page
      navigate("/reset-password", { state: { email, code } });
    } catch (e: any) {
      const data = e.response?.data;
      const msg =
        data?.code?.[0] ||
        data?.email?.[0] ||
        data?.non_field_errors?.[0] ||
        data?.error ||
        "Invalid or expired code.";
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  const onResend = async () => {
    setErr("");
    setInfo("");
    setResending(true);
    try {
      await api.post("/auth/password/reset/request/", { email });
      setInfo("A new code has been sent to your email.");
      setCode("");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not resend code.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors">
      <form
        onSubmit={onVerify}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm transition-colors"
      >
        <h1 className="text-2xl font-bold mb-2 text-center text-gray-800 dark:text-gray-100">
          Verify your code
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 text-center">
          We sent a 6-digit code to <strong>{email}</strong>.
        </p>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
            {err}
          </p>
        )}
        {info && (
          <p className="text-green-700 dark:text-green-400 text-sm mb-3 font-medium bg-green-50 dark:bg-green-950/40 p-2 rounded border border-green-200 dark:border-green-900">
            {info}
          </p>
        )}

        <label className="block mb-3">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Email
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
          />
        </label>

        <label className="block mb-4">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            6-digit code
          </span>
          <div className="relative mt-1">
            <KeyRound className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
            <input
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              required
              inputMode="numeric"
              placeholder="123456"
              className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors tracking-[0.3em] font-mono"
            />
          </div>
        </label>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Verifying..." : "Verify code"}
        </button>

        <div className="text-center mt-4">
          <button
            type="button"
            onClick={onResend}
            disabled={resending}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
          >
            {resending ? "Sending..." : "Resend code"}
          </button>
        </div>

        <p className="text-sm text-center mt-6 text-gray-600 dark:text-gray-400">
          <Link
            to="/login"
            className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
          >
            Back to sign in
          </Link>
        </p>
      </form>
    </div>
  );
}