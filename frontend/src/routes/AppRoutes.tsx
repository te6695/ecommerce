import { useEffect, useState } from "react";
import { Routes, Route, Navigate, useNavigate, useSearchParams } from "react-router-dom";

// ---- Layouts ----
import CustomerLayout from "../layouts/CustomerLayout";

// ---- Guards ----
import CustomerOnly from "../components/CustomerOnly";
import ProtectedRoute from "../components/ProtectedRoute";
import RequireCompleteProfile from "../components/RequireCompleteProfile";

// ---- Auth / profile ----
import Login from "../pages/auth/Login";
import Register from "../pages/auth/Register";
import CompleteProfile from "../pages/auth/CompleteProfile";
import Blocked from "../pages/auth/Blocked";
import Profile from "../pages/auth/Profile";
import ForgotPassword from "../pages/auth/ForgotPassword";
import ResetPassword from "../pages/auth/ResetPassword";
import VerifyOTP from "../pages/auth/VerifyOTP";
import ChangePassword from "../pages/auth/ChangePassword";

// ---- Customer ----
import ProductDetailPage from "../pages/customer/ProductDetailPage";
import CustomerDashboard from "../pages/customer/Dashboard";
import CartPage from "../pages/customer/CartPage";
import MyOrdersPage from "../pages/customer/MyOrdersPage";
import CheckoutPage from "../pages/customer/CheckoutPage";
import OrderReceipt from "../pages/customer/OrderReceipt";

import { useAuth } from "../context/AuthContext";

function TelegramCallbackInline() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { completeTelegramLogin } = useAuth();
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const qErr = params.get("error");
    if (qErr) {
      setErr(qErr);
      return;
    }

    const hash = window.location.hash.replace(/^#/, "");
    const p = new URLSearchParams(hash);
    const access = p.get("access");
    const refresh = p.get("refresh");
    const next = p.get("next") || "/dashboard";

    if (!access || !refresh) {
      setErr("Missing tokens from Telegram login.");
      return;
    }

    window.history.replaceState(null, "", window.location.pathname);

    (async () => {
      try {
        await completeTelegramLogin(access, refresh);
        navigate(next, { replace: true });
      } catch (e: any) {
        setErr(e?.message || "Could not complete Telegram login.");
      }
    })();
  }, [completeTelegramLogin, navigate, params]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950 px-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-8 max-w-sm w-full text-center shadow-sm">
        {err ? (
          <>
            <h2 className="text-lg font-bold text-red-600 mb-2">Telegram login failed</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{err}</p>
            <button
              onClick={() => navigate("/login", { replace: true })}
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              Back to sign in
            </button>
          </>
        ) : (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Finishing Telegram sign-in…
          </p>
        )}
      </div>
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* PUBLIC STOREFRONT */}
      <Route element={<CustomerOnly />}>
        <Route element={<CustomerLayout />}>
          <Route path="/" element={<CustomerDashboard />} />
          <Route path="/product/:slug" element={<ProductDetailPage />} />
          <Route path="/cart" element={<CartPage />} />
        </Route>
      </Route>

      {/* GATED CUSTOMER AREA */}
      <Route element={<ProtectedRoute />}>
        <Route element={<CustomerOnly />}>
          <Route
            element={
              <RequireCompleteProfile>
                <CustomerLayout />
              </RequireCompleteProfile>
            }
          >
            <Route path="/dashboard" element={<CustomerDashboard />} />
            <Route path="/orders" element={<MyOrdersPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/orders/:id/receipt" element={<OrderReceipt />} />
          </Route>
        </Route>
      </Route>

      {/* AUTH PAGES */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/blocked" element={<Blocked />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-otp" element={<VerifyOTP />} />
      <Route path="/complete-profile" element={<CompleteProfile />} />
      <Route path="/change-password" element={<ChangePassword />} />
      <Route path="/auth/telegram/callback" element={<TelegramCallbackInline />} />

      {/* FALLBACK */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}