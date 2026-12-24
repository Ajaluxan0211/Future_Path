import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { readFileSync } from "node:fs";
import { requestCorrelationMiddleware } from "../src/middleware/requestCorrelation.js";
import { createAgencyAdminDecisionRouter } from "../src/routes/agencyAdminDecision.routes.js";
import { createAdminEnquiryStatusHandler } from "../src/routes/agencyEnquiry.routes.js";
import { createScamReportAdminMutationHandlers } from "../src/routes/scamReport.routes.js";

function copy(value) {
  return structuredClone(value);
}

function createDatabase({ agencies = [], enquiries = [], reports = [], failAudit = false, serializationConflictsAfterCallback = 0 } = {}) {
  const state = {
    agencies: new Map(agencies.map((item) => [item.id, copy(item)])),
    enquiries: new Map(enquiries.map((item) => [item.id, copy(item)])),
    reports: new Map(reports.map((item) => [item.id, copy(item)])),
    events: [],
    transactionCount: 0,
    committedUpdates: [],
    updateAttempts: [],
    operationClients: [],
  };
  let conflictsRemaining = serializationConflictsAfterCallback;

  const database = {
    state,
    async $transaction(callback, options) {
      state.transactionCount += 1;
      assert.equal(options?.isolationLevel, "Serializable");
      const pending = {
        agencies: new Map([...state.agencies].map(([id, value]) => [id, copy(value)])),
        enquiries: new Map([...state.enquiries].map(([id, value]) => [id, copy(value)])),
        reports: new Map([...state.reports].map(([id, value]) => [id, copy(value)])),
        events: [],
        updates: [],
      };
      const model = (collection, name) => ({
        findUnique: async ({ where, select } = {}) => {
          const value = pending[collection].get(where?.id);
          if (!value) return null;
          if (!select) return copy(value);
          return Object.fromEntries(Object.entries(select).filter(([, include]) => include === true).map(([field]) => [field, value[field]]));
        },
        update: async ({ where, data, select } = {}) => {
          state.updateAttempts.push({ model: name, id: where?.id, fields: Object.keys(data || {}) });
          const current = pending[collection].get(where?.id);
          if (!current) throw Object.assign(new Error("Synthetic not found"), { code: "P2025" });
          const updated = { ...current, ...copy(data) };
          pending[collection].set(where.id, updated);
          pending.updates.push({ model: name, id: where.id });
          state.operationClients.push(transaction);
          if (!select) return copy(updated);
          return Object.fromEntries(Object.entries(select).filter(([, include]) => include === true).map(([field]) => [field, updated[field]]));
        },
      });
      const transaction = {
        agency: model("agencies", "agency"),
        agencyEnquiry: model("enquiries", "agencyEnquiry"),
        scamReport: model("reports", "scamReport"),
        auditEvent: {
          create: async ({ data }) => {
            if (failAudit) throw new Error("Synthetic audit insert failure");
            const event = { id: `event_${pending.events.length + 1}`, ...copy(data) };
            pending.events.push(event);
            state.operationClients.push(transaction);
            return copy(event);
          },
        },
      };

      const result = await callback(transaction);
      if (conflictsRemaining > 0) {
        conflictsRemaining -= 1;
        const conflict = new Error("Synthetic serialization conflict after callback");
        conflict.code = "P2034";
        throw conflict;
      }
      state.agencies = pending.agencies;
      state.enquiries = pending.enquiries;
      state.reports = pending.reports;
      state.events.push(...pending.events);
      state.committedUpdates.push(...pending.updates);
      return result;
    },
  };
  return database;
}

function authFor(user) {
  return (req, res, next) => {
    if (!user) return res.status(401).json({ success: false, message: "Authentication required." });
    req.user = user;
    return next();
  };
}

function adminOnly(req, res, next) {
  if (req.user?.role !== "ADMIN") return res.status(403).json({ success: false, message: "Admin access required." });
  return next();
}

