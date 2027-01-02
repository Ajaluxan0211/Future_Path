
import jwt from "jsonwebtoken";
import prisma from "../lib/prisma.js";

export function createRequireAuth({ db = prisma, secretProvider = () => process.env.JWT_SECRET } = {}) {
  return async function requireAuthenticatedSession(req, res, next) {
    try {
      const authHeader = req.headers.authorization;
      const bearerToken = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7)
        : null;

      const token = req.cookies?.token || bearerToken;

      if (!token) {
        return res.status(401).json({
          success: false,
          message: "Please log in to continue.",
        });
      }

      const decoded = jwt.verify(token, secretProvider(), {
        algorithms: ["HS256"],
      });
      if (
        typeof decoded?.userId !== "string" ||
        !Number.isSafeInteger(decoded.sessionVersion) ||
        decoded.sessionVersion < 0
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid or expired login session.",
        });
      }

      const user = await db.user.findUnique({
        where: { id: decoded.userId },
      });

      if (!user || decoded.sessionVersion !== user.sessionVersion) {
        return res.status(401).json({
          success: false,
          message: "Invalid or expired login session.",
        });
      }

      req.user = user;
      next();
    } catch {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired login session.",
      });
    }
  };
}

export const requireAuth = createRequireAuth();

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  if (req.user.role !== "ADMIN") {
    return res.status(403).json({
      success: false,
      message: "Administrator access required.",
    });
  }

  next();
}
