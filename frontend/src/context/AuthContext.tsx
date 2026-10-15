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
  must_change_password: boolean;
  effective_permissions: string[];
  locked_fields?: string[];
  is_google_user?: boolean;
};

type AuthContextType = {
  user: User | null;
  loading: boolean;
  isProfileReady: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  mergeGuestCart: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Derived: is this customer fully onboarded?
  const isProfileReady = !!(
    user &&
    user.role === "customer" &&
    user.is_profile_complete &&
    !user.must_change_password
  );

  // ---------- Merge guest cart from localStorage into DB ----------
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

  // ---------- Refresh the current user ----------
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

  // ---------- On first mount ----------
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

  // ---------- Login ----------
  const login = async (email: string, password: string) => {
    const { data } = await api.post("/auth/login/", { email, password });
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