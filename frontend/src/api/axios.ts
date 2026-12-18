import axios from "axios";

const BASE = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

const api = axios.create({
  baseURL: BASE,
  headers: { "Content-Type": "application/json" },
});

// Endpoints where the component itself handles 403 maintenance/blocked inline
// (Login, Register, 2FA, Google, Telegram). We must NOT force-navigate away
// from these pages, otherwise the login form's inline maintenance UI is lost.
const AUTH_ENDPOINTS = [
  "/auth/login/",
  "/auth/2fa/login/",
  "/auth/signup/",
  "/auth/google/",
  "/auth/telegram/login/",
  "/auth/telegram/request-code/",
  "/auth/telegram/verify-code/",
];

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false;
  return AUTH_ENDPOINTS.some((ep) => url.includes(ep));
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const data = error.response?.data;
    const url: string | undefined = original?.url;

    // 1. HANDLE BLOCK / MAINTENANCE
    // Skip on auth endpoints — Login/Register handle these inline.
    if (
      error.response?.status === 403 &&
      (data?.block_type === "maintenance" ||
        data?.block_type === "account_blocked" ||
        data?.maintenance ||
        data?.blocked) &&
      !isAuthEndpoint(url)
    ) {
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");

      window.dispatchEvent(
        new CustomEvent("system-restricted", {
          detail: {
            block_type:
              data?.block_type ||
              (data?.maintenance ? "maintenance" : "account_blocked"),
            maintenance: !!data?.maintenance,
            blocked: !!data?.blocked,
            block_reason: data?.block_reason || data?.error || "",
            schedule: data?.schedule || null,
            support_email: data?.support_email || "",
            email: data?.email || "",
            error: data?.error || "",
          },
        })
      );

      return Promise.reject(error);
    }

    // 2. HANDLE TOKEN REFRESH (401)
    if (
      error.response?.status === 401 &&
      !original._retry &&
      localStorage.getItem("refresh_token")
    ) {
      original._retry = true;
      try {
        const refresh = localStorage.getItem("refresh_token");
        const { data: refreshData } = await axios.post(
          `${BASE}/auth/token/refresh/`,
          { refresh }
        );
        localStorage.setItem("access_token", refreshData.access);
        original.headers.Authorization = `Bearer ${refreshData.access}`;
        return api(original);
      } catch (e) {
        localStorage.clear();
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default api;