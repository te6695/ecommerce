import { getScope } from "./host";

export function crossScopeUrl(scope: "admin" | "manage" | "shop", path = "") {
  const proto = window.location.protocol;
  const port = window.location.port ? `:${window.location.port}` : "";

  // Local dev
  if (window.location.hostname.includes("localhost")) {
    return `${proto}//${scope}.localhost${port}${path}`;
  }

  // Production: swap subdomain
  const base = window.location.hostname.replace(/^(admin|manage|shop)\./, "");
  const sub = scope === "shop" ? "" : `${scope}.`;
  return `${proto}//${sub}${base}${path}`;
}