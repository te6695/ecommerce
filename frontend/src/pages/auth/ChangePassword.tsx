import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function ChangePassword() {
  const navigate = useNavigate();
  const { user, refreshMe, logout } = useAuth();

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [err, setErr] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setSuccess("");

    if (newPassword !== confirmPassword) {
      setErr("New passwords do not match.");
      return;
    }
    if (newPassword.length < 6) {
      setErr("New password must be at least 6 characters.");
      return;
    }

    setSaving(true);
    try {
      await api.post("/auth/password/change/", {
        old_password: oldPassword,
        new_password: newPassword,
      });

      // Refresh the user so must_change_password flips to false
      await refreshMe();

      setSuccess("Password changed. Redirecting…");

      // Small delay so the user sees the success message, then navigate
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
          "Could not change password."
      );
    } finally {
      setSaving(false);
    }
  };

  // Guard: if somehow the user has no token, bounce to login
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4">
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm text-center">
          <p className="text-gray-600 dark:text-gray-400 text-sm mb-4">
            You need to sign in first.
          </p>
          <button
            onClick={() => navigate("/login")}
            className="bg-blue-600 text-white px-4 py-2 rounded text-sm font-medium hover:bg-blue-700"
          >
            Go to login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm transition-colors">
        <h4 className="text-2xl font-bold mb-2 text-center text-gray-800 dark:text-gray-100">
          Change password
        </h4>
        <p className="text-xs text-center text-gray-500 dark:text-gray-400 mb-6">
          Your admin requires you to set a new password before continuing.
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
          <label className="block">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Current password
            </span>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                required
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              New password
            </span>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={6}
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Confirm new password
            </span>
            <div className="relative mt-1">
              <Lock className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                className="w-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded pl-9 pr-3 py-2 focus:ring-2 focus:ring-blue-500 focus:outline-none transition-colors"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-blue-600 text-white py-2 rounded font-medium transition hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Updating…
              </>
            ) : (
              "Update password"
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
          Sign out instead
        </button>
      </div>
    </div>
  );
}