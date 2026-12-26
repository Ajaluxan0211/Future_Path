import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import http from "node:http";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { createAuthRouter } from "../src/routes/auth.routes.js";
import { createPasswordRecoveryRouter, hashPasswordResetToken } from "../src/routes/passwordRecovery.routes.js";
import { createRequireAuth, requireAdmin } from "../src/middleware/auth.js";
import { isPrivateApiRequest, privateResponseCacheProtection } from "../src/middleware/privateResponseCache.js";
import { createCsrfProtection } from "../src/middleware/csrf.js";
import {
  createIpRateLimit,
  createPasswordRecoveryPreBodyRateLimit,
  createPasswordResetAccountRateLimit,
} from "../src/middleware/rateLimit.js";

const secret = "isolated-cookie-session-reset-integration-secret";
const oldPassword = "Old Password 1!";
const newPassword = "Replacement Password 2!";
const email = "recovery-session@example.test";
const noLimit = (_req, _res, next) => next();

test("private cache guard covers private and administrative routes without covering public catalogs", () => {
  const isPrivate = (pathname, method = "GET") => isPrivateApiRequest({ path: pathname, method });
  for (const path of [
    "/api/auth/me",
    "/api/auth/forgot-password",
    "/api/student/enquiries",
    "/api/agency/register",
    "/api/agency/mine",
    "/api/agency/profile",
    "/api/agency/enquiries",
    "/api/agency/admin/agency-1/documents/license",
    "/api/admin/dashboard/summary",
    "/api/countries/admin/all",
    "/api/scam-reports/admin",
    "/api/scam-reports/report-1/status",
    "/api/scam-reports",
    "/api/stories/admin/all",
  ]) assert.equal(isPrivate(path, path === "/api/scam-reports/report-1/status" ? "PATCH" : path === "/api/scam-reports" ? "POST" : "GET"), true, path);
  assert.equal(isPrivate("/API/AUTH/me"), true);
  assert.equal(isPrivate("/api/%61uth/me"), true);

  assert.equal(isPrivate("/api/countries", "POST"), true);
  assert.equal(isPrivate("/api/countries/country-1", "PATCH"), true);
  assert.equal(isPrivate("/api/countries"), false);
  assert.equal(isPrivate("/api/courses"), false);
  assert.equal(isPrivate("/api/scam-reports/report-1/status"), false);
  assert.equal(isPrivate("/api/universities"), false);
  assert.equal(isPrivate("/api/visas"), false);
  assert.equal(isPrivate("/api/scholarships"), false);
  assert.equal(isPrivate("/api/agency/public"), false);
  assert.equal(isPrivate("/api/scam-reports"), false);
});

async function startApi(t, app) {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function parseSetCookie(response) {
  const value = response.headers.get("set-cookie") || "";
  const cookie = value.split(";", 1)[0];
  assert.equal(/^token=.+$/.test(cookie), true, "login should set the HttpOnly session cookie");
  return cookie;
}

function assertNoStore(response) {
  assert.equal(response.headers.get("cache-control"), "no-store");
}

function createAccountDatabase(account) {
  return {
    user: {
      findUnique: async ({ where }) => {
        if (where.email === account.email || where.id === account.id) return account;
        return null;
      },
      update: async ({ where, data }) => {
        assert.equal(where.id, account.id);
        Object.assign(account, data);
        return account;
      },
      updateMany: async ({ where, data }) => {
        if (where.passwordResetTokenHash !== undefined) {
          if (
            account.passwordResetTokenHash !== where.passwordResetTokenHash ||
            !account.passwordResetExpiresAt ||
            account.passwordResetExpiresAt <= where.passwordResetExpiresAt.gt
          ) return { count: 0 };
          account.password = data.password;
          account.passwordResetTokenHash = data.passwordResetTokenHash;
          account.passwordResetExpiresAt = data.passwordResetExpiresAt;
          account.sessionVersion += data.sessionVersion.increment;
          return { count: 1 };
        }
        if (where.id === account.id && where.sessionVersion === account.sessionVersion) {
          account.sessionVersion += data.sessionVersion.increment;
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
  };
}

async function jsonResponse(response) {
  return response.json().catch(() => ({}));
}

function manualConditionalGet(url, etag) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, { headers: { "If-None-Match": etag } }, (response) => {
      response.resume();
      response.once("end", () => resolve(response));
    });
    request.once("error", reject);
  });
}

