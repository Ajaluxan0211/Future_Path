import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createAdminAgencyDirectoryRouter } from "../src/routes/adminAgencyDirectory.routes.js";

async function createApi(t, { user, db }) {
  const app = express();
  const authenticate = (req, res, next) => {
    if (!user) return res.status(401).json({ success: false });
    req.user = user;
    return next();
  };
  const authorizeAdmin = (req, res, next) => {
    if (req.user?.role !== "ADMIN") return res.status(403).json({ success: false });
    return next();
  };
  app.use("/agencies", createAdminAgencyDirectoryRouter({ db, authenticate, authorizeAdmin }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}/agencies`;
}

test("agency directory requires an authenticated administrator before database access", async (t) => {
  let dbCalls = 0;
  const db = { agency: { count: async () => { dbCalls += 1; return 0; } } };
  const anonymousApi = await createApi(t, { user: null, db });
  assert.equal((await fetch(anonymousApi)).status, 401);

  const agencyApi = await createApi(t, { user: { role: "AGENCY" }, db });
  assert.equal((await fetch(agencyApi)).status, 403);
  assert.equal(dbCalls, 0);
});

test("agency directory filters and paginates selected non-document fields", async (t) => {
  const calls = {};
  const submittedAt = new Date("2026-12-11T09:30:00.000Z");
  const db = {
    agency: {
      count: async ({ where }) => {
        calls.countWhere = where;
        return 2;
      },
      findMany: async (args) => {
        calls.findMany = args;
        return [{
          id: "agency-1",
          name: "Test Agency",
          country: "Canada",
          verificationStatus: "APPROVED",
          submittedAt,
        }];
      },
    },
  };
  const api = await createApi(t, { user: { role: "ADMIN" }, db });
  const response = await fetch(`${api}?q=canada&status=APPROVED&page=2&pageSize=1`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.deepEqual(body.agencies[0], {
    id: "agency-1",
    name: "Test Agency",
    country: "Canada",
    verificationStatus: "APPROVED",
    submittedAt: submittedAt.toISOString(),
  });
  assert.deepEqual(body.pagination, { page: 2, pageSize: 1, total: 2, totalPages: 2 });
  assert.equal(calls.findMany.skip, 1);
  assert.equal(calls.findMany.take, 1);
  assert.deepEqual(calls.findMany.select, {
    id: true,
    name: true,
    country: true,
    verificationStatus: true,
    submittedAt: true,
  });
  assert.equal(calls.findMany.where.verificationStatus, "APPROVED");
  assert.equal(calls.findMany.where.OR[1].country.contains, "canada");
  assert.equal(Object.hasOwn(body.agencies[0], "businessRegistrationUrl"), false);
});

test("agency directory rejects invalid pagination, status and unsupported filters", async (t) => {
  let dbCalls = 0;
  const db = {
    agency: {
      count: async () => { dbCalls += 1; return 0; },
      findMany: async () => { dbCalls += 1; return []; },
    },
  };
  const api = await createApi(t, { user: { role: "ADMIN" }, db });
  for (const query of ["page=0", "pageSize=101", "status=UNDER_REVIEW", "country=Canada", "q=%00"]) {
    assert.equal((await fetch(`${api}?${query}`)).status, 400, query);
  }
  assert.equal(dbCalls, 0);
});