async function createApi(t, { db, user = { id: "admin_session_22", role: "ADMIN" } }) {
  const app = express();
  app.use(requestCorrelationMiddleware);
  app.use(express.json());
  const authenticate = authFor(user);

  app.use("/api/agency/admin", createAgencyAdminDecisionRouter({ db, authenticate, authorizeAdmin: adminOnly }));
  const enquiries = express.Router();
  enquiries.use(authenticate, adminOnly);
  enquiries.patch("/:id/status", createAdminEnquiryStatusHandler({ db }));
  app.use("/api/admin/enquiries", enquiries);

  const scam = express.Router();
  const scamHandlers = createScamReportAdminMutationHandlers({ db });
  scam.patch("/:id/status", authenticate, adminOnly, scamHandlers.status);
  scam.patch("/:id/priority", authenticate, adminOnly, scamHandlers.priority);
  scam.patch("/:id/note", authenticate, adminOnly, scamHandlers.note);
  app.use("/api/scam-reports", scam);

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}`;
}

const agency = (overrides = {}) => ({ id: "agency_test_1", name: "Test Agency", verificationStatus: "PENDING", rejectionReason: null, ...overrides });
const enquiry = (overrides = {}) => ({ id: "enquiry_test_1", status: "NEW", contactName: "Synthetic Contact", email: "private@example.test", subject: "Synthetic subject", message: "Private enquiry body", ...overrides });
const report = (overrides = {}) => ({ id: "report_test_1", status: "NEW", priority: "MEDIUM", adminNote: null, description: "Private scam report narrative", reporterEmail: "reporter@example.test", location: "Private location", ...overrides });

async function patch(api, path, body, extraHeaders = {}) {
  return fetch(`${api}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
}

test("agency approval and rejection atomically record only actor, resource, approved action, statuses and server correlation", async (t) => {
  const db = createDatabase({ agencies: [agency(), agency({ id: "agency_test_2", verificationStatus: "PENDING" })] });
  const api = await createApi(t, { db });
  const approved = await patch(api, "/api/agency/admin/agency_test_1/decision", { status: "APPROVED", actorUserId: "spoofed" });
  assert.equal(approved.status, 400, "agency validation rejects client-supplied actor fields");
  assert.equal(db.state.events.length, 0);
  const approveResponse = await patch(api, "/api/agency/admin/agency_test_1/decision", { status: "APPROVED", reviewedBy: "spoofed" });
  assert.equal(approveResponse.status, 400, "agency validation rejects a spoofed reviewer");
  const response = await patch(api, "/api/agency/admin/agency_test_1/decision", { status: "APPROVED" }, { "X-Correlation-ID": "caller-spoofed" });
  assert.equal(response.status, 200);
  const body = await response.json();
  const event = db.state.events[0];
  assert.equal(body.agency.verificationStatus, "APPROVED");
  assert.equal(event.actorUserId, "admin_session_22");
  assert.equal(event.action, "agency.verification.approve");
  assert.equal(event.resourceType, "AGENCY");
  assert.equal(event.resourceId, "agency_test_1");
  assert.deepEqual(event.metadata, { previousStatus: "PENDING", newStatus: "APPROVED" });
  assert.equal(event.correlationId, response.headers.get("x-correlation-id"));
  assert.notEqual(event.correlationId, "caller-spoofed");
  assert.equal(db.state.operationClients[0], db.state.operationClients[1]);

  const rejectResponse = await patch(api, "/api/agency/admin/agency_test_2/decision", {
    status: "REJECTED", rejectionReason: "Private reason must not be audited.",
  });
  assert.equal(rejectResponse.status, 200);
  const rejectEvent = db.state.events[1];
  assert.equal(rejectEvent.action, "agency.verification.reject");
  assert.deepEqual(rejectEvent.metadata, { previousStatus: "PENDING", newStatus: "REJECTED" });
  assert.doesNotMatch(JSON.stringify(rejectEvent), /Private reason|Test Agency/);
});

