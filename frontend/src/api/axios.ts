import axios from "axios";

const BASE = (
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

const api = axios.create({
  baseURL: BASE,
  headers: { "Content-Type": "application/json" },
});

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

    // 1. HANDLE BLOCK / MAINTENANCE (Force Redirect)
    if (error.response?.status === 403 && (data?.maintenance || data?.blocked)) {
      // Clear tokens immediately
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      
      // Dispatch a custom event to trigger the AuthContext redirect
      window.dispatchEvent(
        new CustomEvent("system-restricted", { detail: data })
      );
      
      // Return a rejected promise so the calling component (Cart/Checkout) stops execution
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
        const { data: refreshData } = await axios.post(`${BASE}/auth/token/refresh/`, {
          refresh,
        });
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