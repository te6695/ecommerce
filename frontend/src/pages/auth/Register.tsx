import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mail, Lock, Eye, EyeOff, X, ShieldCheck, AlertTriangle } from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";
import { CredentialResponse, GoogleLogin } from "@react-oauth/google";

declare global {
  interface Window {
    onTelegramAuth: (user: any) => void;
  }
}

type Props = {
  isModal?: boolean;
  onClose?: () => void;
};

function useCountdown(targetDate: string | Date | null | undefined) {
  const [timeLeft, setTimeLeft] = useState<string>("");

  useEffect(() => {
    if (!targetDate) return;

    const interval = setInterval(() => {
      const now = new Date().getTime();
      const target = new Date(targetDate).getTime();
      const distance = target - now;

      if (distance < 0) {
        clearInterval(interval);
        setTimeLeft("");
        return;
      }

      const days = Math.floor(distance / (1000 * 60 * 60 * 24));
      const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);

      let formatted = "";
      if (days > 0) formatted += `${days}d `;
      if (hours > 0) formatted += `${hours}h `;
      if (minutes > 0) formatted += `${minutes}m `;
      formatted += `${seconds}s`;

      setTimeLeft(formatted);
    }, 1000);

    return () => clearInterval(interval);
  }, [targetDate]);

  return timeLeft;
}

