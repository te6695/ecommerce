import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";
import api from "../../api/axios";

export default function ResetPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as any) || {};
  const email = state.email || "";
  const code = state.code || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  // Guard: if someone navigates here directly, kick them back
  if (!email || !code) {
    navigate("/forgot-password", { replace: true });
    return null;
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");

    if (password !== confirm) {
      setErr(t("password_reset.passwords_dont_match"));
      return;
    }
    if (password.length < 6) {
      setErr(t("password_reset.password_too_short"));
      return;
    }

    setLoading(true);
    try {
      await api.post("/auth/password/reset/confirm/", {
        email,
        code,
        new_password: password,
      });
      navigate("/login", { replace: true });
    } catch (e: any) {
      const data = e.response?.data;
      const msg =
        data?.code?.[0] ||
        data?.email?.[0] ||
        data?.new_password?.[0] ||
        data?.error ||
        data?.non_field_errors?.[0] ||
        t("password_reset.reset_failed");
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    "w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors";

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors">
      <form
        onSubmit={onSubmit}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm transition-colors"
      >
        <h1 className="text-2xl font-bold mb-2 text-center text-gray-800 dark:text-gray-100">
          {t("password_reset.title")}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 text-center">
          {t("password_reset.resetting_for")} <strong>{email}</strong>.
        </p>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
            {err}
          </p>
        )}

        <label className="block mb-3">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("auth.new_password")}
          </span>
          <div className="relative mt-1">
            <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className={inputCls}
            />
          </div>
        </label>

        <label className="block mb-4">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t("auth.confirm_new_password")}
          </span>
          <div className="relative mt-1">
            <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={6}
              className={inputCls}
            />
          </div>
        </label>

        <button
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? t("password_reset.resetting") : t("password_reset.reset_password")}
        </button>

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