test("agency decision rejects invalid and missing records, audits repeated decisions, and rolls back on audit failure", async (t) => {
  const db = createDatabase({ agencies: [agency()] });
  const api = await createApi(t, { db });
  assert.equal((await patch(api, "/api/agency/admin/agency_test_1/decision", { status: "PENDING" })).status, 400);
  assert.equal((await patch(api, "/api/agency/admin/missing/decision", { status: "APPROVED" })).status, 404);
  assert.equal(db.state.events.length, 0);
  assert.equal(db.state.updateAttempts.length, 0);

  await patch(api, "/api/agency/admin/agency_test_1/decision", { status: "APPROVED" });
  const sameDecision = await patch(api, "/api/agency/admin/agency_test_1/decision", { status: "APPROVED" });
  assert.equal(sameDecision.status, 200);
  assert.equal(db.state.events.length, 2, "repeated approval is represented with identical previous and new statuses");
  assert.equal(db.state.events[1].action, "agency.verification.approve");
  assert.deepEqual(db.state.events[1].metadata, { previousStatus: "APPROVED", newStatus: "APPROVED" });
  assert.equal(db.state.updateAttempts.length, 2, "existing review timestamp and reviewer update behavior is preserved");

  const rejected = createDatabase({ agencies: [agency()], failAudit: true });
  const failingApi = await createApi(t, { db: rejected });
  assert.equal((await patch(failingApi, "/api/agency/admin/agency_test_1/decision", { status: "APPROVED" })).status, 500);
  assert.equal(rejected.state.agencies.get("agency_test_1").verificationStatus, "PENDING");
  assert.equal(rejected.state.events.length, 0);
  assert.equal(rejected.state.committedUpdates.length, 0);
});

test("agency rejection reason edits on an already rejected agency record the same authoritative statuses without reason text", async (t) => {
  const db = createDatabase({ agencies: [agency({ verificationStatus: "REJECTED", rejectionReason: "Old private reason" })] });
  const api = await createApi(t, { db });
  const response = await patch(api, "/api/agency/admin/agency_test_1/decision", {
    status: "REJECTED", rejectionReason: "Updated private reason",
  });
  assert.equal(response.status, 200);
  assert.deepEqual(db.state.events[0].metadata, { previousStatus: "REJECTED", newStatus: "REJECTED" });
  assert.equal(db.state.events[0].action, "agency.verification.reject");
  assert.doesNotMatch(JSON.stringify(db.state.events[0]), /Old private reason|Updated private reason/);
});

test("admin enquiry status changes are atomic, status-only in metadata, and preserve the response contract", async (t) => {
  const db = createDatabase({ enquiries: [enquiry()] });
  const api = await createApi(t, { db });
  const response = await patch(api, "/api/admin/enquiries/enquiry_test_1/status", { status: "RESPONDED", actorUserId: "spoofed" });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.enquiry.status, "RESPONDED");
  const event = db.state.events[0];
  assert.equal(event.actorUserId, "admin_session_22");
  assert.equal(event.action, "enquiry.status.change");
  assert.equal(event.resourceType, "AGENCY_ENQUIRY");
  assert.equal(event.resourceId, "enquiry_test_1");
  assert.deepEqual(event.metadata, { previousStatus: "NEW", newStatus: "RESPONDED" });
  assert.doesNotMatch(JSON.stringify(event), /Synthetic Contact|private@example|Synthetic subject|Private enquiry body|spoofed/);
  assert.equal(db.state.operationClients[0], db.state.operationClients[1]);
});

