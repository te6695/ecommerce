import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function StaffOnly() {
  const { user, loading } = useAuth();

  if (loading) return <div className="p-8">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "customer") return <Navigate to="/" replace />;

  // If password change is required, bounce out of staff area.
  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  return <Outlet />;
}