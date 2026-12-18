import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { createCsrfProtection } from "../src/middleware/csrf.js";
import { loginRateLimit } from "../src/middleware/rateLimit.js";

const TEST_JWT_SECRET = randomBytes(32).toString("hex");
process.env.JWT_SECRET = TEST_JWT_SECRET;

function makeRequest({ method = "POST", origin, cookie, authorization, host = "api.example.test", protocol = "https" } = {}) {
  const headers = {};
  if (origin !== undefined) headers.origin = origin;
  if (authorization !== undefined) headers.authorization = authorization;
  return {
    method,
    headers,
    cookies: cookie ? { token: cookie } : {},
    protocol,
    get(name) {
      return name.toLowerCase() === "host" ? host : headers[name.toLowerCase()];
    },
    ip: `test-${Math.random()}`,
    socket: { remoteAddress: "test" },
  };
}

function invoke(middleware, req) {
  const response = {
    statusCode: null,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
  let nextCalled = false;
  middleware(req, response, () => { nextCalled = true; });
  return { response, nextCalled };
}

const csrf = createCsrfProtection([
  "http://localhost:5173",
  "https://frontend.example.test",
]);

test("read-only requests do not require an Origin", () => {
  const { response, nextCalled } = invoke(csrf, makeRequest({ method: "GET" }));
  assert.equal(nextCalled, true);
  assert.equal(response.statusCode, null);
});

test("trusted configured and same-origin mutations are allowed", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    for (const req of [
      makeRequest({ method, origin: "http://localhost:5173", cookie: "cookie-session" }),
      makeRequest({ method, origin: "https://frontend.example.test", cookie: "cookie-session" }),
      makeRequest({ method, origin: "https://api.example.test", cookie: "cookie-session" }),
    ]) {
      const { response, nextCalled } = invoke(csrf, req);
      assert.equal(nextCalled, true);
      assert.equal(response.statusCode, null);
    }
  }
});

test("untrusted origins and missing Origin on cookie or anonymous mutations are rejected", () => {
  for (const req of [
    makeRequest({ origin: "https://attacker.example", cookie: "cookie-session" }),
    makeRequest({ cookie: "cookie-session" }),
    makeRequest(),
  ]) {
    const { response, nextCalled } = invoke(csrf, req);
    assert.equal(nextCalled, false);
    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.body, {
      success: false,
      message: "Request origin could not be verified.",
    });
  }
});

test("only a valid bearer JWT without a cookie can omit Origin", () => {
  const validToken = jwt.sign({ userId: "test-user" }, TEST_JWT_SECRET, { expiresIn: "1m" });
  const valid = invoke(csrf, makeRequest({ authorization: `Bearer ${validToken}` }));
  assert.equal(valid.nextCalled, true);

  for (const req of [
    makeRequest({ authorization: "Bearer invalid-token" }),
    makeRequest({ authorization: `Bearer ${validToken}`, cookie: "cookie-session" }),
    makeRequest({ origin: "https://attacker.example", authorization: `Bearer ${validToken}` }),
  ]) {
    const { response, nextCalled } = invoke(csrf, req);
    assert.equal(nextCalled, false);
    assert.equal(response.statusCode, 403);
  }
});

test("login rate limit returns 429 after the configured attempts", () => {
  const req = makeRequest();
  req.ip = "isolated-rate-limit-test";
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal(invoke(loginRateLimit, req).nextCalled, true);
  }
  const { response, nextCalled } = invoke(loginRateLimit, req);
  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 429);
  assert.equal(Number(response.headers["Retry-After"]) > 0, true);
});
