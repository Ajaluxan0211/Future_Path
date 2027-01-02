import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createScamReportRateLimit } from "../src/middleware/rateLimit.js";
import { createScamReportSubmissionHandler } from "../src/routes/scamReport.routes.js";

test("five invalid public scam-report attempts count toward the per-IP limit", async (t) => {
  let createCalls = 0;
  const db = {
    scamReport: {
      create: async () => {
        createCalls += 1;
        return {
          id: "unexpected-test-record",
          agencyName: "Test agency",
          status: "NEW",
          createdAt: new Date(),
        };
      },
    },
  };
  const limiter = createScamReportRateLimit({ windowMs: 15 * 60 * 1000, max: 5 });
  const app = express();

  app.use((req, res, next) => {
    const normalizedPath = req.path.replace(/\/+$/, "") || "/";
    if (req.method === "POST" && normalizedPath === "/api/scam-reports") {
      return limiter(req, res, next);
    }
    return next();
  });
  app.use(express.json());
  app.post("/api/scam-reports", createScamReportSubmissionHandler(db));
  app.use((error, _req, res, next) => {
    if (error?.type === "entity.parse.failed") {
      return res.status(400).json({ success: false, message: "Invalid JSON." });
    }
    return next(error);
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const url = `http://127.0.0.1:${server.address().port}/api/scam-reports`;
  const headers = { "Content-Type": "application/json" };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, {
      method: "POST",
      headers: { ...headers, "X-Forwarded-For": `198.51.100.${attempt + 1}` },
      body: attempt < 2 ? "{" : "{}",
    });
    assert.equal(response.status, 400);
  }

  const trailingSlashResponse = await fetch(`${url}/`, {
    method: "POST",
    headers,
    body: "{}",
  });
  assert.equal(trailingSlashResponse.status, 429);

  const limitedResponse = await fetch(url, {
    method: "POST",
    headers: { ...headers, "X-Forwarded-For": "203.0.113.200" },
    body: JSON.stringify({
      agencyName: "A valid test report",
      location: "Test location",
      category: "Other",
      description: "A sufficiently long test description.",
    }),
  });
  assert.equal(limitedResponse.status, 429);
  assert.match(limitedResponse.headers.get("retry-after") || "", /^\d+$/);
  const body = await limitedResponse.json();
  assert.equal(body.success, false);
  assert.match(body.message, /Too many scam reports/);
  assert.equal(createCalls, 0);
});
