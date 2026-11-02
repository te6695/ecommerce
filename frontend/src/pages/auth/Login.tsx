import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, Lock, Eye, EyeOff, ShieldCheck, X } from "lucide-react";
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

export default function Login({ isModal, onClose }: Props) {
  const navigate = useNavigate();
  const { login, loginWith2FA, refreshMe, mergeGuestCart } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  // 2FA state
  const [requires2FA, setRequires2FA] = useState(false);
  const [twoFACode, setTwoFACode] = useState("");
  const [isBackupMode, setIsBackupMode] = useState(false);

  const TELEGRAM_BOT_NAME = "dbuis_bot";

  useEffect(() => {
    window.onTelegramAuth = async (user: any) => {
      setErr("");
      setLoading(true);
      try {
        const { data } = await api.post("/auth/telegram/login/", user);

        if (data.requires_2fa) {
          setEmail(data.email);
          setRequires2FA(true);
          return;
        }

        localStorage.setItem("access_token", data.tokens.access);
        localStorage.setItem("refresh_token", data.tokens.refresh);
        await refreshMe();
        await mergeGuestCart();
        handleUserNavigation(data.user);
      } catch (e: any) {
        setErr(e.response?.data?.error || "Telegram login failed");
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

  const handleUserNavigation = (user: any) => {
    if (user.must_change_password) {
      navigate("/change-password");
      return;
    }
    if (user.role === "customer") {
      if (!user.is_profile_complete) navigate("/complete-profile");
      else navigate("/dashboard");
      return;
    }
    navigate("/staff/dashboard");
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      const user = await login(email, password);
      handleUserNavigation(user);
    } catch (e: any) {
      if (e.requires_2fa) {
        setRequires2FA(true);
        return;
      }

      const data = e.response?.data || {};
      if (data.blocked) {
        navigate("/blocked", {
          state: {
            reason: data.block_reason,
            support_email: data.support_email,
            email: email,
          },
        });
        return;
      }
      setErr(data.error || "Login failed");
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
      setErr(e.response?.data?.error || "Invalid 2FA code");
    } finally {
      setLoading(false);
    }
  };

  const onGoogleSuccess = async (credentialResponse: CredentialResponse) => {
    if (!credentialResponse.credential) {
      setErr("No credential received from Google.");
      return;
    }
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/google/", {
        id_token: credentialResponse.credential,
      });

      if (data.requires_2fa) {
        setEmail(data.email);
        setRequires2FA(true);
        return;
      }

      localStorage.setItem("access_token", data.tokens.access);
      localStorage.setItem("refresh_token", data.tokens.refresh);
      await refreshMe();
      await mergeGuestCart();
      handleUserNavigation(data.user);
    } catch (e: any) {
      const data = e.response?.data || {};
      if (data.blocked) {
        navigate("/blocked", {
          state: {
            reason: data.block_reason,
            support_email: data.support_email,
          },
        });
        return;
      }
      setErr(data.error || "Google login failed");
    } finally {
      setLoading(false);
    }
  };

  // Wrapper for both Modal and Standalone routing
  return (
    <div className={`w-full ${isModal ? '' : 'min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors'}`}>
      <div className={`bg-white dark:bg-gray-900 w-full transition-colors ${isModal ? 'p-6 sm:p-8' : 'border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm max-w-sm relative'}`}>
        
        {!isModal && (
          <button onClick={() => navigate("/")} className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        )}

        <h3 className="text-2xl font-bold mb-6 text-center text-gray-800 dark:text-gray-100">
          {requires2FA ? "Two-Factor Authentication" : "Sign in"}
        </h3>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
            {err}
          </p>
        )}

        {requires2FA ? (
          <form onSubmit={onVerify2FA} className="space-y-4">
            <p className="text-sm text-center text-gray-500 mb-4">
              {isBackupMode
                ? "Enter one of your 8-character backup codes."
                : "Enter the 6-digit code from your authenticator app."}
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
              {loading ? "Verifying..." : "Verify Code"}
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
              {isBackupMode
                ? "Use Authenticator App instead"
                : "Lost your device? Use a backup code"}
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
              ← Back to sign in
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={onSubmit} className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Email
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
                  Password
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
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </label>

              <div className="flex justify-end -mt-2">
                <Link
                  to="/forgot-password"
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-blue-600 text-white py-2 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? "Signing in..." : "Sign in"}
              </button>
            </form>

            <div className="relative my-6 flex items-center justify-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200 dark:border-gray-800"></div>
              </div>
              <span className="relative bg-white dark:bg-gray-900 px-3 text-xs uppercase text-gray-400 dark:text-gray-500 font-medium transition-colors">
                Or continue with
              </span>
            </div>

            <div className="flex flex-col items-center gap-3 w-full">
              <GoogleLogin
                onSuccess={onGoogleSuccess}
                onError={() => setErr("Google sign-in was cancelled or failed")}
                text="signin_with"
                theme="outline"
                shape="rectangular"
                width="320"
              />
              {/* Telegram Login Widget renders here */}
              <div id="telegram-login-container" className="flex justify-center w-full"></div>
            </div>

            <p className="text-sm text-center mt-6 text-gray-600 dark:text-gray-400">
              New customer?{" "}
              {isModal ? (
                <button
                  onClick={() => {
                    const p = new URLSearchParams(window.location.search);
                    p.set("auth", "register");
                    navigate({ pathname: "/", search: p.toString() });
                  }}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                >
                  Create account
                </button>
              ) : (
                <Link to="/register" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
                  Create account
                </Link>
              )}
            </p>
          </>
        )}
      </div>
    </div>
  );
}