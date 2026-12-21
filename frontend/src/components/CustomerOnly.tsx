// src/components/CustomerOnly.tsx
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function CustomerOnly() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="p-8">Loading…</div>;

  if (
    user &&
    (user.role === "admin" ||
      user.role === "store_manager" ||
      user.role === "order_manager" ||
      user.role === "staff")
  ) {
    return <Navigate to="/login" replace />;
  }

  // Guest trying to access protected pages -> send to public homepage
  if (!user && location.pathname === "/dashboard") {
    return <Navigate to="/" replace />;
  }

  // Guest browsing allowed, OR Logged-in Customer
  return <Outlet />;
}