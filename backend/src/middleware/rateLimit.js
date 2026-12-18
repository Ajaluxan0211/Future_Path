function createIpRateLimit({ windowMs, max, message }) {
  const attempts = new Map();
  const maxTrackedKeys = 10_000;

  return function ipRateLimit(req, res, next) {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || "unknown";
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
