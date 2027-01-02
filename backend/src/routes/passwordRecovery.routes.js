import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import prisma from "../lib/prisma.js";
import { passwordResetAccountRateLimit } from "../middleware/rateLimit.js";
import { sendPasswordResetEmail } from "../services/passwordResetEmail.js";

const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PASSWORD_RESET_RESPONSE = Object.freeze({
  success: true,
  message: "If an account exists for this email address, password reset instructions will be sent.",
});
const INVALID_RESET_RESPONSE = Object.freeze({
  success: false,
  message: "This password reset link is invalid or expired. Request a new link and try again.",
});

export function hashPasswordResetToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidNewPassword(password) {
  return typeof password === "string" &&
    password.length >= 8 &&
    Buffer.byteLength(password, "utf8") <= 72;
}

export function createPasswordRecoveryRouter({
  db = prisma,
  sendEmail = sendPasswordResetEmail,
  accountRateLimit = passwordResetAccountRateLimit,
  now = () => Date.now(),
  dispatch = (task) => setImmediate(task),
} = {}) {
  const router = Router();

  router.post("/forgot-password", accountRateLimit, async (req, res) => {
    const requestStartedAt = Date.now();
    const respondGenerically = async () => {
      const responseFloorRemaining = 100 - (Date.now() - requestStartedAt);
      if (responseFloorRemaining > 0) {
        await new Promise((resolve) => setTimeout(resolve, responseFloorRemaining));
      }
      return res.status(202).json(PASSWORD_RESET_RESPONSE);
    };

    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }

    let user;
    try {
      user = await db.user.findUnique({ where: { email }, select: { id: true } });
    } catch {
      return respondGenerically();
    }

    if (!user) return respondGenerically();

    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashPasswordResetToken(token);
    try {
      await db.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: new Date(now() + 15 * 60 * 1000),
        },
      });
    } catch {
      return respondGenerically();
    }

    dispatch(async () => {
      try {
        await sendEmail({ to: email, token });
      } catch {
        try {
          await db.user.updateMany({
            where: { id: user.id, passwordResetTokenHash: tokenHash },
            data: { passwordResetTokenHash: null, passwordResetExpiresAt: null },
          });
        } catch {
          // The token remains unusable by the client unless the message was delivered.
        }
      }
    });

    return respondGenerically();
  });

  router.post("/reset-password", async (req, res) => {
    const { token, newPassword } = req.body ?? {};
    if (typeof token !== "string" || !RESET_TOKEN_PATTERN.test(token)) {
      return res.status(400).json(INVALID_RESET_RESPONSE);
    }
    if (!isValidNewPassword(newPassword)) {
      return res.status(400).json({
        success: false,
        message: "Use a password of at least 8 characters and no more than 72 UTF-8 bytes.",
      });
    }

    let passwordHash;
    try {
      passwordHash = await bcrypt.hash(newPassword, 12);
    } catch {
      return res.status(400).json(INVALID_RESET_RESPONSE);
    }

    try {
      const result = await db.user.updateMany({
        where: {
          passwordResetTokenHash: hashPasswordResetToken(token),
          passwordResetExpiresAt: { gt: new Date(now()) },
        },
        data: {
          password: passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          sessionVersion: { increment: 1 },
        },
      });

      if (result.count !== 1) return res.status(400).json(INVALID_RESET_RESPONSE);
      return res.json({
        success: true,
        message: "Your password has been reset. Sign in again with your new password.",
      });
    } catch {
      return res.status(500).json({ success: false, message: "Password reset could not be completed. Please try again." });
    }
  });

  return router;
}

export default createPasswordRecoveryRouter();
