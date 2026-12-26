import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createStoryRouter } from "../src/routes/story.routes.js";
import { requestCorrelationMiddleware } from "../src/middleware/requestCorrelation.js";

function copy(value) {
  return structuredClone(value);
}

function createDatabase({ initialStory = null, failAudit = false, serializationConflicts = 0 } = {}) {
  const state = { story: copy(initialStory), events: [], transactions: 0, operationClients: [] };
  let conflictsRemaining = serializationConflicts;
  const db = {
    state,
    async $transaction(callback, options) {
      state.transactions += 1;
      assert.equal(options?.isolationLevel, "Serializable");
      let story = copy(state.story);
      const pendingEvents = [];
      const transaction = {
        story: {
          findUnique: async ({ where, select }) => {
            if (!story || story.id !== where.id) return null;
            return select ? Object.fromEntries(Object.keys(select).filter((key) => select[key]).map((key) => [key, story[key]])) : copy(story);
          },
          update: async ({ where, data }) => {
            if (!story || story.id !== where.id) throw Object.assign(new Error("missing"), { code: "P2025" });
            story = { ...story, ...copy(data) };
            state.operationClients.push(transaction);
            return copy(story);
          },
          delete: async ({ where }) => {
            if (!story || story.id !== where.id) throw Object.assign(new Error("missing"), { code: "P2025" });
            const deleted = copy(story);
            story = null;
            state.operationClients.push(transaction);
            return deleted;
          },
        },
        auditEvent: {
          create: async ({ data }) => {
            if (failAudit) throw new Error("synthetic audit failure");
            const event = { id: `event_${pendingEvents.length + 1}`, ...copy(data) };
            pendingEvents.push(event);
            state.operationClients.push(transaction);
            return event;
          },
        },
      };

      const result = await callback(transaction);
      if (conflictsRemaining > 0) {
        conflictsRemaining -= 1;
        throw Object.assign(new Error("synthetic serialization conflict"), { code: "P2034" });
      }
      state.story = story;
      state.events.push(...pendingEvents);
      return result;
    },
  };
  return db;
}

const story = (overrides = {}) => ({
  id: "story_test_1",
  authorName: "Private student name",
  destination: "Private destination",
  journeyType: "Private journey type",
  content: "Private story narrative that must never enter audit metadata.",
  status: "PENDING",
  featured: false,
  adminNote: "Private moderation note",
  reviewedAt: null,
  ...overrides,
});