test("admin enquiry invalid and missing requests have no success event; repeated status is recorded and audit failure rolls back", async (t) => {
  const db = createDatabase({ enquiries: [enquiry()] });
  const api = await createApi(t, { db });
  assert.equal((await patch(api, "/api/admin/enquiries/enquiry_test_1/status", { status: "UNKNOWN" })).status, 400);
  assert.equal((await patch(api, "/api/admin/enquiries/missing/status", { status: "CLOSED" })).status, 404);
  assert.equal(db.state.events.length, 0);
  assert.equal(db.state.updateAttempts.length, 0);
  assert.equal((await patch(api, "/api/admin/enquiries/enquiry_test_1/status", { status: "NEW" })).status, 200);
  assert.equal(db.state.events.length, 1);
  assert.deepEqual(db.state.events[0].metadata, { previousStatus: "NEW", newStatus: "NEW" });
  assert.equal(db.state.updateAttempts.length, 1);

  const rejected = createDatabase({ enquiries: [enquiry()], failAudit: true });
  const failingApi = await createApi(t, { db: rejected });
  assert.equal((await patch(failingApi, "/api/admin/enquiries/enquiry_test_1/status", { status: "CLOSED" })).status, 500);
  assert.equal(rejected.state.enquiries.get("enquiry_test_1").status, "NEW");
  assert.equal(rejected.state.events.length, 0);
  assert.equal(rejected.state.committedUpdates.length, 0);
});

test("scam status, priority and note changes use their allowlisted action metadata only", async (t) => {
  const db = createDatabase({ reports: [report()] });
  const api = await createApi(t, { db });
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/status", { status: "INVESTIGATING", actorUserId: "spoofed" })).status, 200);
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/priority", { priority: "HIGH" })).status, 200);
  const noteResponse = await patch(api, "/api/scam-reports/report_test_1/note", { adminNote: "Private investigation note text." });
  assert.equal(noteResponse.status, 200);
  assert.deepEqual(db.state.events.map(({ action, metadata, actorUserId, resourceId, resourceType }) => ({ action, metadata, actorUserId, resourceId, resourceType })), [
    { action: "scam_report.status.change", metadata: { previousStatus: "NEW", newStatus: "INVESTIGATING" }, actorUserId: "admin_session_22", resourceId: "report_test_1", resourceType: "SCAM_REPORT" },
    { action: "scam_report.priority.change", metadata: { previousPriority: "MEDIUM", newPriority: "HIGH" }, actorUserId: "admin_session_22", resourceId: "report_test_1", resourceType: "SCAM_REPORT" },
    { action: "scam_report.note.change", metadata: { noteChanged: true }, actorUserId: "admin_session_22", resourceId: "report_test_1", resourceType: "SCAM_REPORT" },
  ]);
  assert.doesNotMatch(JSON.stringify(db.state.events), /Private investigation note|Private scam report narrative|reporter@example|Private location|spoofed/);
  assert.equal(db.state.operationClients[0], db.state.operationClients[1]);
  assert.equal(db.state.operationClients[2], db.state.operationClients[3]);
  assert.equal(db.state.operationClients[4], db.state.operationClients[5]);
});

test("scam report invalid and missing requests create no success event; repeated values are recorded and failures roll back", async (t) => {
  const db = createDatabase({ reports: [report()] });
  const api = await createApi(t, { db });
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/status", { status: "UNKNOWN" })).status, 400);
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/priority", { priority: "URGENT" })).status, 400);
  assert.equal((await patch(api, "/api/scam-reports/missing/note", { adminNote: "Synthetic text" })).status, 404);
  assert.equal(db.state.events.length, 0);
  assert.equal(db.state.updateAttempts.length, 0);
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/status", { status: "NEW" })).status, 200);
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/priority", { priority: "MEDIUM" })).status, 200);
  assert.equal((await patch(api, "/api/scam-reports/report_test_1/note", { adminNote: "" })).status, 200);
  assert.deepEqual(db.state.events.map((event) => event.metadata), [
    { previousStatus: "NEW", newStatus: "NEW" },
    { previousPriority: "MEDIUM", newPriority: "MEDIUM" },
    { noteChanged: false },
  ]);
  assert.equal(db.state.updateAttempts.length, 3, "repeat requests keep their reviewedAt update behavior");

  for (const [path, body, expectedField] of [
    ["status", { status: "INVESTIGATING" }, "status"],
    ["priority", { priority: "HIGH" }, "priority"],
    ["note", { adminNote: "Synthetic private note" }, "adminNote"],
  ]) {
    const failing = createDatabase({ reports: [report()], failAudit: true });
    const failingApi = await createApi(t, { db: failing });
    assert.equal((await patch(failingApi, `/api/scam-reports/report_test_1/${path}`, body)).status, 500);
    assert.equal(failing.state.reports.get("report_test_1")[expectedField], report()[expectedField]);
    assert.equal(failing.state.events.length, 0);
    assert.equal(failing.state.committedUpdates.length, 0);
  }
});

