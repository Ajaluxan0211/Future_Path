import jwt from "jsonwebtoken";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ORIGIN_ERROR = {
  success: false,
  message: "Request origin could not be verified.",
};

function hasVerifiedBearerToken(req) {
  // A bearer request is exempt from browser Origin requirements only when it
  // carries a valid FuturePath JWT and no cookie session is also present.
  if (req.cookies?.token) return false;

  const authorization = req.get("authorization") || "";
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match || !process.env.JWT_SECRET) return false;

  try {
    const claims = jwt.verify(match[1], process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    return typeof claims?.userId === "string" && claims.userId.length > 0;
  } catch {
    return false;
  }
}

function isSameOriginRequest(origin, req) {
  try {
    const parsedOrigin = new URL(origin);
    const requestHost = req.get("host");
    return Boolean(
      requestHost &&
      parsedOrigin.origin === origin &&
      parsedOrigin.host === requestHost.toLowerCase() &&
      parsedOrigin.protocol === `${req.protocol}:`
    );
  } catch {
    return false;
  }
}

export function createCsrfProtection(allowedOrigins = []) {
  const trustedOrigins = new Set(allowedOrigins);

  return function csrfProtection(req, res, next) {
    if (SAFE_METHODS.has(req.method.toUpperCase())) return next();

    const origin = req.get("origin");
    if (origin) {
      if (trustedOrigins.has(origin) || isSameOriginRequest(origin, req)) {
        return next();
      }
      return res.status(403).json(ORIGIN_ERROR);
    }

    if (hasVerifiedBearerToken(req)) return next();

    // Missing Origin is not treated as same-origin. Cookie-authenticated and
    // anonymous browser mutations must present an allowed Origin.
    return res.status(403).json(ORIGIN_ERROR);
  };
}
