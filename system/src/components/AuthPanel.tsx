import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { CredentialResponse, GoogleLogin } from "@react-oauth/google";

type Mode = "login" | "register";

export default function AuthPanel({
  mode,
  onClose,
}: {
  mode: Mode;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { login, refreshMe, mergeGuestCart } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const [params, setParams] = useSearchParams();

  const switchMode = (next: Mode) => {
    const p = new URLSearchParams(params);
    p.set("auth", next);
    setParams(p);
    setErr("");
  };

  /**
   * Where to send the user after any successful login/signup.
   * Order matters:
   *   1. Forced password change
   *   2. Customer with incomplete profile
   *   3. Customer with complete profile → stay / close panel
   *   4. Staff → staff dashboard
   */
  const goAfterLogin = (user: any) => {
    if (user.must_change_password) {
      navigate("/change-password");
      return;
    }
    if (user.role === "customer") {
      if (!user.is_profile_complete) {
        navigate("/complete-profile", { replace: true });
      } else {
        onClose();
      }
      return;
    }
    navigate("/staff/dashboard");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      if (mode === "login") {
        const user = await login(email, password);
        goAfterLogin(user);
      } else {
        const { data } = await api.post("/auth/signup/", { email, password });
        localStorage.setItem("access_token", data.tokens.access);
        localStorage.setItem("refresh_token", data.tokens.refresh);
        await refreshMe();
        await mergeGuestCart();
        navigate("/complete-profile", { replace: true });
      }
    } catch (e: any) {
      const data = e.response?.data || {};
      if (data.blocked) {
        navigate("/blocked", {
          state: {
            reason: data.block_reason,
            support_email: data.support_email,
            email,
          },
        });
        return;
      }
      setErr(
        data.error ||
          data.email?.[0] ||
          data.password?.[0] ||
          `${mode === "login" ? "Login" : "Signup"} failed`
      );
    } finally {
      setLoading(false);
    }
  };

  const onGoogle = async (res: CredentialResponse) => {
    if (!res.credential) return;
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/google/", {
        id_token: res.credential,
      });
      localStorage.setItem("access_token", data.tokens.access);
      localStorage.setItem("refresh_token", data.tokens.refresh);
      await refreshMe();
      await mergeGuestCart();

      if (data.is_new || !data.user?.is_profile_complete) {
        navigate("/complete-profile", { replace: true });
        return;
      }
      goAfterLogin(data.user);
    } catch (e: any) {
      const d = e.response?.data || {};

      if (d.retryable) {
        setErr(
          "Google sign-in is temporarily unavailable. " +
            "Please try again, or sign in with email."
        );
        return;
      }
      if (d.blocked) {
        navigate("/blocked", {
          state: { reason: d.block_reason, support_email: d.support_email },
        });
        return;
      }
      setErr(d.error || "Google sign-in failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-6 shadow-sm w-full transition-colors">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">
          {mode === "login" ? "Sign in" : "Create account"}
        </h2>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {err && (
        <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
          {err}
        </p>
      )}

      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Email
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
            Password
          </span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            className="mt-1 w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none"
          />
        </label>

        {mode === "login" && (
          <div className="flex justify-end -mt-2">
            <button
              type="button"
              onClick={() => navigate("/forgot-password")}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              Forgot password?
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {loading
            ? "Please wait…"
            : mode === "login"
            ? "Sign in"
            : "Create account"}
        </button>
      </form>

      <div className="relative my-5 flex items-center justify-center">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-gray-200 dark:border-gray-800"></div>
        </div>
        <span className="relative bg-white dark:bg-gray-900 px-3 text-xs uppercase text-gray-400 dark:text-gray-500">
          or
        </span>
      </div>

      <div className="flex justify-center">
        <GoogleLogin
          onSuccess={onGoogle}
          onError={() => setErr("Google sign-in cancelled")}
          text={mode === "login" ? "signin_with" : "signup_with"}
          theme="outline"
          shape="rectangular"
          width="300"
        />
      </div>

      <p className="text-sm text-center mt-5 text-gray-600 dark:text-gray-400">
        {mode === "login" ? (
          <>
            New customer?{" "}
            <button
              onClick={() => switchMode("register")}
              className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
            >
              Create account
            </button>
          </>
        ) : (
          <>
            Already registered?{" "}
            <button
              onClick={() => switchMode("login")}
              className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
            >
              Sign in
            </button>
          </>
        )}
      </p>
    </div>
  );
}