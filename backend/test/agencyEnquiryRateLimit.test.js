import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { agencyEnquiryRoutes } from "../src/routes/agencyEnquiry.routes.js";

test("public enquiry submission rate limit spans agency IDs and ignores spoofed forwarding headers", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/agencies", agencyEnquiryRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/agencies`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(`${baseUrl}/agency-${attempt}/enquiries`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": `198.51.100.${attempt + 1}`,
        Authorization: "Bearer deliberately-invalid-test-token",
      },
      body: JSON.stringify({
        contactName: "Test Guest",
        email: "guest@example.test",
        message: "A test message with enough characters.",
      }),
    });
    // Authentication rejects before any database operation; the rate limiter
    // runs first and still counts this request in the shared IP window.
    assert.equal(response.status, 401);
  }

  const limited = await fetch(`${baseUrl}/agency-another/enquiries`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": "203.0.113.200",
    },
    body: JSON.stringify({
      contactName: "Test Guest",
      email: "guest@example.test",
      message: "A test message with enough characters.",
    }),
  });
  assert.equal(limited.status, 429);
  assert.equal(Number(limited.headers.get("retry-after")) > 0, true);
  assert.match((await limited.json()).message, /too many enquiries/i);
});
