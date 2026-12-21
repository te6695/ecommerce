import { Routes, Route, Navigate } from "react-router-dom";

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

export default function AppRoutes() {
  return (
    <Routes>
      {/* ============================================================
          PUBLIC STOREFRONT — guests AND customers can browse
          ============================================================ */}
      <Route element={<CustomerOnly />}>
        <Route element={<CustomerLayout />}>
          <Route path="/" element={<CustomerDashboard />} />
          <Route path="/product/:slug" element={<ProductDetailPage />} />
          <Route path="/cart" element={<CartPage />} />
        </Route>
      </Route>

      {/* ============================================================
          GATED CUSTOMER AREA
          ============================================================ */}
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

      {/* ============================================================
          AUTH PAGES
          ============================================================ */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/blocked" element={<Blocked />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-otp" element={<VerifyOTP />} />
      <Route path="/complete-profile" element={<CompleteProfile />} />
      <Route path="/change-password" element={<ChangePassword />} />

      {/* ============================================================
          FALLBACK
          ============================================================ */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}