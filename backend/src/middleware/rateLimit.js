import { createHmac, randomBytes } from "node:crypto";

export function createIpRateLimit({ windowMs, max, message, keyGenerator = (req) => req.ip || req.socket?.remoteAddress || "unknown" }) {
  const attempts = new Map();
  const maxTrackedKeys = 10_000;

  return function ipRateLimit(req, res, next) {
    const now = Date.now();
    const key = keyGenerator(req) || "unknown";
    let window = attempts.get(key);

    if (!window || window.expiresAt <= now) {
      if (attempts.size >= maxTrackedKeys) {
        for (const [trackedKey, trackedWindow] of attempts) {
          if (trackedWindow.expiresAt <= now) attempts.delete(trackedKey);
        }
        if (attempts.size >= maxTrackedKeys) {
          attempts.delete(attempts.keys().next().value);
        }
      }
      window = { count: 0, expiresAt: now + windowMs };
      attempts.set(key, window);
    }

    if (window.count >= max) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((window.expiresAt - now) / 1000))));
      return res.status(429).json({
        success: false,
        message,
      });
    }

    window.count += 1;
    return next();
  };
}

export const loginRateLimit = createIpRateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many login attempts. Please try again later.",
});

export const registrationRateLimit = createIpRateLimit({
  windowMs: 60 * 60 * 1000,
  max: 8,
  message: "Too many registration attempts. Please try again later.",
});

function configuredInteger(name, fallback, minimum, maximum) {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : fallback;
}

const agencyEnquiryWindowMs = configuredInteger(
  "AGENCY_ENQUIRY_RATE_WINDOW_MS",
  15 * 60 * 1000,
  60 * 1000,
  24 * 60 * 60 * 1000,
);
const agencyEnquiryMax = configuredInteger("AGENCY_ENQUIRY_RATE_LIMIT", 10, 1, 1000);
const scamReportWindowMs = configuredInteger(
  "SCAM_REPORT_RATE_WINDOW_MS",
  15 * 60 * 1000,
  60 * 1000,
  24 * 60 * 60 * 1000,
);
const scamReportMax = configuredInteger("SCAM_REPORT_RATE_LIMIT", 5, 1, 1000);
const passwordResetRequestWindowMs = configuredInteger(
  "PASSWORD_RESET_REQUEST_RATE_WINDOW_MS",
  15 * 60 * 1000,
  60 * 1000,
  24 * 60 * 60 * 1000,
);
const passwordResetRequestMax = configuredInteger("PASSWORD_RESET_REQUEST_RATE_LIMIT", 5, 1, 1000);
const passwordResetConfirmWindowMs = configuredInteger(
  "PASSWORD_RESET_CONFIRM_RATE_WINDOW_MS",
  15 * 60 * 1000,
  60 * 1000,
  24 * 60 * 60 * 1000,
);
const passwordResetConfirmMax = configuredInteger("PASSWORD_RESET_CONFIRM_RATE_LIMIT", 10, 1, 1000);
const passwordResetAccountWindowMs = configuredInteger(
  "PASSWORD_RESET_ACCOUNT_RATE_WINDOW_MS",
  60 * 60 * 1000,
  60 * 1000,
  24 * 60 * 60 * 1000,
);
const passwordResetAccountMax = configuredInteger("PASSWORD_RESET_ACCOUNT_RATE_LIMIT", 3, 1, 1000);

const directPeerAddress = (req) => req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown";
const passwordResetAccountKey = process.env.JWT_SECRET || randomBytes(32);

export const passwordResetRequestRateLimit = createIpRateLimit({
  windowMs: passwordResetRequestWindowMs,
  max: passwordResetRequestMax,
  message: "Too many password recovery requests. Please try again later.",
  keyGenerator: directPeerAddress,
});

export const passwordResetConfirmRateLimit = createIpRateLimit({
  windowMs: passwordResetConfirmWindowMs,
  max: passwordResetConfirmMax,
  message: "Too many password reset attempts. Please request a new reset link later.",
  keyGenerator: directPeerAddress,
});

export function createPasswordRecoveryPreBodyRateLimit({
  requestLimiter = passwordResetRequestRateLimit,
  confirmLimiter = passwordResetConfirmRateLimit,
} = {}) {
  return (req, res, next) => {
    const normalizedPath = req.path.replace(/\/+$/, "") || "/";
    if (req.method !== "POST") return next();
    if (normalizedPath === "/api/auth/forgot-password") return requestLimiter(req, res, next);
    if (normalizedPath === "/api/auth/reset-password") return confirmLimiter(req, res, next);
    return next();
  };
}

export const passwordRecoveryPreBodyRateLimit = createPasswordRecoveryPreBodyRateLimit();

export function createPasswordResetAccountRateLimit({
  windowMs = passwordResetAccountWindowMs,
  max = passwordResetAccountMax,
  secret = passwordResetAccountKey,
} = {}) {
  const emailLimiter = createIpRateLimit({
    windowMs,
    max,
    message: "Too many password recovery requests. Please try again later.",
    keyGenerator: (req) => createHmac("sha256", secret)
      .update(String(req.body.email).trim().toLowerCase())
      .digest("hex"),
  });

  return (req, res, next) => {
    const email = req.body?.email;
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return next();
    }
    return emailLimiter(req, res, next);
  };
}

export const passwordResetAccountRateLimit = createPasswordResetAccountRateLimit();

export function createScamReportRateLimit({
  windowMs = scamReportWindowMs,
  max = scamReportMax,
} = {}) {
  return createIpRateLimit({
    windowMs,
    max,
    message: "Too many scam reports were submitted recently. Please try again later.",
    keyGenerator: (req) => req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown",
  });
}

export const scamReportRateLimit = createScamReportRateLimit();

// Use the direct socket peer address. Arbitrary X-Forwarded-For values are
// ignored; deployments behind trusted proxies should enforce this limit at
// the edge or configure a verified proxy-aware key generator deliberately.
export const agencyEnquiryRateLimit = createIpRateLimit({
  windowMs: agencyEnquiryWindowMs,
  max: agencyEnquiryMax,
  message: "Too many enquiries were submitted recently. Please wait before trying again.",
  keyGenerator: (req) => req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown",
});
