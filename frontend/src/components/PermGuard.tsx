import { Navigate, Outlet } from "react-router-dom";
import { usePermissions } from "../hooks/usePermissions";

export default function PermGuard({ code }: { code: string }) {
  const { hasPerm } = usePermissions();
  if (!hasPerm(code)) return <Navigate to="/staff/dashboard" replace />;
  return <Outlet />;
}