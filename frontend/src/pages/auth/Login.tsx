import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mail, Lock, Eye, EyeOff, ShieldCheck, X, AlertTriangle, Clock } from "lucide-react";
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

function useCountdown(targetDate: string | Date | number | null | undefined) {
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

export default function Login({ isModal, onClose }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login, loginWith2FA, refreshMe, mergeGuestCart } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [maintenance, setMaintenance] = useState<{ reason: string; schedule: string | null } | null>(null);
  const maintenanceCountdown = useCountdown(maintenance?.schedule || null);

  const [requires2FA, setRequires2FA] = useState(false);
  const [twoFACode, setTwoFACode] = useState("");
  const [isBackupMode, setIsBackupMode] = useState(false);

  const TELEGRAM_BOT_NAME = "dbuis_bot";

  useEffect(() => {
    window.onTelegramAuth = async (user: any) => {
      setErr("");
      setLoading(true);
      try {
        const { data } = await api.post("/auth/telegram/login/", { ...user, portal: "customer" });

        if (data.requires_2fa) {
          setEmail(data.email);
          setRequires2FA(true);
          return;
        }

        if (data.user?.role !== "customer") {
          throw { response: { data: { error: "Staff accounts must sign in at the management portal." } } };
        }

        localStorage.setItem("access_token", data.tokens.access);
        localStorage.setItem("refresh_token", data.tokens.refresh);
        await refreshMe();
        await mergeGuestCart();
        handleUserNavigation(data.user);
      } catch (e: any) {
        handleAuthError(e);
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

  const handleAuthError = (e: any) => {
    const data = e.response?.data || {};

    if (data.block_type === "maintenance" || data.maintenance) {
      setMaintenance({
        reason: data.block_reason || data.error,
        schedule: data.schedule || null,
      });
      return;
    }

    if (data.block_type === "account_blocked" || data.blocked) {
      if (isModal && onClose) onClose();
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

    if (data.attempts_left !== undefined) {
      setAttemptsLeft(data.attempts_left);
    }

    setErr(data.error || e?.error || e?.message || t("auth.login_failed"));
  };

  const handleUserNavigation = (user: any) => {
    if (user.must_change_password) {
      navigate("/change-password");
      return;
    }
    // Customer-only redirect
    if (!user.is_profile_complete) navigate("/complete-profile");
    else navigate("/dashboard");
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setAttemptsLeft(null);
    setLoading(true);
    try {
      const user = await login(email, password);
      handleUserNavigation(user);
    } catch (e: any) {
      if (e.requires_2fa) {
        setRequires2FA(true);
        return;
      }
      handleAuthError(e);
    } finally {
      setLoading(false);
    }
  };

  const onVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const user = await loginWith2FA(email, twoFACode, isBackupMode);
      handleUserNavigation(user);
    } catch (e: any) {
      handleAuthError(e);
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
        portal: "customer",
      });

      if (data.requires_2fa) {
        setEmail(data.email);
        setRequires2FA(true);
        return;
      }

      if (data.user?.role !== "customer") {
        throw { response: { data: { error: "Staff accounts must sign in at the management portal." } } };
      }

      localStorage.setItem("access_token", data.tokens.access);
      localStorage.setItem("refresh_token", data.tokens.refresh);
      await refreshMe();
      await mergeGuestCart();
      handleUserNavigation(data.user);
    } catch (e: any) {
      handleAuthError(e);
    } finally {
      setLoading(false);
    }
  };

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
          <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">System Under Maintenance</h3>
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

  return (
    <div className={`w-full ${isModal ? '' : 'min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors'}`}>
      <div className={`bg-white dark:bg-gray-900 w-full transition-colors ${isModal ? 'p-6 sm:p-8' : 'border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm max-w-sm relative'}`}>

        {!isModal && (
          <button onClick={() => navigate("/")} className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="flex items-center justify-center w-full gap-2 text-sm text-gray-600 dark:text-gray-300 mb-6">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{t("nav.info")}</span>
        </div>

        <h3 className="text-2xl font-bold mb-6 text-center text-gray-800 dark:text-gray-100">
          {requires2FA ? t("auth.two_factor_title") : t("auth.sign_in")}
        </h3>

        {err && (
          <div className={`text-sm mb-3 font-medium p-2 rounded border ${attemptsLeft !== null ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-900' : 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900'}`}>
            <p>{err}</p>
            {attemptsLeft !== null && (
              <p className="text-xs mt-1 font-bold">Careful! You have {attemptsLeft} attempts remaining.</p>
            )}
          </div>
        )}

        {requires2FA ? (
          <form onSubmit={onVerify2FA} className="space-y-4">
            <p className="text-sm text-center text-gray-500 mb-4">
              {isBackupMode ? t("auth.two_factor_enter_backup") : t("auth.two_factor_enter_app")}
            </p>

            <div className="flex justify-center mb-4 text-blue-600">
              <ShieldCheck className="w-12 h-12" />
            </div>

            <input
              type="text"
              value={twoFACode}
              onChange={(e) => setTwoFACode(e.target.value)}
              placeholder={isBackupMode ? "A1B2C3D4" : "123456"}
              required
              autoFocus
              className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-3 py-2 text-center text-lg tracking-widest focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white py-2 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? t("auth.verifying") : t("auth.verify_code")}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsBackupMode(!isBackupMode);
                setErr("");
                setTwoFACode("");
              }}
              className="w-full text-sm text-blue-600 dark:text-blue-400 hover:underline pt-2"
            >
              {isBackupMode ? t("auth.use_authenticator") : t("auth.use_backup_code")}
            </button>

            <button
              type="button"
              onClick={() => {
                setRequires2FA(false);
                setTwoFACode("");
                setIsBackupMode(false);
                setErr("");
              }}
              className="w-full text-xs text-gray-500 hover:underline"
            >
              {t("auth.back_to_sign_in_link")}
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={onSubmit} className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t("auth.email")}
                </span>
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
              </label>

              <label className="block">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t("auth.password")}
                </span>
                <div className="relative mt-1">
                  <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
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

              <div className="flex justify-end -mt-2">
                <Link to="/forgot-password" className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                  {t("auth.forgot_password")}
                </Link>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-blue-600 text-white py-2 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? t("auth.signing_in") : t("auth.sign_in")}
              </button>
            </form>

            <div className="relative my-6 flex items-center justify-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200 dark:border-gray-800"></div>
              </div>
              <span className="relative bg-white dark:bg-gray-900 px-3 text-xs uppercase text-gray-400 dark:text-gray-500 font-medium transition-colors">
                {t("auth.or_continue_with")}
              </span>
            </div>

            <div className="flex flex-col items-center gap-3 w-full">
              <GoogleLogin
                onSuccess={onGoogleSuccess}
                onError={() => setErr(t("auth.google_cancelled"))}
                text="signin_with"
                theme="outline"
                shape="rectangular"
                width="320"
              />
              <div id="telegram-login-container" className="flex justify-center w-full"></div>
            </div>

            <p className="text-sm text-center mt-6 text-gray-600 dark:text-gray-400">
              {t("auth.new_customer")}{" "}
              {isModal ? (
                <button
                  onClick={() => {
                    const p = new URLSearchParams(window.location.search);
                    p.set("auth", "register");
                    navigate({ pathname: "/", search: p.toString() });
                  }}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                >
                  {t("auth.create_account")}
                </button>
              ) : (
                <Link to="/register" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
                  {t("auth.create_account")}
                </Link>
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
}