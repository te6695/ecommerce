import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Eye,
  EyeOff,
} from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function ChangePassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshMe, logout } = useAuth();

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [err, setErr] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSuccess("");

    if (newPassword !== confirmPassword) {
      setErr(t("change_password.new_passwords_dont_match"));
      return;
    }
    if (newPassword.length < 6) {
      setErr(t("change_password.password_too_short"));
      return;
    }

    setSaving(true);
    try {
      await api.post("/auth/password/change/", {
        old_password: oldPassword,
        new_password: newPassword,
      });

      await refreshMe();

      setSuccess(t("change_password.changed_redirecting"));

      setTimeout(() => {
        if (!user) {
          navigate("/login");
        } else if (user.role === "customer") {
          navigate("/");
        } else {
          navigate("/staff/dashboard");
        }
      }, 900);
    } catch (e: any) {
      const d = e.response?.data;
      setErr(
        d?.error ||
          d?.old_password?.[0] ||
          d?.new_password?.[0] ||
          t("change_password.could_not_change")
      );
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4">
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm text-center">
          <p className="text-gray-600 dark:text-gray-400 text-sm mb-4">
            {t("auth.need_sign_in")}
          </p>
          <button
            onClick={() => navigate("/login")}
            className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700"
          >
            {t("auth.go_to_login")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm transition-colors">
        <h4 className="text-2xl font-bold mb-2 text-center text-gray-800 dark:text-gray-100">
          {t("change_password.title")}
        </h4>
        <p className="text-xs text-center text-gray-500 dark:text-gray-400 mb-6">
          {t("change_password.admin_required")}
        </p>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {err}
          </p>
        )}
        {success && (
          <p className="text-green-600 dark:text-green-400 text-sm mb-3 font-medium bg-green-50 dark:bg-green-950/40 p-2 rounded border border-green-200 dark:border-green-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> {success}
          </p>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <PasswordField
            label={t("change_password.current_password")}
            value={oldPassword}
            onChange={setOldPassword}
            show={showOld}
            onToggle={() => setShowOld((v) => !v)}
          />
          <PasswordField
            label={t("change_password.new_password")}
            value={newPassword}
            onChange={setNewPassword}
            show={showNew}
            onToggle={() => setShowNew((v) => !v)}
            minLength={6}
          />
          <PasswordField
            label={t("change_password.confirm_new_password")}
            value={confirmPassword}
            onChange={setConfirmPassword}
            show={showConfirm}
            onToggle={() => setShowConfirm((v) => !v)}
            minLength={6}
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-blue-600 text-white py-2 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> {t("change_password.updating")}
              </>
            ) : (
              t("change_password.update_password")
            )}
          </button>
        </form>

        <button
          onClick={() => {
            logout();
            navigate("/login");
          }}
          className="block mx-auto mt-4 text-xs text-gray-500 dark:text-gray-400 hover:underline"
        >
          {t("change_password.sign_out_instead")}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reusable password field with show/hide                              */
/* ------------------------------------------------------------------ */
function PasswordField({
  label,
  value,
  onChange,
  show,
  onToggle,
  minLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  minLength?: number;
}) {
  const { t } = useTranslation();
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
        {label}
      </span>
      <div className="relative mt-1">
        <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={minLength}
          className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-10 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
        />
        <button
          type="button"
          onClick={onToggle}
          className="absolute inset-y-0 right-0 px-3 flex items-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          title={show ? t("auth.hide_password") : t("auth.show_password")}
          aria-label={show ? t("auth.hide_password") : t("auth.show_password")}
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </label>
  );
}