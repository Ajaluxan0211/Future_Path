import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createRequireAuth } from "../src/middleware/auth.js";
import { createAuthRouter } from "../src/routes/auth.routes.js";
import { createSessionToken } from "../src/services/sessionTokens.js";

const secret = "isolated-session-version-test-secret";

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

async function makeRequest(url, { method = "GET", token, body } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return response;
}

function tokenFromCookie(response) {
  const cookie = response.headers.get("set-cookie") || "";
  const match = /(?:^|[,;]\s*)token=([^;,]*)/.exec(cookie);
  return match?.[1] || "";
}

test("login issues versioned HS256 JWTs for student, agency, and admin accounts", async (t) => {
  const users = new Map();
  for (const [email, role] of [
    ["student@example.test", "USER"],
    ["agency@example.test", "AGENCY"],
    ["admin@example.test", "ADMIN"],
  ]) {
    users.set(email, {
      id: `account-${role.toLowerCase()}`,
      name: role,
      email,
      password: await bcrypt.hash("Correct Test Password 1!", 4),
      role,
      sessionVersion: 3,
    });
  }
  const app = express();
  app.use(express.json(), cookieParser());
  app.use("/api/auth", createAuthRouter({
    db: { user: { findUnique: async ({ where }) => users.get(where.email) ?? null } },
    sessionToken: (user) => createSessionToken(user, secret),
    secretProvider: () => secret,
  }));
  const baseUrl = await startApi(t, app);

  for (const [email, role, expectedRole] of [
    ["student@example.test", "student", "USER"],
    ["agency@example.test", "agency", "AGENCY"],
    ["admin@example.test", "admin", "ADMIN"],
  ]) {
    const response = await makeRequest(`${baseUrl}/api/auth/login`, {
      method: "POST",
      body: { email, password: "Correct Test Password 1!", role },
    });
    assert.equal(response.status, 200, expectedRole);
    const decoded = jwt.verify(tokenFromCookie(response), secret, { algorithms: ["HS256"] });
    assert.equal(decoded.userId, `account-${expectedRole.toLowerCase()}`);
    assert.equal(decoded.sessionVersion, 3);
  }
});

test("requireAuth rejects unversioned, stale, expired, and version-mismatched JWTs", async (t) => {
  const users = new Map([
    ["version-zero", { id: "version-zero", role: "USER", sessionVersion: 0 }],
    ["version-one", { id: "version-one", role: "AGENCY", sessionVersion: 1 }],
  ]);
  let lookups = 0;
  const requireAuth = createRequireAuth({
    db: { user: { findUnique: async ({ where }) => { lookups += 1; return users.get(where.id) ?? null; } } },
    secretProvider: () => secret,
  });
  const app = express();
  app.get("/guard", requireAuth, (req, res) => res.json({ success: true, role: req.user.role }));
  const baseUrl = await startApi(t, app);

  const legacy = jwt.sign({ userId: "version-zero" }, secret, { expiresIn: "1h", algorithm: "HS256" });
  assert.equal((await makeRequest(`${baseUrl}/guard`, { token: legacy })).status, 401);
  assert.equal(lookups, 0, "unversioned tokens are rejected before user lookup");

  const validVersion = createSessionToken(users.get("version-zero"), secret);
  assert.equal((await makeRequest(`${baseUrl}/guard`, { token: validVersion })).status, 200);

  const staleVersion = jwt.sign({ userId: "version-one", sessionVersion: 0 }, secret, { expiresIn: "1h", algorithm: "HS256" });
  assert.equal((await makeRequest(`${baseUrl}/guard`, { token: staleVersion })).status, 401);

  const expired = jwt.sign({ userId: "version-zero", sessionVersion: 0 }, secret, { expiresIn: -1, algorithm: "HS256" });
  assert.equal((await makeRequest(`${baseUrl}/guard`, { token: expired })).status, 401);
});

test("logout increments the current version and cannot revoke a newer session with a stale token", async (t) => {
  const account = { id: "logout-account", sessionVersion: 4 };
  const updates = [];
  const db = {
    user: {
      updateMany: async ({ where, data }) => {
        updates.push({ where, data });
        if (where.id !== account.id || where.sessionVersion !== account.sessionVersion) return { count: 0 };
        account.sessionVersion += data.sessionVersion.increment;
        return { count: 1 };
      },
    },
  };
  const app = express();
  app.use(cookieParser());
  app.use("/api/auth", createAuthRouter({ db, secretProvider: () => secret }));
  const baseUrl = await startApi(t, app);

  const currentToken = createSessionToken(account, secret);
  const currentResponse = await makeRequest(`${baseUrl}/api/auth/logout`, { method: "POST", token: currentToken });
  assert.equal(currentResponse.status, 200);
  assert.equal((await currentResponse.clone().json()).allSessionsInvalidated, true);
  assert.equal(account.sessionVersion, 5);
  assert.deepEqual(updates[0], {
    where: { id: "logout-account", sessionVersion: 4 },
    data: { sessionVersion: { increment: 1 } },
  });
  assert.match(currentResponse.headers.get("set-cookie") || "", /token=;/);

  const staleToken = jwt.sign({ userId: account.id, sessionVersion: 4 }, secret, { expiresIn: "1h", algorithm: "HS256" });
  const staleResponse = await makeRequest(`${baseUrl}/api/auth/logout`, { method: "POST", token: staleToken });
  assert.equal(staleResponse.status, 200);
  assert.equal((await staleResponse.clone().json()).allSessionsInvalidated, false);
  assert.equal(account.sessionVersion, 5);
  assert.equal(updates.length, 2);
  assert.match(staleResponse.headers.get("set-cookie") || "", /token=;/);
});

test("an expired but correctly versioned JWT can revoke sessions without bypassing version checks", async (t) => {
  const account = { id: "expired-account", sessionVersion: 0 };
  let updateCalls = 0;
  const app = express();
  app.use(cookieParser());
  app.use("/api/auth", createAuthRouter({
    db: { user: { updateMany: async ({ where }) => {
      updateCalls += 1;
      if (where.id !== account.id || where.sessionVersion !== account.sessionVersion) return { count: 0 };
      account.sessionVersion += 1;
      return { count: 1 };
    } } },
    secretProvider: () => secret,
  }));
  const baseUrl = await startApi(t, app);
  const expired = jwt.sign({ userId: "expired-account", sessionVersion: 0 }, secret, { expiresIn: -1, algorithm: "HS256" });
  const response = await makeRequest(`${baseUrl}/api/auth/logout`, { method: "POST", token: expired });
  assert.equal(response.status, 200);
  assert.equal(updateCalls, 1);
  assert.equal(account.sessionVersion, 1);
  assert.equal((await response.json()).allSessionsInvalidated, true);
  assert.match(response.headers.get("set-cookie") || "", /token=;/);
});