function auth(user) {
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

async function createApi(t, { db, user = { id: "admin_story_1", role: "ADMIN" } }) {
  const app = express();
  app.use(requestCorrelationMiddleware);
  app.use(express.json());
  app.use("/api/stories", createStoryRouter({ db, authenticate: auth(user), authorizeAdmin: adminOnly }));
  app.use((error, _req, res, _next) => {
    void error;
    void _next;
    return res.status(500).json({ success: false, message: "Request failed." });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}/api/stories`;
}

async function request(api, method, path, body) {
  return fetch(`${api}${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
}

test("story moderation atomically records only approved transition metadata and server identity", async (t) => {
  const db = createDatabase({ initialStory: story() });
  const api = await createApi(t, { db });
  const response = await request(api, "PATCH", "/admin/story_test_1", {
    status: "APPROVED",
    featured: true,
    adminNote: "A new private moderation note.",
    actorUserId: "spoofed_actor",
    metadata: { content: "spoofed private content" },
    correlationId: "spoofed-correlation",
  });

  assert.equal(response.status, 200);
  const updated = (await response.json()).story;
  const event = db.state.events[0];
  assert.equal(updated.status, "APPROVED");
  assert.equal(updated.featured, true);
  assert.equal(updated.adminNote, "A new private moderation note.");
  assert.equal(event.actorUserId, "admin_story_1");
  assert.equal(event.action, "story.update");
  assert.equal(event.resourceType, "STORY");
  assert.equal(event.resourceId, "story_test_1");
  assert.deepEqual(event.metadata, {
    changedFields: ["status", "featured", "adminNote"],
    previousStatus: "PENDING",
    newStatus: "APPROVED",
    previousFeatured: false,
    newFeatured: true,
    adminNoteChanged: true,
  });
  assert.equal(event.correlationId, response.headers.get("x-correlation-id"));
  assert.notEqual(event.correlationId, "spoofed-correlation");
  assert.equal(db.state.operationClients[0], db.state.operationClients[1]);
  assert.doesNotMatch(JSON.stringify(event), /Private student name|Private destination|Private journey type|Private story narrative|Private moderation note|new private moderation note/);
});

test("same-value and no-op moderation updates retain their response behavior and truthful metadata", async (t) => {
  const db = createDatabase({ initialStory: story({ adminNote: null }) });
  const api = await createApi(t, { db });
  const response = await request(api, "PATCH", "/admin/story_test_1", {
    status: "PENDING",
    featured: false,
    adminNote: "   ",
  });
  assert.equal(response.status, 200);
  const event = db.state.events[0];
  assert.deepEqual(event.metadata, { changedFields: [], adminNoteChanged: false });
  assert.equal(db.state.story.adminNote, null);
  assert.equal(db.state.story.reviewedAt, null, "PENDING keeps the existing reviewedAt reset behavior");

  const noteOnlyNoop = await request(api, "PATCH", "/admin/story_test_1", { adminNote: "   " });
  assert.equal(noteOnlyNoop.status, 200);
  assert.deepEqual(db.state.events[1].metadata, { changedFields: [], adminNoteChanged: false });
});

test("invalid moderation, missing story and unauthorized callers create no success events", async (t) => {
  const db = createDatabase({ initialStory: story() });
  const api = await createApi(t, { db });
  assert.equal((await request(api, "PATCH", "/admin/story_test_1", { status: "UNDER_REVIEW" })).status, 400);
  assert.equal((await request(api, "PATCH", "/admin/missing", { featured: true })).status, 404);
  assert.equal((await request(api, "DELETE", "/admin/missing")).status, 404);
  assert.equal(db.state.events.length, 0);

  const userApi = await createApi(t, { db, user: { id: "student_1", role: "USER" } });
  assert.equal((await request(userApi, "PATCH", "/admin/story_test_1", { featured: true })).status, 403);
  const agencyApi = await createApi(t, { db, user: { id: "agency_1", role: "AGENCY" } });
  assert.equal((await request(agencyApi, "DELETE", "/admin/story_test_1")).status, 403);
  const anonymousApi = await createApi(t, { db, user: null });
  assert.equal((await request(anonymousApi, "PATCH", "/admin/story_test_1", { featured: true })).status, 401);
  assert.equal(db.state.events.length, 0);
});

test("story deletion records only the durable resource identity and atomically removes the story", async (t) => {
  const db = createDatabase({ initialStory: story() });
  const api = await createApi(t, { db });
  const response = await request(api, "DELETE", "/admin/story_test_1");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, message: "Story deleted successfully." });
  assert.equal(db.state.story, null);
  assert.deepEqual(db.state.events[0].metadata, {});
  assert.equal(db.state.events[0].action, "story.delete");
  assert.equal(db.state.events[0].resourceType, "STORY");
  assert.equal(db.state.events[0].resourceId, "story_test_1");
  assert.equal(db.state.events[0].actorUserId, "admin_story_1");
  assert.doesNotMatch(JSON.stringify(db.state.events[0]), /Private student name|Private story narrative|Private moderation note/);
});

test("audit insertion failures roll back story updates and deletion", async (t) => {
  for (const method of ["PATCH", "DELETE"]) {
    const db = createDatabase({ initialStory: story(), failAudit: true });
    const api = await createApi(t, { db });
    const response = method === "PATCH"
      ? await request(api, method, "/admin/story_test_1", { status: "APPROVED" })
      : await request(api, method, "/admin/story_test_1");
    assert.equal(response.status, 500);
    assert.equal(db.state.story.status, "PENDING");
    assert.equal(db.state.story.featured, false);
    assert.equal(db.state.events.length, 0);
  }
});

test("Serializable retry commits one story success event", async (t) => {
  const db = createDatabase({ initialStory: story(), serializationConflicts: 1 });
  const api = await createApi(t, { db });
  const response = await request(api, "PATCH", "/admin/story_test_1", { featured: true });
  assert.equal(response.status, 200);
  assert.equal(db.state.transactions, 2);
  assert.equal(db.state.events.length, 1);
  assert.equal(db.state.events[0].action, "story.update");
});
