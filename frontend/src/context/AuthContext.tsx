import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/axios";

export type User = {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  location: string;
  role: string | null;
  is_profile_complete: boolean;
  is_blocked: boolean;
  block_reason?: string;
  must_change_password: boolean;
  effective_permissions: string[];
  role_default_permissions?: string[];
  explicit_grants?: string[];
  locked_fields?: string[];
  is_google_user?: boolean;
  two_factor_enabled: boolean;
  has_usable_password?: boolean;
  is_superuser: any;
  telegram_chat_id?: string;
  telegram_notifications_enabled?: boolean;
};

type AuthContextType = {
  user: User | null;
  loading: boolean;
  isProfileReady: boolean;
  login: (email: string, password: string) => Promise<User>;
  loginWith2FA: (email: string, code: string, isBackup: boolean) => Promise<User>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  mergeGuestCart: () => Promise<void>;
  completeTelegramLogin: (access: string, refresh: string) => Promise<User>;
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const isHandlingRestriction = useRef(false);

  const isProfileReady = !!(
    user &&
    user.role === "customer" &&
    user.is_profile_complete &&
    !user.must_change_password
  );

  const mergeGuestCart = async () => {
    const raw = localStorage.getItem("guest_cart");
    if (!raw) return;

    let items: any[] = [];
    try {
      items = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(items) || items.length === 0) return;

    try {
      await api.post("/store/cart/", {
        items: items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
        })),
      });
      localStorage.removeItem("guest_cart");
      window.dispatchEvent(new Event("cart-changed"));
    } catch (e) {
      console.warn("Cart merge failed:", e);
    }
  };

  const refreshMe = async () => {
    try {
      const { data } = await api.get("/auth/me/");
      setUser(data);
    } catch {
      setUser(null);
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
    }
  };

  const completeTelegramLogin = async (access: string, refresh: string) => {
    localStorage.setItem("access_token", access);
    localStorage.setItem("refresh_token", refresh);
    await refreshMe();
    await mergeGuestCart();
    const { data } = await api.get("/auth/me/");
    setUser(data);
    return data as User;
  };

  useEffect(() => {
    const handleRestricted = (e: Event) => {
      if (isHandlingRestriction.current) return;
      isHandlingRestriction.current = true;

      const customEvent = e as CustomEvent;
      const data = customEvent.detail || {};

      setUser(null);
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");

      const isMaintenance =
        data.block_type === "maintenance" || data.maintenance === true;
      const blockType = isMaintenance ? "maintenance" : "account_blocked";

      navigate("/blocked", {
        replace: true,
        state: {
          block_type: blockType,
          reason: data.block_reason || data.error || "Access denied.",
          block_reason: data.block_reason || data.error || "Access denied.",
          schedule: data.schedule || null,
          support_email: data.support_email || "",
          email: data.email || user?.email || "",
        },
      });

      setTimeout(() => {
        isHandlingRestriction.current = false;
      }, 2000);
    };

    window.addEventListener("system-restricted", handleRestricted);
    return () =>
      window.removeEventListener("system-restricted", handleRestricted);
  }, [navigate, user?.email]);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      setLoading(false);
      return;
    }
    (async () => {
      await refreshMe();
      await mergeGuestCart();
      setLoading(false);
    })();
  }, []);

  const login = async (email: string, password: string) => {
    const { data } = await api.post("/auth/login/", {
      email,
      password,
      portal: "customer",
    });

    if (data.requires_2fa) {
      throw { requires_2fa: true, email: data.email };
    }

    if (data.user?.role !== "customer") {
      throw { error: "Staff accounts must sign in at the management portal." };
    }

    localStorage.setItem("access_token", data.tokens.access);
    localStorage.setItem("refresh_token", data.tokens.refresh);
    setUser(data.user);
    await mergeGuestCart();
    return data.user as User;
  };

  const loginWith2FA = async (
    email: string,
    code: string,
    isBackup: boolean
  ) => {
    const { data } = await api.post("/auth/2fa/login/", {
      email,
      code,
      is_backup: isBackup,
      portal: "customer",
    });

    if (data.user?.role !== "customer") {
      throw { error: "Staff accounts must sign in at the management portal." };
    }

    localStorage.setItem("access_token", data.tokens.access);
    localStorage.setItem("refresh_token", data.tokens.refresh);
    setUser(data.user);
    await mergeGuestCart();
    return data.user as User;
  };

  const logout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    setUser(null);
    window.dispatchEvent(new Event("cart-updated"));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isProfileReady,
        login,
        loginWith2FA,
        logout,
        refreshMe,
        mergeGuestCart,
        completeTelegramLogin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);