test("unauthenticated, USER and AGENCY callers cannot run admin mutations before any transaction", async (t) => {
  for (const user of [null, { id: "student_1", role: "USER" }, { id: "agency_1", role: "AGENCY" }]) {
    const db = createDatabase({ agencies: [agency()], enquiries: [enquiry()], reports: [report()] });
    const api = await createApi(t, { db, user });
    const expectedStatus = user ? 403 : 401;
    for (const [path, body] of [
      ["/api/agency/admin/agency_test_1/decision", { status: "APPROVED" }],
      ["/api/admin/enquiries/enquiry_test_1/status", { status: "CLOSED" }],
      ["/api/scam-reports/report_test_1/status", { status: "RESOLVED" }],
      ["/api/scam-reports/report_test_1/priority", { priority: "HIGH" }],
      ["/api/scam-reports/report_test_1/note", { adminNote: "Synthetic" }],
    ]) {
      assert.equal((await patch(api, path, body)).status, expectedStatus, `${user?.role || "anonymous"}: ${path}`);
    }
    assert.equal(db.state.transactionCount, 0);
    assert.equal(db.state.events.length, 0);
  }
});

test("Serializable callback retry commits exactly one successful event and uses one transaction client", async (t) => {
  const db = createDatabase({ enquiries: [enquiry()], serializationConflictsAfterCallback: 1 });
  const api = await createApi(t, { db });
  const response = await patch(api, "/api/admin/enquiries/enquiry_test_1/status", { status: "CLOSED" });
  assert.equal(response.status, 200);
  assert.equal(db.state.transactionCount, 2);
  assert.equal(db.state.events.length, 1);
  assert.equal(db.state.committedUpdates.length, 1);
  assert.equal(db.state.enquiries.get("enquiry_test_1").status, "CLOSED");
  assert.equal(db.state.operationClients[0], db.state.operationClients[1]);
  assert.equal(db.state.operationClients[2], db.state.operationClients[3]);
});

test("production routes retain the existing authentication middleware and response endpoints", async () => {
  const agencySource = readFileSync(new URL("../src/routes/agency.routes.js", import.meta.url), "utf8");
  const decisionSource = readFileSync(new URL("../src/routes/agencyAdminDecision.routes.js", import.meta.url), "utf8");
  const enquirySource = readFileSync(new URL("../src/routes/agencyEnquiry.routes.js", import.meta.url), "utf8");
  const scamSource = readFileSync(new URL("../src/routes/scamReport.routes.js", import.meta.url), "utf8");
  assert.match(agencySource, /router\.use\("\/admin", createAgencyAdminDecisionRouter\(\)\)/);
  assert.match(decisionSource, /router\.patch\("\/:id\/decision", authenticate, authorizeAdmin/);
  assert.match(enquirySource, /adminRoutes\.use\(requireAuth, requireAdmin\)/);
  assert.match(enquirySource, /adminRoutes\.patch\("\/:id\/status", createAdminEnquiryStatusHandler\(\)\)/);
  assert.match(scamSource, /router\.patch\("\/:id\/status", requireAuth, requireAdmin, adminMutationHandlers\.status\)/);
  assert.match(scamSource, /router\.patch\("\/:id\/priority", requireAuth, requireAdmin, adminMutationHandlers\.priority\)/);
  assert.match(scamSource, /router\.patch\("\/:id\/note", requireAuth, requireAdmin, adminMutationHandlers\.note\)/);
});
