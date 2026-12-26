import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { readFileSync } from "node:fs";
import { createAdminAuditRouter } from "../src/routes/adminAudit.routes.js";
import { privateResponseCacheProtection } from "../src/middleware/privateResponseCache.js";
import { requestCorrelationMiddleware } from "../src/middleware/requestCorrelation.js";

const NOW = new Date("2026-06-01T00:00:00.000Z");
const SECRET = "isolated-audit-cursor-secret-not-a-production-secret";
const DEFAULT_FROM = new Date(NOW.getTime() - 30 * 24 * 60 * 60 * 1000);

function event(id, createdAt, overrides = {}) {
  return {
    id,
    actorUserId: "admin_fixture_1",
    action: "country.update",
    resourceType: "COUNTRY",
    resourceId: "country_fixture_1",
    outcome: "SUCCEEDED",
    metadata: { changedFields: ["name"] },
    correlationId: "8c9eb1fd-d941-4fa7-8f66-91704b692347",
    createdAt: new Date(createdAt),
    ...overrides,
  };
}

function matches(eventRow, where) {
  if (where.createdAt?.gte && eventRow.createdAt < where.createdAt.gte) return false;
  if (where.createdAt?.lt && eventRow.createdAt >= where.createdAt.lt) return false;
  for (const key of ["action", "actorUserId", "resourceType", "resourceId", "outcome"]) {
    if (where[key] !== undefined && eventRow[key] !== where[key]) return false;
  }
  if (where.OR && !where.OR.some((branch) => {
    if (branch.createdAt.lt) return eventRow.createdAt < branch.createdAt.lt;
    return eventRow.createdAt.getTime() === branch.createdAt.getTime() && eventRow.id < branch.id.lt;
  })) return false;
  return true;
}

function createDatabase(rows = [], { fail = false } = {}) {
  const state = { rows: structuredClone(rows), calls: 0, lastArgs: null, writes: 0 };
  return {
    state,
    auditEvent: {
      findMany: async (args) => {
        state.calls += 1;
        state.lastArgs = structuredClone(args);
        if (fail) throw new Error("sensitive database failure detail");
        const order = [...state.rows].filter((row) => matches(row, args.where)).sort((left, right) => {
          const timestampOrder = right.createdAt.getTime() - left.createdAt.getTime();
          return timestampOrder || right.id.localeCompare(left.id);
        });
        return order.slice(0, args.take).map((row) => {
          assert.deepEqual(args.select, {
            id: true, actorUserId: true, action: true, resourceType: true, resourceId: true,
            outcome: true, metadata: true, correlationId: true, createdAt: true,
          });
          return structuredClone(row);
        });
      },
    },
  };
}

function authFor(user) {
  return (req, res, next) => {
    if (!user) return res.status(401).json({ success: false, message: "Authentication required." });
    req.user = user;
    return next();
  };
}

function adminOnly(req, res, next) {
  return req.user?.role === "ADMIN"
    ? next()
    : res.status(403).json({ success: false, message: "Administrator access required." });
}

