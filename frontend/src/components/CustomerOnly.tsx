import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function CustomerOnly() {
  const { user, loading } = useAuth();

  if (loading) return <div className="p-8">Loading…</div>;

  // Guest browsing allowed
  if (!user) return <Outlet />;

  // Staff/admin → bounce to staff dashboard
  if (
    user.role === "admin" ||
    user.role === "store_manager" ||
    user.role === "order_manager"
  ) {
    return <Navigate to="/staff/dashboard" replace />;
  }

  // Customer
  return <Outlet />;
}