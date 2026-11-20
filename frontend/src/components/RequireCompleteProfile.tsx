import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/**
 * Gate for the customer area.
 *  - not logged in         → /login
 *  - staff/manager         → /staff/dashboard
 *  - must_change_password  → /change-password
 *  - profile not complete  → /complete-profile
 *  - otherwise             → render children
 *
 * No user-facing text → no translation needed.
 */
export default function RequireCompleteProfile({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading, isProfileReady } = useAuth();
  const location = useLocation();

  // Wait for the initial /auth/me/ to settle
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (user.role && user.role !== "customer") {
    return <Navigate to="/staff/dashboard" replace />;
  }

  if (user.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  if (!isProfileReady) {
    return <Navigate to="/complete-profile" replace />;
  }

  return <>{children}</>;
}