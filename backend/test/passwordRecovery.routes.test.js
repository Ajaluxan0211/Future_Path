import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import bcrypt from "bcryptjs";
import {
  createIpRateLimit,
  createPasswordRecoveryPreBodyRateLimit,
  createPasswordResetAccountRateLimit,
} from "../src/middleware/rateLimit.js";
import {
  createPasswordRecoveryRouter,
  hashPasswordResetToken,
} from "../src/routes/passwordRecovery.routes.js";
import { createPasswordResetEmailSender } from "../src/services/passwordResetEmail.js";
import { createCsrfProtection } from "../src/middleware/csrf.js";

const noLimit = (_req, _res, next) => next();
const knownEmail = "known@example.test";
const testToken = Buffer.alloc(32, 7).toString("base64url");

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

function createApp(router, { csrf = false } = {}) {
  const app = express();
  if (csrf) app.use(createCsrfProtection(["https://futurepath.example.test"]));
  app.use(express.json());
  app.use("/api/auth", router);
  return app;
}

async function post(baseUrl, path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://futurepath.example.test" },
    body: JSON.stringify(body),
  });
  return { response, body: await response.json() };
}

test("forgot-password returns the same 202 response for existing and nonexistent addresses", async (t) => {
  const tasks = [];
  const resetRecord = {};
  const db = {
    user: {
      findUnique: async ({ where }) => where.email === knownEmail ? { id: "user-known" } : null,
      update: async ({ where, data }) => {
        assert.equal(where.id, "user-known");
        Object.assign(resetRecord, data);
      },
      updateMany: async () => ({ count: 0 }),
    },
  };
  const emails = [];
  const router = createPasswordRecoveryRouter({
    db,
    accountRateLimit: noLimit,
    now: () => 1_000_000,
    dispatch: (task) => tasks.push(task),
    sendEmail: async (message) => emails.push(message),
  });
  const baseUrl = await startApi(t, createApp(router));

  const existing = await post(baseUrl, "/api/auth/forgot-password", { email: ` ${knownEmail.toUpperCase()} ` });
  const missing = await post(baseUrl, "/api/auth/forgot-password", { email: "missing@example.test" });
  assert.equal(existing.response.status, 202);
  assert.equal(missing.response.status, 202);
  assert.deepEqual(existing.body, missing.body);
  assert.equal(JSON.stringify(existing.body).includes(knownEmail), false);
  assert.match(resetRecord.passwordResetTokenHash, /^[0-9a-f]{64}$/);
  assert.equal(resetRecord.passwordResetExpiresAt.getTime(), 1_900_000);
  assert.equal(tasks.length, 1);

  await tasks[0]();
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, knownEmail);
  assert.match(emails[0].token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(hashPasswordResetToken(emails[0].token), resetRecord.passwordResetTokenHash);
});

test("forgot-password hides SMTP failure and clears only its matching pending token", async (t) => {
  const tasks = [];
  let matchingCleanup;
  const db = {
    user: {
      findUnique: async () => ({ id: "user-mail-failure" }),
      update: async () => undefined,
      updateMany: async (args) => {
        matchingCleanup = args;
        return { count: 1 };
      },
    },
  };
  const router = createPasswordRecoveryRouter({
    db,
    accountRateLimit: noLimit,
    dispatch: (task) => tasks.push(task),
    sendEmail: async () => { throw new Error("SMTP failure must remain private."); },
  });
  const baseUrl = await startApi(t, createApp(router));
  const result = await post(baseUrl, "/api/auth/forgot-password", { email: knownEmail });
  assert.equal(result.response.status, 202);
  assert.deepEqual(result.body, {
    success: true,
    message: "If an account exists for this email address, password reset instructions will be sent.",
  });
  await tasks[0]();
  assert.equal(matchingCleanup.where.id, "user-mail-failure");
  assert.match(matchingCleanup.where.passwordResetTokenHash, /^[0-9a-f]{64}$/);
  assert.deepEqual(matchingCleanup.data, { passwordResetTokenHash: null, passwordResetExpiresAt: null });
});

