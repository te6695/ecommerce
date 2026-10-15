import { Routes, Route, Navigate } from "react-router-dom";

// ---- Layouts ----
import CustomerLayout from "../layouts/CustomerLayout";
import StaffLayout from "../layouts/StaffLayout";

// ---- Guards ----
import CustomerOnly from "../components/CustomerOnly";
import StaffOnly from "../components/StaffOnly";
import ProtectedRoute from "../components/ProtectedRoute";
import RequireCompleteProfile from "../components/RequireCompleteProfile";

// ---- Context ----
import { useAuth } from "../context/AuthContext";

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
import HomePage from "../pages/customer/HomePage";
import ProductDetailPage from "../pages/customer/ProductDetailPage";
import CustomerDashboard from "../pages/customer/Dashboard";
import CartPage from "../pages/customer/CartPage";
import MyOrdersPage from "../pages/customer/MyOrdersPage";
import CheckoutPage from "../pages/customer/CheckoutPage";

// ---- Admin ----
import AdminHome from "../pages/admin/AdminHome";
import ManageUsers from "../pages/admin/ManageUsers";
import ManagePermissions from "../pages/admin/ManagePermissions";
import ManageSettings from "../pages/admin/ManageSettings";
import ViewReports from "../pages/admin/ViewReports";
import ManageAppeals from "../pages/admin/ManageAppeals";

// ---- Store manager ----
import StoreHome from "../pages/store-manager/StoreHome";
import ManageProducts from "../pages/store-manager/ManageProducts";
import ManageCategories from "../pages/store-manager/ManageCategories";
import ManageInventory from "../pages/store-manager/ManageInventory";
import SupplierApi from "../pages/store-manager/SupplierApi";

// ---- Order manager ----
import OrderHome from "../pages/order-manager/OrderHome";
import ManageOrders from "../pages/order-manager/ManageOrders";
import ManageRefunds from "../pages/order-manager/ManageRefunds";
import ReviewShipping from "../pages/order-manager/ReviewShipping";
import EnsureShipping from "../pages/order-manager/EnsureShipping";
import ManageChats from "../pages/order-manager/ManageChats";

export default function AppRoutes() {
  return (
    <Routes>
      {/* ============================================================
          PUBLIC STOREFRONT — guests AND customers can browse.
          HomePage itself redirects logged-in-but-incomplete
          customers to /complete-profile.
          ============================================================ */}
      <Route element={<CustomerOnly />}>
        <Route element={<CustomerLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/product/:slug" element={<ProductDetailPage />} />
          <Route path="/cart" element={<CartPage />} />
        </Route>
      </Route>

      {/* ============================================================
          GATED CUSTOMER AREA — requires login + complete profile.
          RequireCompleteProfile handles:
            • not logged in          → /login
            • must_change_password   → /change-password
            • profile incomplete     → /complete-profile
            • staff on customer path → /staff/dashboard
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
          </Route>
        </Route>
      </Route>

      {/* ============================================================
          AUTH PAGES — no layout, no gate.
          /complete-profile lives HERE so an incomplete customer can
          reach it (putting it inside the gate would loop).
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
          STAFF / ADMIN
          ============================================================ */}
      <Route element={<StaffOnly />}>
        <Route path="/staff" element={<StaffLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<RoleDashboard />} />

          {/* Admin-only pages */}
          <Route path="users" element={<ManageUsers />} />
          <Route path="permissions" element={<ManagePermissions />} />
          <Route path="settings" element={<ManageSettings />} />
          <Route path="reports" element={<ViewReports />} />
          <Route path="appeals" element={<ManageAppeals />} />

          {/* Store manager pages */}
          <Route path="products" element={<ManageProducts />} />
          <Route path="categories" element={<ManageCategories />} />
          <Route path="inventory" element={<ManageInventory />} />
          <Route path="supplier" element={<SupplierApi />} />

          {/* Order manager pages */}
          <Route path="orders" element={<ManageOrders />} />
          <Route path="refunds" element={<ManageRefunds />} />
          <Route path="shipping/review" element={<ReviewShipping />} />
          <Route path="shipping/ensure" element={<EnsureShipping />} />
          <Route path="chats" element={<ManageChats />} />
        </Route>
      </Route>

      {/* ============================================================
          FALLBACK
          ============================================================ */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Chooses the correct staff dashboard for the current role. */
function RoleDashboard() {
  const { user } = useAuth();
  if (user?.role === "admin") return <AdminHome />;
  if (user?.role === "store_manager") return <StoreHome />;
  if (user?.role === "order_manager") return <OrderHome />;
  return <Navigate to="/" replace />;
}