async function createApi(t, { db = createDatabase(), user = { id: "admin_fixture_1", role: "ADMIN" } } = {}) {
  const app = express();
  app.use(requestCorrelationMiddleware);
  app.use(privateResponseCacheProtection);
  app.use("/api/admin/audit-logs", createAdminAuditRouter({
    db,
    authenticate: authFor(user),
    authorizeAdmin: adminOnly,
    nowProvider: () => new Date(NOW),
    cursorSecretProvider: () => SECRET,
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return { baseUrl: `http://127.0.0.1:${server.address().port}/api/admin/audit-logs`, db };
}

async function get(api, query = "", headers = {}) {
  return fetch(`${api.baseUrl}${query ? `?${query}` : ""}`, { headers });
}

test("audit endpoint is ADMIN-only and returns no-store even for conditional requests", async (t) => {
  for (const [user, status] of [
    [null, 401],
    [{ id: "student_fixture_1", role: "USER" }, 403],
    [{ id: "agency_fixture_1", role: "AGENCY" }, 403],
  ]) {
    const api = await createApi(t, { user });
    const response = await get(api, "", { "If-None-Match": '"stale"' });
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(api.db.state.calls, 0);
  }

  const api = await createApi(t, { db: createDatabase([event("evt_1", "2026-05-31T12:00:00Z")]) });
  const response = await get(api, "", { "If-None-Match": '"stale"', "If-Modified-Since": "Wed, 21 Oct 2015 07:28:00 GMT" });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.equal((await response.json()).events.length, 1);
});

test("default range is a recent 30-day UTC half-open interval and page size is 25", async (t) => {
  const api = await createApi(t, { db: createDatabase([event("evt_1", "2026-05-31T12:00:00Z")]) });
  const response = await get(api);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.pagination, { pageSize: 25, hasMore: false, nextCursor: null });
  assert.deepEqual(body.effectiveRange, {
    from: DEFAULT_FROM.toISOString(),
    to: NOW.toISOString(),
    fromInclusive: true,
    toExclusive: true,
  });
  assert.deepEqual(api.db.state.lastArgs.orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
  assert.equal(api.db.state.lastArgs.take, 26);
  assert.equal(api.db.state.lastArgs.where.createdAt.gte.toISOString(), DEFAULT_FROM.toISOString());
  assert.equal(api.db.state.lastArgs.where.createdAt.lt.toISOString(), NOW.toISOString());
});

test("all approved filters compose into a parameterized Prisma where clause", async (t) => {
  const record = event("evt_2", "2026-05-20T00:00:00Z", {
    action: "agency.document.read",
    actorUserId: "admin_fixture_2",
    resourceType: "AGENCY_DOCUMENT",
    resourceId: "agency_fixture_2",
    outcome: "SUCCEEDED",
    metadata: { documentType: "officePhoto" },
  });
  const api = await createApi(t, { db: createDatabase([record]) });
  const query = new URLSearchParams({
    action: "agency.document.read",
    actorUserId: "admin_fixture_2",
    resourceType: "AGENCY_DOCUMENT",
    resourceId: "agency_fixture_2",
    outcome: "SUCCEEDED",
    from: "2026-05-01T00:00:00Z",
    to: "2026-05-31T00:00:00Z",
    pageSize: "10",
  });
  const response = await get(api, query.toString());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).events[0].resourceId, "agency_fixture_2");
  assert.equal(api.db.state.lastArgs.take, 11);
  assert.equal(api.db.state.lastArgs.where.action, "agency.document.read");
  assert.equal(api.db.state.lastArgs.where.actorUserId, "admin_fixture_2");
  assert.equal(api.db.state.lastArgs.where.resourceType, "AGENCY_DOCUMENT");
  assert.equal(api.db.state.lastArgs.where.resourceId, "agency_fixture_2");
  assert.equal(api.db.state.lastArgs.where.outcome, "SUCCEEDED");
});

test("malformed, unsupported, duplicate and incompatible query values are rejected", async (t) => {
  const api = await createApi(t);
  const invalidQueries = [
    "action=unknown.action",
    "resourceType=USER",
    "outcome=WAITING",
    "actorUserId=bad%0Avalue",
    "resourceId=%20trimmed%20",
    "from=2026-02-30T00%3A00%3A00Z",
    "from=2026-05-02T00%3A00%3A00",
    "from=2026-05-03T00%3A00%3A00Z&to=2026-05-02T00%3A00%3A00Z",
    "from=2025-01-01T00%3A00%3A00Z&to=2026-06-01T00%3A00%3A00Z",
    "from=2026-06-02T00%3A00%3A00Z",
    "action=story.update&resourceType=COURSE",
    "pageSize=1&pageSize=2",
    "action[]=country.update",
    "cursor[x]=bad",
    "unknown=something",
    "action=%ZZ",
    "outcome=SUCCEEDED&outcome=DENIED",
    "pageSize=1.5",
    "pageSize=0",
    "pageSize=101",
  ];
  for (const query of invalidQueries) {
    const response = await get(api, query);
    assert.equal(response.status, 400, query);
  }
  assert.equal(api.db.state.calls, 0);
});

test("date boundaries are inclusive from, exclusive to, and explicit offsets normalize to UTC", async (t) => {
  const rows = [
    event("evt_from", "2026-05-01T18:30:00Z"),
    event("evt_inside", "2026-05-15T12:00:00Z"),
    event("evt_to", "2026-05-31T18:30:00Z"),
  ];
  const api = await createApi(t, { db: createDatabase(rows) });
  const query = new URLSearchParams({ from: "2026-05-02T00:00:00+05:30", to: "2026-06-01T00:00:00+05:30" });
  const response = await get(api, query.toString());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.events.map((item) => item.id), ["evt_inside", "evt_from"]);
  assert.equal(body.effectiveRange.from, "2026-05-01T18:30:00.000Z");
  assert.equal(body.effectiveRange.to, "2026-05-31T18:30:00.000Z");
});