test("reset atomically updates the password, consumes the token, and invalidates sessions for each role", async (t) => {
  for (const role of ["USER", "AGENCY", "ADMIN"]) {
    const record = {
      role,
      password: "old-hash",
      passwordResetTokenHash: hashPasswordResetToken(testToken),
      passwordResetExpiresAt: new Date(2_000_000),
      sessionVersion: 4,
    };
    const updates = [];
    const db = {
      user: {
        updateMany: async ({ where, data }) => {
          updates.push({ where, data });
          if (
            where.passwordResetTokenHash !== record.passwordResetTokenHash ||
            record.passwordResetExpiresAt <= where.passwordResetExpiresAt.gt
          ) return { count: 0 };
          record.password = data.password;
          record.passwordResetTokenHash = data.passwordResetTokenHash;
          record.passwordResetExpiresAt = data.passwordResetExpiresAt;
          record.sessionVersion += data.sessionVersion.increment;
          return { count: 1 };
        },
      },
    };
    const router = createPasswordRecoveryRouter({ db, accountRateLimit: noLimit, now: () => 1_000_000 });
    const baseUrl = await startApi(t, createApp(router));
    const result = await post(baseUrl, "/api/auth/reset-password", {
      token: testToken,
      newPassword: "FuturePath Test Password 91!",
    });
    assert.equal(result.response.status, 200, role);
    assert.equal(await bcrypt.compare("FuturePath Test Password 91!", record.password), true);
    assert.equal(record.passwordResetTokenHash, null);
    assert.equal(record.passwordResetExpiresAt, null);
    assert.equal(record.sessionVersion, 5);
    assert.equal(updates.length, 1, "reset is a single atomic database operation");
    assert.equal(updates[0].data.sessionVersion.increment, 1);

    const reused = await post(baseUrl, "/api/auth/reset-password", {
      token: testToken,
      newPassword: "Another Password 92!",
    });
    assert.equal(reused.response.status, 400, role);
    assert.deepEqual(reused.body, {
      success: false,
      message: "This password reset link is invalid or expired. Request a new link and try again.",
    });
  }
});

test("expired, malformed, and bcrypt-oversized reset attempts do not update accounts", async (t) => {
  let updates = 0;
  const db = { user: { updateMany: async () => { updates += 1; return { count: 0 }; } } };
  const router = createPasswordRecoveryRouter({ db, accountRateLimit: noLimit, now: () => 2_000_000 });
  const baseUrl = await startApi(t, createApp(router));

  const malformed = await post(baseUrl, "/api/auth/reset-password", { token: "short", newPassword: "Long enough 123!" });
  const oversized = await post(baseUrl, "/api/auth/reset-password", { token: testToken, newPassword: "🙂".repeat(19) });
  const expired = await post(baseUrl, "/api/auth/reset-password", { token: testToken, newPassword: "Long enough 123!" });
  assert.equal(malformed.response.status, 400);
  assert.equal(oversized.response.status, 400);
  assert.match(oversized.body.message, /72 UTF-8 bytes/);
  assert.equal(expired.response.status, 400);
  assert.deepEqual(expired.body, {
    success: false,
    message: "This password reset link is invalid or expired. Request a new link and try again.",
  });
  assert.equal(updates, 1);
});

test("concurrent reset submissions can consume a token only once", async (t) => {
  const record = {
    passwordResetTokenHash: hashPasswordResetToken(testToken),
    passwordResetExpiresAt: new Date(2_000_000),
    sessionVersion: 0,
  };
  const db = {
    user: {
      updateMany: async ({ where, data }) => {
        if (
          record.passwordResetTokenHash !== where.passwordResetTokenHash ||
          record.passwordResetExpiresAt <= where.passwordResetExpiresAt.gt
        ) return { count: 0 };
        record.passwordResetTokenHash = data.passwordResetTokenHash;
        record.passwordResetExpiresAt = data.passwordResetExpiresAt;
        record.sessionVersion += data.sessionVersion.increment;
        return { count: 1 };
      },
    },
  };
  const router = createPasswordRecoveryRouter({ db, accountRateLimit: noLimit, now: () => 1_000_000 });
  const baseUrl = await startApi(t, createApp(router));
  const submissions = await Promise.all([
    post(baseUrl, "/api/auth/reset-password", { token: testToken, newPassword: "Concurrent Password 1!" }),
    post(baseUrl, "/api/auth/reset-password", { token: testToken, newPassword: "Concurrent Password 2!" }),
  ]);
  assert.deepEqual(submissions.map(({ response }) => response.status).sort(), [200, 400]);
  assert.equal(record.sessionVersion, 1);
});

