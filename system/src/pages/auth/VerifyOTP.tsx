import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { KeyRound } from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function VerifyOTP() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshMe, mergeGuestCart } = useAuth();

  const state = (location.state as any) || {};
  const initialEmail = state.email || "";
  // "signup" | "reset"  (default to reset to preserve old behavior)
  const mode: "signup" | "reset" = state.mode === "signup" ? "signup" : "reset";

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const verifyUrl =
    mode === "signup"
      ? "/auth/signup/verify/"
      : "/auth/password/reset/verify/";

  const resendUrl =
    mode === "signup"
      ? "/auth/signup/resend/"
      : "/auth/password/reset/request/";

  const onVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setInfo("");
    setLoading(true);
    try {
      const { data } = await api.post(verifyUrl, { email, code });

      if (mode === "signup") {
        // tokens were returned → auto-login and continue
        localStorage.setItem("access_token", data.tokens.access);
        localStorage.setItem("refresh_token", data.tokens.refresh);
        await refreshMe();
        await mergeGuestCart();
        navigate("/complete-profile", { replace: true });
      } else {
        navigate("/reset-password", { state: { email, code } });
      }
    } catch (e: any) {
      const data = e.response?.data;
      const msg =
        data?.code?.[0] ||
        data?.email?.[0] ||
        data?.non_field_errors?.[0] ||
        data?.error ||
        t("verify_otp.invalid_expired");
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
      await api.post(resendUrl, { email });
      setInfo(t("verify_otp.new_code_sent"));
      setCode("");
    } catch (e: any) {
      setErr(e.response?.data?.error || t("verify_otp.could_not_resend"));
    } finally {
      setResending(false);
    }
  };

  const title =
    mode === "signup" ? t("verify_otp.title_signup") : t("verify_otp.title_reset");

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors">
      <form
        onSubmit={onVerify}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm transition-colors"
      >
        <h4 className="text-2xl font-bold mb-2 text-center text-gray-800 dark:text-gray-100">
          {title}
        </h4>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 text-center">
          {t("verify_otp.sent_to")} <strong>{email}</strong>.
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
            {t("auth.email")}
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
            {t("verify_otp.code_label")}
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
          {loading ? t("verify_otp.verifying") : t("verify_otp.verify")}
        </button>

        <div className="text-center mt-4">
          <button
            type="button"
            onClick={onResend}
            disabled={resending}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
          >
            {resending ? t("verify_otp.resending") : t("verify_otp.resend")}
          </button>
        </div>

        <p className="text-sm text-center mt-6 text-gray-600 dark:text-gray-400">
          <Link
            to="/login"
            className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
          >
            {t("auth.back_to_sign_in")}
          </Link>
        </p>
      </form>
    </div>
  );
}