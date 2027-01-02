import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createAdminUserRouter } from "../src/routes/adminUser.routes.js";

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
  app.use("/users", createAdminUserRouter({ db, authenticate, authorizeAdmin }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}/users`;
}

test("user list requires an authenticated administrator before database access", async (t) => {
  let dbCalls = 0;
  const db = { user: { count: async () => { dbCalls += 1; return 0; } } };
  const anonymousApi = await createApi(t, { user: null, db });
  assert.equal((await fetch(anonymousApi)).status, 401);

  const studentApi = await createApi(t, { user: { role: "USER" }, db });
  assert.equal((await fetch(studentApi)).status, 403);
  assert.equal(dbCalls, 0);
});

test("user list returns selected safe fields with validated search, role and pagination", async (t) => {
  const calls = {};
  const createdAt = new Date("2026-12-10T10:00:00.000Z");
  const db = {
    user: {
      count: async ({ where }) => {
        calls.countWhere = where;
        return 3;
      },
      findMany: async (args) => {
        calls.findMany = args;
        return [{ id: "user-1", name: "Test Student", email: "student@example.test", role: "USER", createdAt }];
      },
    },
  };
  const api = await createApi(t, { user: { role: "ADMIN" }, db });
  const response = await fetch(`${api}?q=student&role=USER&page=2&pageSize=1`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.deepEqual(body.users[0], {
    id: "user-1",
    name: "Test Student",
    email: "student@example.test",
    role: "USER",
    createdAt: createdAt.toISOString(),
  });
  assert.deepEqual(body.pagination, { page: 2, pageSize: 1, total: 3, totalPages: 3 });
  assert.equal(calls.findMany.skip, 1);
  assert.equal(calls.findMany.take, 1);
  assert.deepEqual(calls.findMany.select, {
    id: true,
    name: true,
    email: true,
    role: true,
    createdAt: true,
  });
  assert.equal(calls.findMany.where.role, "USER");
  assert.equal(calls.findMany.where.OR[0].name.contains, "student");
  assert.equal(Object.hasOwn(body.users[0], "password"), false);
});

test("user list rejects invalid pagination, roles and unsupported filters", async (t) => {
  let dbCalls = 0;
  const db = {
    user: {
      count: async () => { dbCalls += 1; return 0; },
      findMany: async () => { dbCalls += 1; return []; },
    },
  };
  const api = await createApi(t, { user: { role: "ADMIN" }, db });
  for (const query of ["page=0", "pageSize=101", "role=OWNER", "status=ACTIVE", "q=%00"]) {
    assert.equal((await fetch(`${api}?${query}`)).status, 400, query);
  }
  assert.equal(dbCalls, 0);
});