test("IP recovery limits run before JSON parsing and count malformed requests", async (t) => {
  const app = express();
  app.use(createPasswordRecoveryPreBodyRateLimit({
    requestLimiter: createIpRateLimit({ windowMs: 60_000, max: 2, message: "request limited" }),
    confirmLimiter: createIpRateLimit({ windowMs: 60_000, max: 1, message: "reset limited" }),
  }));
  app.use(express.json());
  app.post("/api/auth/forgot-password", (_req, res) => res.sendStatus(204));
  app.post("/api/auth/reset-password", (_req, res) => res.sendStatus(204));
  app.use((error, _req, res, next) => {
    if (error?.type === "entity.parse.failed") return res.status(400).json({ success: false });
    return next(error);
  });
  const baseUrl = await startApi(t, app);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/forgot-password${attempt ? "/" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": `203.0.113.${attempt + 1}` },
      body: "{",
    });
    assert.equal(response.status, 400);
  }
  assert.equal((await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  })).status, 429);

  assert.equal((await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  })).status, 429);
});

test("per-account recovery throttling uses normalized addresses without exposing them", async (t) => {
  const app = express();
  app.use(express.json());
  app.use(createPasswordResetAccountRateLimit({ windowMs: 60_000, max: 1, secret: "isolated-test-hmac-key" }));
  app.post("/recovery", (_req, res) => res.sendStatus(204));
  const baseUrl = await startApi(t, app);

  assert.equal((await fetch(`${baseUrl}/recovery`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: " Known@Example.Test " }),
  })).status, 204);
  const limited = await fetch(`${baseUrl}/recovery`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: knownEmail }),
  });
  assert.equal(limited.status, 429);
  assert.equal((await limited.text()).includes(knownEmail), false);
});

test("reset requests remain behind the existing Origin and CSRF protection", async (t) => {
  const db = { user: { updateMany: async () => ({ count: 0 }) } };
  const app = createApp(createPasswordRecoveryRouter({ db, accountRateLimit: noLimit }), { csrf: true });
  const baseUrl = await startApi(t, app);

  const rejected = await fetch(`${baseUrl}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: testToken, newPassword: "Valid Reset Password 78!" }),
  });
  assert.equal(rejected.status, 403);

  const allowed = await post(baseUrl, "/api/auth/reset-password", {
    token: testToken,
    newPassword: "Valid Reset Password 78!",
  });
  assert.equal(allowed.response.status, 400);
});

test("Resend-compatible SMTP adapter uses trusted HTTPS config and mocked delivery", async () => {
  const messages = [];
  let smtpOptions;
  const sendEmail = createPasswordResetEmailSender({
    env: {
      NODE_ENV: "production",
      PUBLIC_APP_URL: "https://futurepath.example.test",
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "test-smtp-user",
      SMTP_PASSWORD: "test-smtp-password",
      EMAIL_FROM: "FuturePath <no-reply@example.test>",
    },
    createTransport: (options) => {
      smtpOptions = options;
      return { sendMail: async (message) => messages.push(message) };
    },
  });
  await sendEmail({ to: knownEmail, token: testToken });
  assert.equal(smtpOptions.host, "smtp.example.test");
  assert.equal(smtpOptions.secure, true);
  assert.equal(smtpOptions.tls.minVersion, "TLSv1.2");
  assert.equal(messages.length, 1);
  assert.match(messages[0].text, /https:\/\/futurepath\.example\.test\/reset-password#token=/);
  assert.equal(messages[0].text.includes("Host:"), false);
  assert.equal(messages[0].to, knownEmail);
});
