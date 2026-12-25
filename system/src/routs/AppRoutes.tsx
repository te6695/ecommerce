import { Routes, Route, Navigate } from "react-router-dom";

import StaffLayout from "../layouts/StaffLayout";
import StaffOnly from "../components/StaffOnly";
import PermGuard from "../components/PermGuard";

import Login from "../pages/auth/Login";
import ForgotPassword from "../pages/auth/ForgotPassword";
import ResetPassword from "../pages/auth/ResetPassword";
import VerifyOTP from "../pages/auth/VerifyOTP";
import ChangePassword from "../pages/auth/ChangePassword";
import Blocked from "../pages/auth/Blocked";

import ManageUsers from "../pages/admin/ManageUsers";
import ManagePermissions from "../pages/admin/ManagePermissions";
import ManageSettings from "../pages/admin/ManageSettings";
import ViewReports from "../pages/admin/ViewReports";
import ManageAppeals from "../pages/admin/ManageAppeals";

import ManageProducts from "../pages/store-manager/ManageProducts";
import ManageCategories from "../pages/store-manager/ManageCategories";
import ManageInventory from "../pages/store-manager/ManageInventory";
import SupplierApi from "../pages/store-manager/SupplierApi";
import ManageFulfillment from "../pages/store-manager/ManageFulfillment";
import AIInventoryManagement from "../pages/store-manager/AIInventoryManagement";

import ManageOrders from "../pages/order-manager/ManageOrders";
import ManageRefunds from "../pages/order-manager/ManageRefunds";
import ReviewShipping from "../pages/order-manager/ReviewShipping";
import ManageChats from "../pages/order-manager/ManageChats";
import DeliveryZonesPage from "../pages/order-manager/delivery-zones/DeliveryZonesPage";

import StaffHome from "../pages/staff/StaffHome";
import StaffProfile from "../pages/staff/StaffProfile";

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/blocked" element={<Blocked />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-otp" element={<VerifyOTP />} />
      <Route path="/change-password" element={<ChangePassword />} />

      <Route element={<StaffOnly />}>
        <Route path="/staff" element={<StaffLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<StaffHome />} />
          <Route path="profile" element={<StaffProfile />} />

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

          <Route element={<PermGuard code="manage_products" />}>
            <Route path="products" element={<ManageProducts />} />
          </Route>
          <Route element={<PermGuard code="manage_categories" />}>
            <Route path="categories" element={<ManageCategories />} />
          </Route>
          <Route element={<PermGuard code="manage_inventory" />}>
            <Route path="inventory" element={<ManageInventory />} />
            <Route path="fulfillment" element={<ManageFulfillment />} />
            <Route path="forecasting-inventory" element={<AIInventoryManagement />} />
          </Route>
          <Route element={<PermGuard code="buy_via_supplier_api" />}>
            <Route path="supplier" element={<SupplierApi />} />

          </Route>
          
          <Route element={<PermGuard code="manage_orders" />}>
            <Route path="orders" element={<ManageOrders />} />
            <Route path="shipping/review" element={<ReviewShipping />} />
          </Route>
          <Route element={<PermGuard code="manage_refunds" />}>
            <Route path="refunds" element={<ManageRefunds />} />
            <Route path="chats" element={<ManageChats />} />
          </Route>

          <Route element={<PermGuard code="manage_delivery_zones" />}>
            <Route path="delivery-zones" element={<DeliveryZonesPage />} />
          </Route>

          <Route element={<PermGuard code="view_reports" />}>
            <Route path="reports" element={<ViewReports />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}