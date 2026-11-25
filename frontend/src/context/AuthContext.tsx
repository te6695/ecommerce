import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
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
  is_superuser:any;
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
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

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
    const { data } = await api.post("/auth/login/", { email, password });

    // If 2FA is required, don't log in yet. Throw a special object.
    if (data.requires_2fa) {
      throw { requires_2fa: true, email: data.email };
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
    });
    localStorage.setItem("access_token", data.tokens.access);
    localStorage.setItem("refresh_token", data.tokens.refresh);
    setUser(data.user);
    await mergeGuestCart();
    return data.user as User;
  };

   const logout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    setUser(null); // <--- THIS must be here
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
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);