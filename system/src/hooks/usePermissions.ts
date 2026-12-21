import { useAuth } from "../context/AuthContext";

export function usePermissions() {
  const { user } = useAuth();

  const hasPerm = (code: string): boolean => {
    if (!user) return false;
    const perms = user.effective_permissions || [];
    return perms.includes("*") || perms.includes(code);
  };

  const hasRole = (role: string): boolean => user?.role === role;

  return { hasPerm, hasRole };
}