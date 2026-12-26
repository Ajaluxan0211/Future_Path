import jwt from "jsonwebtoken";

export function createSessionToken(user, secret = process.env.JWT_SECRET) {
  if (typeof secret !== "string" || !secret) {
    throw new Error("JWT_SECRET is required to issue a session.");
  }
  if (!user?.id || !Number.isSafeInteger(user.sessionVersion) || user.sessionVersion < 0) {
    throw new Error("A valid user session version is required.");
  }

  return jwt.sign(
    { userId: user.id, sessionVersion: user.sessionVersion },
    secret,
    { expiresIn: "1d", algorithm: "HS256" },
  );
}