test("date ranges accept exactly 366 days and infer only the missing bound", async (t) => {
  const api = await createApi(t);
  const maximum = await get(api, "from=2025-05-31T00%3A00%3A00Z&to=2026-06-01T00%3A00%3A00Z");
  assert.equal(maximum.status, 200);
  assert.equal((await maximum.json()).effectiveRange.from, "2025-05-31T00:00:00.000Z");

  const fromOnly = await (await get(api, "from=2026-05-15T00%3A00%3A00Z")).json();
  assert.equal(fromOnly.effectiveRange.from, "2026-05-15T00:00:00.000Z");
  assert.equal(fromOnly.effectiveRange.to, NOW.toISOString());

  const toOnly = await (await get(api, "to=2026-05-31T00%3A00%3A00Z")).json();
  assert.equal(toOnly.effectiveRange.from, "2026-05-01T00:00:00.000Z");
  assert.equal(toOnly.effectiveRange.to, "2026-05-31T00:00:00.000Z");
});

test("each approved audit outcome value is accepted as an exact filter", async (t) => {
  for (const outcome of ["SUCCEEDED", "FAILED", "DENIED"]) {
    const api = await createApi(t, { db: createDatabase([event(`evt_${outcome.toLowerCase()}`, "2026-05-20T00:00:00Z", { outcome })]) });
    const response = await get(api, `outcome=${outcome}`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).events[0].outcome, outcome);
    assert.equal(api.db.state.lastArgs.where.outcome, outcome);
  }
});

test("cursor pagination is stable for identical timestamps and retains filters and date bounds", async (t) => {
  const timestamp = "2026-05-25T12:00:00.000Z";
  const db = createDatabase([
    event("evt_a", timestamp), event("evt_b", timestamp), event("evt_c", timestamp), event("evt_d", timestamp),
  ]);
  const api = await createApi(t, { db });
  const firstResponse = await get(api, "pageSize=2&action=country.update");
  const first = await firstResponse.json();
  assert.deepEqual(first.events.map((row) => row.id), ["evt_d", "evt_c"]);
  assert.equal(first.pagination.hasMore, true);
  assert.ok(first.pagination.nextCursor);

  db.state.rows.push(event("evt_z_new", "2026-05-31T23:59:00Z"));
  const secondResponse = await get(api, `pageSize=2&cursor=${encodeURIComponent(first.pagination.nextCursor)}`);
  const second = await secondResponse.json();
  assert.equal(secondResponse.status, 200);
  assert.deepEqual(second.events.map((row) => row.id), ["evt_b", "evt_a"]);
  assert.equal(second.pagination.hasMore, false);
  assert.equal(second.pagination.nextCursor, null);
  assert.deepEqual(second.effectiveRange, first.effectiveRange);
  assert.equal(api.db.state.lastArgs.where.action, "country.update");
  assert.equal(api.db.state.writes, 0);
  assert.equal(new Set([...first.events, ...second.events].map((row) => row.id)).size, 4);
});

test("cursor may be resumed if its referenced row was removed and rejects changed filters or signatures", async (t) => {
  const db = createDatabase([
    event("evt_a", "2026-05-25T12:00:00Z", { action: "story.update", resourceType: "STORY" }),
    event("evt_b", "2026-05-24T12:00:00Z", { action: "story.update", resourceType: "STORY" }),
    event("evt_c", "2026-05-23T12:00:00Z", { action: "story.update", resourceType: "STORY" }),
  ]);
  const api = await createApi(t, { db });
  const first = await (await get(api, "pageSize=1&action=story.update")).json();
  const cursor = first.pagination.nextCursor;
  db.state.rows = db.state.rows.filter((row) => row.id !== "evt_a");
  const resumed = await get(api, `cursor=${encodeURIComponent(cursor)}`);
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json()).events[0].id, "evt_b");

  assert.equal((await get(api, `cursor=${encodeURIComponent(cursor)}&action=country.update`)).status, 400);
  const changed = `${cursor.slice(0, -1)}${cursor.endsWith("A") ? "B" : "A"}`;
  assert.equal((await get(api, `cursor=${encodeURIComponent(changed)}`)).status, 400);
});

test("malformed and oversized cursors are rejected without a database query", async (t) => {
  const api = await createApi(t);
  for (const cursor of ["bad", "a.b", "x".repeat(2049)]) {
    assert.equal((await get(api, `cursor=${cursor}`)).status, 400);
  }
  assert.equal(api.db.state.calls, 0);
});

