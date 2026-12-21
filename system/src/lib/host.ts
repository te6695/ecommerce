export type AppScope = "admin" | "manage" | "shop";

export function getScope(): AppScope {
  const host = window.location.hostname.toLowerCase();

  // Local: admin.localhost, manage.localhost, shop.localhost
  if (host.startsWith("admin.")) return "admin";
  if (host.startsWith("manage.")) return "manage";
  if (host.startsWith("shop.")) return "shop";

  // Production: admin.example.com, manage.example.com, example.com
  const parts = host.split(".");
  if (parts.length >= 3 && parts[0] === "admin") return "admin";
  if (parts.length >= 3 && parts[0] === "manage") return "manage";

  return "shop";
}