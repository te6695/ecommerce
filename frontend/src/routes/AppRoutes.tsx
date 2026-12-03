import { Routes, Route, Navigate } from "react-router-dom";

// ---- Layouts ----
import CustomerLayout from "../layouts/CustomerLayout";
import StaffLayout from "../layouts/StaffLayout";

// ---- Guards ----
import CustomerOnly from "../components/CustomerOnly";
import StaffOnly from "../components/StaffOnly";
import ProtectedRoute from "../components/ProtectedRoute";
import RequireCompleteProfile from "../components/RequireCompleteProfile";
import PermGuard from "../components/PermGuard";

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
import OrderReceipt from "../pages/customer/OrderReceipt";

// ---- Admin ----
import ManageUsers from "../pages/admin/ManageUsers";
import ManagePermissions from "../pages/admin/ManagePermissions";
import ManageSettings from "../pages/admin/ManageSettings";
import ViewReports from "../pages/admin/ViewReports";
import ManageAppeals from "../pages/admin/ManageAppeals";

// ---- Store manager ----
import ManageProducts from "../pages/store-manager/ManageProducts";
import ManageCategories from "../pages/store-manager/ManageCategories";
import ManageInventory from "../pages/store-manager/ManageInventory";
import SupplierApi from "../pages/store-manager/SupplierApi";
import ManageFulfillment from "../pages/store-manager/ManageFulfillment";

// ---- Order manager ----
import ManageOrders from "../pages/order-manager/ManageOrders";
import ManageRefunds from "../pages/order-manager/ManageRefunds";
import ReviewShipping from "../pages/order-manager/ReviewShipping";
import ManageChats from "../pages/order-manager/ManageChats";
import DeliveryZonesPage from "../pages/order-manager/delivery-zones/DeliveryZonesPage"; 
//import ShipperScanner from "../pages/order-manager/ShipperScanner";

// ---- Staff dashboard (permission-driven) ----
import StaffHome from "../pages/staff/StaffHome";
import StaffProfile from "../pages/staff/StaffProfile";

export default function AppRoutes() {
  return (
    <Routes>
      {/* ============================================================
          PUBLIC STOREFRONT — guests AND customers can browse
          ============================================================ */}
      <Route element={<CustomerOnly />}>
        <Route element={<CustomerLayout />}>
          <Route path="/" element={<HomePage />} />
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
          STAFF / ADMIN
          ============================================================ */}
      <Route element={<StaffOnly />}>
        <Route path="/staff" element={<StaffLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />

          <Route path="dashboard" element={<StaffHome />} />
          <Route path="/staff/profile" element={<StaffProfile />} />

          {/* ----- Admin pages ----- */}
          <Route element={<PermGuard code="manage_users" />}>
            <Route path="users" element={<ManageUsers />} />
          </Route>
          <Route element={<PermGuard code="manage_permissions" />}>
            <Route path="permissions" element={<ManagePermissions />} />
          </Route>
          <Route element={<PermGuard code="block_customer" />}>
            <Route path="appeals" element={<ManageAppeals />} />
          </Route>
          <Route element={<PermGuard code="manage_system_settings" />}>
            <Route path="settings" element={<ManageSettings />} />
          </Route>

          {/* ----- Store manager pages ----- */}
          <Route element={<PermGuard code="manage_products" />}>
            <Route path="products" element={<ManageProducts />} />
          </Route>
          <Route element={<PermGuard code="manage_categories" />}>
            <Route path="categories" element={<ManageCategories />} />
          </Route>
          <Route element={<PermGuard code="manage_inventory" />}>
            <Route path="inventory" element={<ManageInventory />} />
          </Route>
          <Route element={<PermGuard code="buy_via_supplier_api" />}>
            <Route path="supplier" element={<SupplierApi />} />
          </Route>
          <Route element={<PermGuard code="manage_inventory" />}>
            <Route path="fulfillment" element={<ManageFulfillment />} />
          </Route>

          {/* ----- Order manager pages ----- */}
          <Route element={<PermGuard code="manage_orders" />}>
            <Route path="orders" element={<ManageOrders />} />
            <Route path="shipping/review" element={<ReviewShipping />} />
            
            {/* ADD THIS NEW ROUTE */}
            {/* <Route path="shipper-scanner" element={<ShipperScanner />} />  */}
          </Route>
          <Route element={<PermGuard code="manage_refunds" />}>
            <Route path="refunds" element={<ManageRefunds />} />
            <Route path="chats" element={<ManageChats />} />
          </Route>
          
          
          {/* ----- Delivery Zones (NEW) ----- */}
          <Route element={<PermGuard code="manage_delivery_zones" />}>
            <Route path="delivery-zones" element={<DeliveryZonesPage />} />
          </Route>
          

          {/* ----- Shared ----- */}
          <Route element={<PermGuard code="view_reports" />}>
            <Route path="reports" element={<ViewReports />} />
          </Route>
        </Route>
      </Route>

      {/* ============================================================
          FALLBACK
          ============================================================ */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}