test("safe event projection preserves approved metadata and withholds malformed historical values", async (t) => {
  const rows = [
    event("evt_safe", "2026-05-20T00:00:00Z", {
      action: "story.update",
      resourceType: "STORY",
      resourceId: "deleted_story_id",
      actorUserId: "deleted_admin_id",
      metadata: {
        changedFields: ["status", "adminNote"],
        previousStatus: "PENDING",
        newStatus: "APPROVED",
        adminNoteChanged: true,
      },
    }),
    event("evt_bad", "2026-05-19T00:00:00Z", {
      metadata: { changedFields: ["name"], rawBody: `synthetic-secret-${"x".repeat(200_000)}` },
    }),
    event("evt_action", "2026-05-18T00:00:00Z", {
      action: "private token content",
      resourceType: "COUNTRY",
      metadata: { rawBody: "another secret" },
    }),
    event("evt_mismatch", "2026-05-17T00:00:00Z", {
      action: "story.update",
      resourceType: "COUNTRY",
      metadata: { changedFields: [], adminNoteChanged: false },
    }),
  ];
  const api = await createApi(t, { db: createDatabase(rows) });
  const response = await get(api);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.events[0].metadata, {
    changedFields: ["status", "adminNote"],
    previousStatus: "PENDING",
    newStatus: "APPROVED",
    adminNoteChanged: true,
  });
  assert.equal(body.events[0].metadataWithheld, false);
  assert.equal(body.events[0].actorUserId, "deleted_admin_id");
  assert.equal(body.events[0].resourceId, "deleted_story_id");
  for (const item of body.events.slice(1)) {
    assert.equal(item.metadata, null);
    assert.equal(item.metadataWithheld, true);
  }
  assert.equal(body.events[2].action, "unrecognized");
  assert.doesNotMatch(JSON.stringify(body), /synthetic-secret|another secret|private token content|rawBody/);
  assert.ok(JSON.stringify(body).length < 20_000);
});

test("historical rows expose only explicitly selected fields and no relation data", async (t) => {
  const api = await createApi(t, {
    db: createDatabase([event("evt_1", "2026-05-25T00:00:00Z", {
      user: { id: "private_user", email: "private@example.test", password: "hash" },
      agency: { phone: "private" },
      story: { content: "private" },
    })]),
  });
  const body = await (await get(api)).json();
  assert.deepEqual(Object.keys(body.events[0]).sort(), [
    "action", "actorUserId", "correlationId", "createdAt", "id", "metadata", "metadataWithheld", "outcome", "resourceId", "resourceType",
  ].sort());
  assert.equal(api.db.state.lastArgs.select.user, undefined);
  assert.equal(api.db.state.lastArgs.include, undefined);
  assert.doesNotMatch(JSON.stringify(body), /private@example\.test|hash|private_user|private/);
});

test("database failures return a generic safe error and no audit retrieval write occurs", async (t) => {
  const api = await createApi(t, { db: createDatabase([], { fail: true }) });
  const response = await get(api);
  assert.equal(response.status, 500);
  const body = await response.json();
  assert.deepEqual(body, { success: false, message: "Failed to load audit events." });
  assert.doesNotMatch(JSON.stringify(body), /sensitive database failure detail/);
  assert.equal(api.db.state.writes, 0);
});

test("empty results have truthful empty pagination and no mutation routes exist", async (t) => {
  const api = await createApi(t);
  const response = await get(api, "pageSize=100");
  const body = await response.json();
  assert.deepEqual(body.events, []);
  assert.deepEqual(body.pagination, { pageSize: 100, hasMore: false, nextCursor: null });
  for (const method of ["POST", "PATCH", "DELETE"]) {
    assert.equal((await fetch(api.baseUrl, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "DELETE" ? undefined : "{}",
    })).status, 404);
  }
  assert.equal(api.db.state.writes, 0);
});

test("production route registration preserves shared session and ADMIN guards", () => {
  const routeSource = readFileSync(new URL("../src/routes/adminAudit.routes.js", import.meta.url), "utf8");
  const appSource = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  const authSource = readFileSync(new URL("../src/middleware/auth.js", import.meta.url), "utf8");
  const cacheSource = readFileSync(new URL("../src/middleware/privateResponseCache.js", import.meta.url), "utf8");
  assert.match(routeSource, /authenticate = requireAuth/);
  assert.match(routeSource, /authorizeAdmin = requireAdmin/);
  assert.match(appSource, /app\.use\("\/api\/admin\/audit-logs", adminAuditRoutes\)/);
  assert.match(authSource, /decoded\.sessionVersion !== user\.sessionVersion/);
  assert.match(cacheSource, /"\/api\/admin"/);
});