test("two independent cookie sessions are invalidated by password reset and private responses cannot 304", async (t) => {
  const account = {
    id: "recovery-user",
    name: "Recovery Test",
    email,
    password: await bcrypt.hash(oldPassword, 4),
    role: "USER",
    sessionVersion: 0,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
  };
  const db = createAccountDatabase(account);
  const requireAuth = createRequireAuth({ db, secretProvider: () => secret });
  const emailTasks = [];
  let deliveredToken = "";
  const app = express();
  app.use(privateResponseCacheProtection);
  app.use(express.json());
  app.use(cookieParser());
  app.use(createCsrfProtection([]));
  app.use("/api/auth", createAuthRouter({
    db,
    authenticate: requireAuth,
    sessionToken: (user) => jwt.sign(
      { userId: user.id, sessionVersion: user.sessionVersion },
      secret,
      { expiresIn: "1d", algorithm: "HS256" },
    ),
    secretProvider: () => secret,
  }));
  app.use("/api/auth", createPasswordRecoveryRouter({
    db,
    accountRateLimit: noLimit,
    dispatch: (task) => emailTasks.push(task),
    sendEmail: async ({ token }) => { deliveredToken = token; },
  }));
  app.get("/api/admin/private", requireAuth, requireAdmin, (_req, res) => res.json({ success: true }));
  app.get("/api/courses", (_req, res) => res.json({ success: true, courses: [] }));
  app.get("/api/agency/public", (_req, res) => res.json({ success: true, agencies: [] }));
  const baseUrl = await startApi(t, app);

  async function login() {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({ email, password: oldPassword, role: "student" }),
    });
    assert.equal(response.status, 200);
    assertNoStore(response);
    return { cookie: parseSetCookie(response) };
  }

  const sessionA = await login();
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  const sessionB = await login();
  assert.equal(sessionA.cookie !== sessionB.cookie, true, "sessions use independent cookie jars");

  for (const jar of [sessionA, sessionB]) {
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: jar.cookie },
    });
    assert.equal(response.status, 200);
    assertNoStore(response);
    assert.equal((await jsonResponse(response)).user.id, account.id);
  }

  const privateConditional = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: sessionA.cookie, "If-None-Match": "*", "If-Modified-Since": new Date().toUTCString() },
  });
  assert.equal(privateConditional.status, 200);
  assertNoStore(privateConditional);

  const forbiddenAdmin = await fetch(`${baseUrl}/api/admin/private`, {
    headers: { Cookie: sessionA.cookie, "If-None-Match": "*" },
  });
  assert.equal(forbiddenAdmin.status, 403);
  assertNoStore(forbiddenAdmin);

  const csrfRejected = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: sessionA.cookie, "If-None-Match": "*" },
  });
  assert.equal(csrfRejected.status, 403);
  assertNoStore(csrfRejected);

  const recoveryResponse = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ email }),
  });
  assert.equal(recoveryResponse.status, 202);
  assertNoStore(recoveryResponse);
  assert.equal(emailTasks.length, 1);
  await emailTasks[0]();
  assert.equal(/^[A-Za-z0-9_-]{43}$/.test(deliveredToken), true);

  const resetResponse = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ token: deliveredToken, newPassword }),
  });
  assert.equal(resetResponse.status, 200);
  assertNoStore(resetResponse);
  assert.equal(account.sessionVersion, 1);

  for (const jar of [sessionA, sessionB]) {
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: jar.cookie, "If-None-Match": "*", "If-Modified-Since": new Date().toUTCString() },
    });
    assert.equal(response.status, 401);
    assert.notEqual(response.status, 304);
    assertNoStore(response);
  }

  const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ email, password: oldPassword, role: "student" }),
  });
  assert.equal(oldLogin.status, 401);
  assertNoStore(oldLogin);

  const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ email, password: newPassword, role: "student" }),
  });
  assert.equal(newLogin.status, 200);
  assertNoStore(newLogin);
  const newSession = parseSetCookie(newLogin);
  const newMe = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: newSession } });
  assert.equal(newMe.status, 200);
  assertNoStore(newMe);

  const replay = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ token: deliveredToken, newPassword: "Third Password 3!" }),
  });
  assert.equal(replay.status, 400);
  assertNoStore(replay);

  const expiredToken = randomBytes(32).toString("base64url");
  account.passwordResetTokenHash = hashPasswordResetToken(expiredToken);
  account.passwordResetExpiresAt = new Date(Date.now() - 1_000);
  const beforeExpiredAttemptVersion = account.sessionVersion;
  const beforeExpiredAttemptPassword = account.password;
  const expired = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ token: expiredToken, newPassword: "Another Password 4!" }),
  });
  assert.equal(expired.status, 400);
  assert.equal(account.sessionVersion, beforeExpiredAttemptVersion);
  assert.equal(account.password === beforeExpiredAttemptPassword, true);
  assertNoStore(expired);

  const publicFirst = await fetch(`${baseUrl}/api/courses`);
  const publicEtag = publicFirst.headers.get("etag");
  assert.ok(publicEtag, "public catalog ETag behavior remains enabled");
  assert.notEqual(publicFirst.headers.get("cache-control"), "no-store");
  const publicConditionalResponse = await manualConditionalGet(`${baseUrl}/api/courses`, publicEtag);
  assert.equal(publicConditionalResponse.statusCode, 304);

  const agencyFirst = await fetch(`${baseUrl}/api/agency/public`);
  const agencyEtag = agencyFirst.headers.get("etag");
  assert.ok(agencyEtag);
  assert.notEqual(agencyFirst.headers.get("cache-control"), "no-store");
  const agencyConditional = await manualConditionalGet(`${baseUrl}/api/agency/public`, agencyEtag);
  assert.equal(agencyConditional.statusCode, 304);
});

test("recovery request and account rate limits remain effective under private no-store protection", async (t) => {
  const db = { user: { findUnique: async () => null } };
  const app = express();
  app.use(privateResponseCacheProtection);
  app.use(express.json());
  app.use(createCsrfProtection([]));
  app.use(createPasswordRecoveryPreBodyRateLimit({
    requestLimiter: createIpRateLimit({ windowMs: 60_000, max: 2, message: "IP recovery limit reached." }),
    confirmLimiter: noLimit,
  }));
  app.use("/api/auth", createPasswordRecoveryRouter({
    db,
    accountRateLimit: createPasswordResetAccountRateLimit({ windowMs: 60_000, max: 1, secret: "isolated-account-rate-secret" }),
    dispatch: () => undefined,
  }));
  const baseUrl = await startApi(t, app);
  const request = () => fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({ email: "limit-test@example.test" }),
  });

  const first = await request();
  assert.equal(first.status, 202);
  assertNoStore(first);
  const second = await request();
  assert.equal(second.status, 429);
  assert.ok(Number(second.headers.get("retry-after")) > 0);
  assertNoStore(second);
});
