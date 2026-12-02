import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Lock, Eye, EyeOff, MapPin } from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function CompleteProfile() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshMe, isProfileReady } = useAuth();

  // If the user is already fully onboarded, redirect them
  useEffect(() => {
    if (user && isProfileReady) {
      navigate("/dashboard", { replace: true });
    }
  }, [user, isProfileReady, navigate]);

  // Show password fields if the user doesn't have a usable password (Telegram/Google users)
  const needsPassword = user && !user.has_usable_password;

  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    location: user?.location || "", // This holds the City/Country from IP
    password: "",
    confirm_password: "",
  });
  
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");

    if (needsPassword) {
      if (form.password.length < 6) {
        setErr(t("complete_profile.password_too_short"));
        return;
      }
      if (form.password !== form.confirm_password) {
        setErr(t("complete_profile.passwords_dont_match"));
        return;
      }
    }

    setLoading(true);
    try {
      const payload: any = {
        full_name: form.full_name,
        phone: form.phone,
        location: form.location,
      };

      if (needsPassword) {
        payload.password = form.password;
      }

      await api.post("/auth/profile/complete/", payload);
      await refreshMe();
      navigate("/dashboard", { replace: true });
    } catch (e: any) {
      const data = e.response?.data;
      const msg =
        data?.error ||
        (data?.password && data.password[0]) ||
        (data?.full_name && data.full_name[0]) ||
        (data?.phone && data.phone[0]) ||
        (data?.location && data.location[0]) ||
        t("complete_profile.failed_save");
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  // Custom labels for fields
  const fields: [keyof typeof form, string, string?][] = [
    ["full_name", t("complete_profile.full_name")],
    ["phone", t("complete_profile.phone")],
    [
      "location", 
      t("City / Region (e.g. Addis Ababa)"), 
      "We will pinpoint your exact delivery address on the map during checkout."
    ],
  ];

  return (
    <div className="min-h-screen w-full flex items-start md:items-center justify-center bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 px-4 py-8 md:py-12 overflow-y-auto transition-colors">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-sm p-6 md:p-8 my-auto"
      >
        <h4 className="text-2xl font-bold mb-1 text-gray-800 dark:text-gray-100">
          {t("complete_profile.title")}
        </h4>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          {t("complete_profile.subtitle")}
        </p>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-4 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
            {err}
          </p>
        )}

        {fields.map(([key, label, helperText]) => (
          <label key={key} className="block mb-4">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {label}
            </span>
            <input
              value={form[key] as string}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              required
              className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
            />
            {helperText && (
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1.5 flex items-start gap-1">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-500" />
                {helperText}
              </p>
            )}
          </label>
        ))}

        {needsPassword && (
          <div className="mt-4 p-4 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
            <p className="text-xs text-blue-700 dark:text-blue-300 mb-3">
              {t("complete_profile.set_password_note")}
            </p>

            <label className="block mb-3">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {t("complete_profile.password")}
              </span>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  required
                  minLength={6}
                  className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-10 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {t("complete_profile.confirm_password")}
              </span>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={form.confirm_password}
                  onChange={(e) =>
                    setForm({ ...form, confirm_password: e.target.value })
                  }
                  required
                  minLength={6}
                  className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-10 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
                />
              </div>
            </label>
          </div>
        )}

        <button
          disabled={loading}
          className="mt-6 w-full bg-blue-600 text-white py-2.5 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? t("complete_profile.saving") : t("complete_profile.save_continue")}
        </button>
      </form>
    </div>
  );
}