export default function Register({ isModal, onClose }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { refreshMe, mergeGuestCart } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const [maintenance, setMaintenance] = useState<{ reason: string; schedule: string | null } | null>(null);
  const maintenanceCountdown = useCountdown(maintenance?.schedule || null);

  const TELEGRAM_BOT_NAME = "dbuis_bot";

  useEffect(() => {
    window.onTelegramAuth = async (user: any) => {
      setErr("");
      setLoading(true);
      try {
        const { data } = await api.post("/auth/telegram/login/", user);

        localStorage.setItem("access_token", data.tokens.access);
        localStorage.setItem("refresh_token", data.tokens.refresh);
        await refreshMe();
        await mergeGuestCart();

        navigate(data.is_new ? "/complete-profile" : "/dashboard");
      } catch (e: any) {
        const data = e.response?.data || {};
        if (data.block_type === "maintenance" || data.maintenance) {
          setMaintenance({ reason: data.block_reason || data.error, schedule: data.schedule || null });
          return;
        }
        if (data.block_type === "account_blocked" || data.blocked) {
          navigate("/blocked", {
            state: {
              block_type: "account_blocked",
              block_reason: data.block_reason || "Your account has been temporarily suspended.",
              support_email: data.support_email || "",
              email: data.email || email,
            },
          });
          return;
        }
        setErr(data.error || t("auth.telegram_signup_failed"));
      } finally {
        setLoading(false);
      }
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", TELEGRAM_BOT_NAME);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "8");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write phone");
    script.async = true;

    document.getElementById("telegram-login-container")?.appendChild(script);

    return () => {
      const container = document.getElementById("telegram-login-container");
      if (container) container.innerHTML = "";
    };
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      await api.post("/auth/signup/", { email, password });
      navigate("/verify-otp", {
        state: { email, mode: "signup" },
      });
    } catch (e: any) {
      const data = e.response?.data || {};
      if (data.block_type === "maintenance" || data.maintenance) {
        setMaintenance({ reason: data.block_reason || data.error, schedule: data.schedule || null });
        return;
      }
      const msg =
        data?.email?.[0] ||
        data?.password?.[0] ||
        data?.error ||
        t("auth.signup_failed");
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  const onGoogleSuccess = async (credentialResponse: CredentialResponse) => {
    if (!credentialResponse.credential) {
      setErr(t("auth.google_no_credential"));
      return;
    }
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/google/", {
        id_token: credentialResponse.credential,
      });
      localStorage.setItem("access_token", data.tokens.access);
      localStorage.setItem("refresh_token", data.tokens.refresh);
      await refreshMe();
      await mergeGuestCart();
      navigate(data.is_new ? "/complete-profile" : "/dashboard");
    } catch (e: any) {
      const data = e.response?.data || {};
      if (data.block_type === "maintenance" || data.maintenance) {
        setMaintenance({ reason: data.block_reason || data.error, schedule: data.schedule || null });
        return;
      }
      if (data.block_type === "account_blocked" || data.blocked) {
        navigate("/blocked", {
          state: {
            block_type: "account_blocked",
            block_reason: data.block_reason || "Your account has been temporarily suspended.",
            support_email: data.support_email || "",
            email: data.email || email,
          },
        });
        return;
      }
      const msg =
        data?.error ||
        (typeof data === "string" ? t("auth.server_error") : JSON.stringify(data)) ||
        t("auth.google_signup_failed");
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  // --- RENDER: MAINTENANCE MODE ---
  if (maintenance) {
    return (
      <div className={`w-full ${isModal ? '' : 'min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12'}`}>
        <div className="bg-white dark:bg-gray-900 w-full p-8 rounded-xl shadow-sm max-w-sm text-center relative">
          {!isModal && (
            <button onClick={() => navigate("/")} className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700">
              <X className="w-5 h-5" />
            </button>
          )}
          <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Signups Paused</h3>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">{maintenance.reason}</p>
          
          {maintenance.schedule && maintenanceCountdown && (
            <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg flex flex-col items-center">
              <span className="text-xs text-gray-500 uppercase tracking-wide mb-1">Expected Back Online In</span>
              <span className="text-2xl font-mono font-bold text-blue-600 dark:text-blue-400">{maintenanceCountdown}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- RENDER: STANDARD REGISTRATION ---
  return (
    <div className={`w-full ${isModal ? '' : 'min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors'}`}>
      <div className={`bg-white dark:bg-gray-900 w-full transition-colors ${isModal ? 'p-6 sm:p-8' : 'border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm max-w-sm relative'}`}>

        {!isModal && (
          <button onClick={() => navigate("/")} className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        )}
        
        <div
          role="note"
          aria-label="Your information is protected"
          tabIndex={0}
          className="flex items-center justify-center w-full gap-2 text-sm text-gray-600 dark:text-gray-300"
        >
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{t("nav.info")}</span>
        </div>

        <h5 className="text-2xl font-bold mb-6 text-center text-gray-800 dark:text-gray-100">
            {t("auth.create_account")}
        </h5>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
            {err}
          </p>
        )}

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              {t("auth.email")}
            </label>
            <div className="relative mt-1">
              <Mail className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              {t("auth.password")}
            </label>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-10 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                title={showPassword ? t("auth.hide_password") : t("auth.show_password")}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white py-2 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? t("auth.creating_account") : t("auth.sign_up")}
          </button>
        </form>

        <div className="relative my-6 flex items-center justify-center">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-200 dark:border-gray-800"></div>
          </div>
          <span className="relative bg-white dark:bg-gray-900 px-3 text-xs uppercase text-gray-400 dark:text-gray-500 font-medium transition-colors">
            {t("auth.or_sign_up_with")}
          </span>
        </div>

        <div className="flex flex-col items-center gap-3 w-full">
          <GoogleLogin
            onSuccess={onGoogleSuccess}
            onError={() => setErr(t("auth.google_signup_failed"))}
            text="signup_with"
            theme="outline"
            shape="rectangular"
            width="320"
          />
          <div id="telegram-login-container" className="flex justify-center w-full"></div>
        </div>

        <p className="text-sm text-center mt-6 text-gray-600 dark:text-gray-400">
          {t("auth.already_have_account")}{" "}
          {isModal ? (
            <button
              onClick={() => {
                const p = new URLSearchParams(window.location.search);
                p.set("auth", "login");
                navigate({ pathname: "/", search: p.toString() });
              }}
              className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
            >
              {t("auth.sign_in")}
            </button>
          ) : (
            <Link to="/login" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
              {t("auth.sign_in")}
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}