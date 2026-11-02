import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Eye, EyeOff, ShieldCheck, Loader2, X } from "lucide-react";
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
  const location = useLocation();
  const { login, loginWith2FA, refreshMe, mergeGuestCart } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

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

    try {
      document.getElementById("telegram-login-container")?.appendChild(script);
    } catch (e) {}

    return () => {
      const container = document.getElementById("telegram-login-container");
      if (container) container.innerHTML = "";
    };
  }, []);

  const handleUserNavigation = (user: any) => {
    const from = location.state?.from || (user.role === "customer" ? "/dashboard" : "/staff/dashboard");
    if (user.must_change_password) {
      navigate("/change-password");
      return;
    }
    if (user.role === "customer") {
      if (!user.is_profile_complete) {
        navigate("/complete-profile");
      } else {
        navigate(from, { replace: true });
      }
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
        navigate("/blocked", { state: { reason: data.block_reason, support_email: data.support_email, email } });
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
    if (!credentialResponse.credential) return;
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/google/", { id_token: credentialResponse.credential });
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
      setErr(e.response?.data?.error || "Google login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`w-full ${isModal ? 'p-6 sm:p-8' : 'min-h-dvh flex items-center justify-center p-4 bg-gray-50 dark:bg-gray-950'}`}>
      
      <div className={`w-full ${isModal ? '' : 'max-w-[400px] bg-white dark:bg-gray-900 p-6 sm:p-8 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800'}`}>
        
        {!isModal && (
          <button onClick={() => navigate("/")} className="absolute top-6 right-6 p-2 text-gray-400 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        )}

        <div className="text-center mb-6">
          <h5 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {requires2FA ? "Two-Factor Auth" : "Sign in"}
          </h5>
          {!requires2FA && (
            <div className="mt-1.5 flex items-center justify-center gap-1.5 text-green-600 dark:text-green-500 text-[11px] font-medium">
              <ShieldCheck className="w-3.5 h-3.5" /> Your information is protected
            </div>
          )}
        </div>

        {err && (
          <div className="mb-4 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {err}
          </div>
        )}

        {requires2FA ? (
          <form onSubmit={onVerify2FA} className="space-y-3">
            <p className="text-xs text-center text-gray-500 mb-2">
              {isBackupMode ? "Enter one of your 8-character backup codes." : "Enter the 6-digit code from your app."}
            </p>
            <input
              type="text"
              value={twoFACode}
              onChange={(e) => setTwoFACode(e.target.value)}
              placeholder={isBackupMode ? "A1B2C3D4" : "123456"}
              required autoFocus
              className="w-full h-11 px-3 text-center text-lg tracking-widest rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
            />
            <button type="submit" disabled={loading} className="w-full h-11 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify Code"}
            </button>
            <div className="flex flex-col gap-2 pt-2">
              <button type="button" onClick={() => { setIsBackupMode(!isBackupMode); setErr(""); setTwoFACode(""); }} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                {isBackupMode ? "Use Authenticator App instead" : "Lost device? Use a backup code"}
              </button>
              <button type="button" onClick={() => { setRequires2FA(false); setTwoFACode(""); setIsBackupMode(false); setErr(""); }} className="text-xs text-gray-500 hover:underline">
                ← Back to sign in
              </button>
            </div>
          </form>
        ) : (
          <>
            <form onSubmit={onSubmit} className="space-y-3">
              <input
                type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="Email"
                className="w-full h-11 px-3 rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
              />
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required placeholder="Password"
                  className="w-full h-11 px-3 pr-10 rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                />
                <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute inset-y-0 right-0 px-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              
              <div className="flex justify-end">
                <Link to="/forgot-password" className="text-xs text-gray-500 dark:text-gray-400 hover:underline">
                  Forgot password?
                </Link>
              </div>

              <button type="submit" disabled={loading || !email || !password} className="w-full h-11 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Sign In"}
              </button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200 dark:border-gray-800" /></div>
              <div className="relative flex justify-center"><span className="bg-white dark:bg-gray-900 px-3 text-[10px] text-gray-500">Or continue with</span></div>
            </div>

            <div className="flex items-center justify-center gap-4">
              {/* Google Button */}
              <div className="relative w-10 h-10 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 overflow-hidden">
                <div className="absolute inset-0 opacity-0 pointer-events-auto [&>div]:!w-full [&_iframe]:!w-full [&_iframe]:!h-full">
                  <GoogleLogin onSuccess={onGoogleSuccess} onError={() => setErr("Google sign-in failed")} type="icon" shape="circle" />
                </div>
                <svg className="w-5 h-5 pointer-events-none" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
              </div>

              {/* Telegram Button */}
              <div className="relative w-10 h-10 rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800 overflow-hidden">
                <svg className="w-5 h-5 pointer-events-none" viewBox="0 0 24 24" fill="#229ED9">
                  <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
                </svg>
                {/* Invisible iframe overlaid perfectly on the button */}
                <div id="telegram-login-container" className="absolute inset-0 opacity-0 [&_iframe]:!w-full [&_iframe]:!h-full [&_iframe]:!m-0 [&_iframe]:!border-0" />
              </div>
            </div>

            <div className="text-center mt-5">
              {isModal ? (
                <button onClick={() => { const p = new URLSearchParams(location.search); p.set("auth", "register"); navigate({ pathname: "/", search: p.toString() }); }} className="text-xs text-gray-500 hover:underline">
                  Don't have an account? Sign up
                </button>
              ) : (
                <Link to="/register" className="text-xs text-gray-500 hover:underline">Don't have an account? Sign up</Link>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}