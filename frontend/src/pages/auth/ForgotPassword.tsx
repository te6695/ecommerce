import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail } from "lucide-react";
import api from "../../api/axios";

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
  e.preventDefault();
  setErr("");
  setLoading(true);
  try {
    await api.post("/auth/password/reset/request/", { email });
    navigate("/verify-otp", { state: { email } });
  } catch (e: any) {
    const data = e.response?.data || {};

    // Server gave us a specific, user-friendly message
    if (data.error) {
      setErr(data.error);
    } else if (e.response?.status === 429) {
      setErr("Too many attempts. Please wait a few minutes.");
    } else {
      setErr("Something went wrong. Please try again.");
    }
  } finally {
    setLoading(false);
  }
};

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4 py-12 transition-colors">
      <form
        onSubmit={onSubmit}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 rounded-xl shadow-sm w-full max-w-sm transition-colors"
      >
        <h4 className="text-2xl font-bold mb-2 text-center text-gray-800 dark:text-gray-100">
          Forgot password?
        </h4>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 text-center">
          Enter your email and we'll send you a 6-digit reset code.
        </p>

        {err && (
          <p className="text-red-600 dark:text-red-400 text-sm mb-3 font-medium bg-red-50 dark:bg-red-950/40 p-2 rounded border border-red-200 dark:border-red-900">
            {err}
          </p>
        )}

        <label className="block mb-4">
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

        <button
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Sending..." : "Send reset code"}
        </button>

        <p className="text-sm text-center mt-6 text-gray-600 dark:text-gray-400">
          <Link
            to="/login"
            className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
          >
            Back to sign in
          </Link>
        </p>
      </form>
    </div>
  );
}