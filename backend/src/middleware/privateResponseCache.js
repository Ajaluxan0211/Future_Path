const PRIVATE_PREFIXES = [
  "/api/auth",
  "/api/student",
  "/api/admin",
  "/api/agency/enquiries",
  "/api/agency/register",
  "/api/agency/mine",
  "/api/agency/profile",
  "/api/agency/admin",
  "/api/db-check",
];

function isPrefixMatch(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPrivateApiRequest(req) {
  const rawPathname = String(req.path || req.url || "").split("?", 1)[0];
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch {
    pathname = rawPathname;
  }
  pathname = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const method = String(req.method || "GET").toUpperCase();

  if (PRIVATE_PREFIXES.some((prefix) => isPrefixMatch(pathname, prefix))) return true;

  if (pathname === "/api/stories/admin" || pathname.startsWith("/api/stories/admin/")) return true;
  if (pathname === "/api/stories" && method === "POST") return true;
  if (pathname === "/api/scam-reports" && method === "POST") return true;

  if (
    pathname === "/api/scam-reports/admin" ||
    (method === "PATCH" && /^\/api\/scam-reports\/[^/]+\/(?:status|note|priority)$/.test(pathname))
  ) return true;

  if (pathname === "/api/countries/admin" || pathname.startsWith("/api/countries/admin/")) return true;
  if (pathname === "/api/countries" && method === "POST") return true;
  if (/^\/api\/countries\/[^/]+(?:\/status)?$/.test(pathname) && ["PATCH", "DELETE"].includes(method)) return true;

  return false;
}

/**
 * Prevent private JSON responses from being reused or conditionally served.
 * This is deliberately route-aware: public catalog and agency listing
 * responses retain their existing ETag and cache behavior.
 */
export function privateResponseCacheProtection(req, res, next) {
  if (isPrivateApiRequest(req)) {
    res.setHeader("Cache-Control", "no-store");
    delete req.headers["if-none-match"];
    delete req.headers["if-modified-since"];
  }
  next();
}

export default privateResponseCacheProtection;
