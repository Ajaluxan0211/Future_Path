import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as auditService from "../src/services/adminAudit.js";
import {
  getServerCorrelationId,
  requestCorrelationMiddleware,
} from "../src/middleware/requestCorrelation.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const backendDirectory = path.resolve(testDirectory, "..");
const repositoryRoot = path.resolve(backendDirectory, "..");

function requestFor(role = "ADMIN", id = "admin_test_1") {
  const request = {
    user: { id, role },
    headers: { "x-correlation-id": "client-supplied-id" },
  };
  const headers = {};
  requestCorrelationMiddleware(request, {
    setHeader: (name, value) => { headers[name] = value; },
  }, () => {});
  return { request, headers };
}

function createDatabase({ failAudit = false, serializationConflicts = 0, transactionError = null } = {}) {
  const state = { resourceUpdates: 0, events: [], transactions: 0, isolationLevels: [] };
  let conflictsRemaining = serializationConflicts;
  const database = {
    state,
    async $transaction(callback, options) {
      state.transactions += 1;
      state.isolationLevels.push(options?.isolationLevel);
      if (transactionError) throw transactionError;
      if (conflictsRemaining > 0) {
        conflictsRemaining -= 1;
        const error = new Error("Synthetic serialization conflict");
        error.code = "P2034";
        throw error;
      }

      const pending = { resourceUpdates: state.resourceUpdates, events: [] };
      const transaction = {
        resource: {
          update: async () => { pending.resourceUpdates += 1; },
        },
        auditEvent: {
          create: async ({ data }) => {
            if (failAudit) throw new Error("Synthetic audit insert failure");
            const event = { id: `event_${pending.events.length + 1}`, createdAt: new Date(), ...data };
            pending.events.push(event);
            return event;
          },
        },
      };

      const result = await callback(transaction);
      state.resourceUpdates = pending.resourceUpdates;
      state.events.push(...pending.events);
      return result;
    },
  };
  return database;
}

function countryStatusEvent(metadata = { previousStatus: "PENDING", newStatus: "ACTIVE" }) {
  return {
    action: "country.status.change",
    resourceType: "COUNTRY",
    resourceId: "country_test_1",
    metadata,
  };
}

test("request correlation IDs are server-generated and ignore caller headers", () => {
  const { request, headers } = requestFor();
  const id = getServerCorrelationId(request);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(headers["X-Correlation-ID"], id);
  assert.notEqual(id, request.headers["x-correlation-id"]);
});

test("a valid audit event uses the authenticated administrator and the transaction client", async () => {
  const { request } = requestFor("ADMIN", "admin_session_42");
  const database = createDatabase();
  let mutationTransaction;
  let auditTransaction;

  await auditService.withAdminAuditTransaction(database, request, async (transaction, audit) => {
    mutationTransaction = transaction;
    await transaction.resource.update();
    const originalCreate = transaction.auditEvent.create;
    transaction.auditEvent.create = async (args) => {
      auditTransaction = transaction;
      return originalCreate(args);
    };
    await audit.record(countryStatusEvent());
  });

  assert.equal(mutationTransaction, auditTransaction);
  assert.equal(database.state.resourceUpdates, 1);
  assert.equal(database.state.events.length, 1);
  assert.equal(database.state.events[0].actorUserId, "admin_session_42");
  assert.equal(database.state.events[0].outcome, "SUCCEEDED");
  assert.equal(database.state.events[0].correlationId, getServerCorrelationId(request));
  assert.deepEqual(database.state.isolationLevels, ["Serializable"]);
});

test("missing actor identity and non-admin roles are rejected before a transaction", async () => {
  for (const request of [
    requestFor("USER").request,
    { user: { role: "ADMIN", id: "" } },
    { user: { role: "ADMIN" } },
  ]) {
    const database = createDatabase();
    await assert.rejects(
      async () => auditService.withAdminAuditTransaction(database, request, async () => {}),
      /authenticated administrator/,
    );
    assert.equal(database.state.transactions, 0);
  }
});

test("unsupported actions, action/resource mismatches and invalid IDs are rejected", async () => {
  const { request } = requestFor();
  for (const event of [
    { ...countryStatusEvent(), action: "country.magic" },
    { ...countryStatusEvent(), resourceType: "AGENCY" },
    { ...countryStatusEvent(), resourceId: "  " },
    { ...countryStatusEvent(), resourceId: "x".repeat(129) },
    { ...countryStatusEvent(), actorUserId: "supplied_by_caller" },
  ]) {
    const database = createDatabase();
    await assert.rejects(
      auditService.withAdminAuditTransaction(database, request, async (_tx, audit) => audit.record(event)),
    );
    assert.equal(database.state.events.length, 0);
  }
});

test("metadata is action-specific, bounded and excludes free text and secrets", async () => {
  const { request } = requestFor();
  const invalidEvents = [
    countryStatusEvent({ previousStatus: "ACTIVE", newStatus: "AGENCY" }),
    countryStatusEvent({ previousStatus: "ACTIVE", newStatus: "INACTIVE", password: "synthetic-secret" }),
    countryStatusEvent({ previousStatus: "ACTIVE", newStatus: `x${"x".repeat(5000)}` }),
    {
      action: "scam_report.note.change",
      resourceType: "SCAM_REPORT",
      resourceId: "report_test_1",
      metadata: { noteChanged: true, note: "synthetic private narrative" },
    },
    {
      action: "course.update",
      resourceType: "COURSE",
      resourceId: "course_test_1",
      metadata: { changedFields: ["title", "unknownField"] },
    },
    {
      action: "course.update",
      resourceType: "COURSE",
      resourceId: "course_test_1",
      metadata: { changedFields: Array.from({ length: 33 }, () => "title") },
    },
  ];

  for (const event of invalidEvents) {
    const database = createDatabase();
    await assert.rejects(
      auditService.withAdminAuditTransaction(database, request, async (_tx, audit) => audit.record(event)),
    );
    assert.equal(database.state.events.length, 0);
  }
});

test("required metadata is enforced for decisions and note events", async () => {
  const { request } = requestFor();
  const database = createDatabase();
  await assert.rejects(
    auditService.withAdminAuditTransaction(database, request, async (_tx, audit) => audit.record({
      action: "agency.verification.approve",
      resourceType: "AGENCY",
      resourceId: "agency_test_1",
      metadata: { newStatus: "APPROVED" },
    })),
    /missing required field 'previousStatus'/,
  );
  await assert.rejects(
    auditService.withAdminAuditTransaction(database, request, async (_tx, audit) => audit.record({
      action: "scam_report.note.change",
      resourceType: "SCAM_REPORT",
      resourceId: "report_test_1",
      metadata: {},
    })),
    /missing required field 'noteChanged'/,
  );
  assert.equal(database.state.events.length, 0);
});

test("unchanged-value metadata is allowed only for audited admin decision routes", async () => {
  const { request } = requestFor();
  const repeatedEvents = [
    { action: "agency.verification.approve", resourceType: "AGENCY", resourceId: "agency_test_1", metadata: { previousStatus: "APPROVED", newStatus: "APPROVED" } },
    { action: "agency.verification.reject", resourceType: "AGENCY", resourceId: "agency_test_1", metadata: { previousStatus: "REJECTED", newStatus: "REJECTED" } },
    { action: "enquiry.status.change", resourceType: "AGENCY_ENQUIRY", resourceId: "enquiry_test_1", metadata: { previousStatus: "CLOSED", newStatus: "CLOSED" } },
    { action: "scam_report.status.change", resourceType: "SCAM_REPORT", resourceId: "report_test_1", metadata: { previousStatus: "NEW", newStatus: "NEW" } },
    { action: "scam_report.priority.change", resourceType: "SCAM_REPORT", resourceId: "report_test_1", metadata: { previousPriority: "HIGH", newPriority: "HIGH" } },
    { action: "scam_report.note.change", resourceType: "SCAM_REPORT", resourceId: "report_test_1", metadata: { noteChanged: false } },
  ];
  for (const event of repeatedEvents) {
    const database = createDatabase();
    await auditService.withAdminAuditTransaction(database, request, async (_transaction, audit) => audit.record(event));
    assert.equal(database.state.events.length, 1, event.action);
    assert.deepEqual(database.state.events[0].metadata, event.metadata);
  }

  const unsupported = createDatabase();
  await assert.rejects(
    auditService.withAdminAuditTransaction(unsupported, request, async (_transaction, audit) => audit.record({
      action: "university.update",
      resourceType: "UNIVERSITY",
      resourceId: "university_test_1",
      metadata: { changedFields: ["status"], previousStatus: "PUBLISHED", newStatus: "PUBLISHED" },
    })),
    /must change the status/,
  );
  assert.equal(unsupported.state.events.length, 0);
});

test("empty changed-field lists are allowed for no-op country, catalog and story updates", async () => {
  const { request } = requestFor();
  const updates = [
    ["country.update", "COUNTRY", "country_test_1"],
    ["university.update", "UNIVERSITY", "university_test_1"],
    ["course.update", "COURSE", "course_test_1"],
    ["visa.update", "VISA", "visa_test_1"],
    ["scholarship.update", "SCHOLARSHIP", "scholarship_test_1"],
    ["story.update", "STORY", "story_test_1"],
  ];
  for (const [action, resourceType, resourceId] of updates) {
    const database = createDatabase();
    await auditService.withAdminAuditTransaction(database, request, async (_transaction, audit) => audit.record({
      action,
      resourceType,
      resourceId,
      metadata: action === "story.update"
        ? { changedFields: [], adminNoteChanged: false }
        : { changedFields: [] },
    }));
    assert.deepEqual(database.state.events[0].metadata, action === "story.update"
      ? { changedFields: [], adminNoteChanged: false }
      : { changedFields: [] }, action);
  }

  const invalidStory = createDatabase();
  await assert.rejects(
    auditService.withAdminAuditTransaction(invalidStory, request, async (_transaction, audit) => audit.record({
      action: "story.update",
      resourceType: "STORY",
      resourceId: "story_test_1",
      metadata: { changedFields: [], previousFeatured: false, newFeatured: true, adminNoteChanged: false },
    })),
    /Featured metadata must match/,
  );
  assert.equal(invalidStory.state.events.length, 0);
});

test("an audit insertion failure rolls the mocked resource mutation back", async () => {
  const { request } = requestFor();
  const database = createDatabase({ failAudit: true });
  await assert.rejects(
    auditService.withAdminAuditTransaction(database, request, async (transaction, audit) => {
      await transaction.resource.update();
      await audit.record(countryStatusEvent());
    }),
    /Synthetic audit insert failure/,
  );
  assert.equal(database.state.resourceUpdates, 0);
  assert.equal(database.state.events.length, 0);
});

test("a successful mutation callback cannot commit without an audit event", async () => {
  const { request } = requestFor();
  const database = createDatabase();
  await assert.rejects(
    auditService.withAdminAuditTransaction(database, request, async (transaction) => {
      await transaction.resource.update();
    }),
    /must create an audit event/,
  );
  assert.equal(database.state.resourceUpdates, 0);
  assert.equal(database.state.events.length, 0);
});

test("failed and denied attempts are distinct from success and are never recursively logged", async () => {
  const { request } = requestFor();
  const database = createDatabase();
  for (const outcome of ["FAILED", "DENIED"]) {
    await auditService.recordAdminAuditAttempt(database, request, {
      ...countryStatusEvent(),
      outcome,
    });
  }
  assert.deepEqual(database.state.events.map((event) => event.outcome), ["FAILED", "DENIED"]);

  await assert.rejects(
    async () => auditService.recordAdminAuditAttempt(database, request, {
      ...countryStatusEvent(),
      outcome: "SUCCEEDED",
    }),
    /Only FAILED or DENIED/,
  );
  assert.equal(database.state.events.length, 2);
});

test("serialization conflicts retry at most twice, while unrelated errors are not retried", async () => {
  const { request } = requestFor();
  const retried = createDatabase({ serializationConflicts: 1 });
  await auditService.withAdminAuditTransaction(retried, request, async (_transaction, audit) => audit.record(countryStatusEvent()));
  assert.equal(retried.state.transactions, 2);
  assert.equal(retried.state.events.length, 1);

  const exhausted = createDatabase({ serializationConflicts: auditService.MAX_SERIALIZATION_RETRIES + 1 });
  await assert.rejects(
    auditService.withAdminAuditTransaction(exhausted, request, async (_transaction, audit) => audit.record(countryStatusEvent())),
    (error) => error?.code === "P2034",
  );
  assert.equal(exhausted.state.transactions, auditService.MAX_SERIALIZATION_RETRIES + 1);
  assert.equal(exhausted.state.events.length, 0);

  const unrelated = createDatabase({ transactionError: Object.assign(new Error("Synthetic non-serialization failure"), { code: "P2002" }) });
  await assert.rejects(
    auditService.withAdminAuditTransaction(unrelated, request, async (_transaction, audit) => audit.record(countryStatusEvent())),
    (error) => error?.code === "P2002",
  );
  assert.equal(unrelated.state.transactions, 1);
});

test("audit contexts cannot write after their transaction closes", async () => {
  const { request } = requestFor();
  const database = createDatabase();
  let leakedAudit;
  await auditService.withAdminAuditTransaction(database, request, async (_transaction, audit) => {
    leakedAudit = audit;
    await audit.record(countryStatusEvent());
  });
  await assert.rejects(leakedAudit.record(countryStatusEvent()), /active transaction client/);
  assert.equal(database.state.events.length, 1);
});

test("audit module exposes no update, delete or truncate API", () => {
  const exportedNames = Object.keys(auditService).map((name) => name.toLowerCase());
  assert.equal(exportedNames.some((name) => /update|delete|truncate/.test(name)), false);
});

test("migration is limited to the additive audit enum, table and five indexes", () => {
  const migrationPath = path.join(backendDirectory, "prisma/migrations/20261221120000_add_admin_audit_events/migration.sql");
  const sql = readFileSync(migrationPath, "utf8");
  assert.match(sql, /CREATE TYPE "AuditOutcome"/);
  assert.match(sql, /CREATE TABLE "AuditEvent"/);
  assert.equal((sql.match(/CREATE INDEX /g) ?? []).length, 5);
  assert.doesNotMatch(sql, /ALTER TABLE|REFERENCES|FOREIGN KEY|DROP TABLE|DELETE FROM|UPDATE /i);

  const schema = readFileSync(path.join(repositoryRoot, "backend/prisma/schema.prisma"), "utf8");
  assert.match(schema, /enum AuditOutcome\s*\{\s*SUCCEEDED\s*FAILED\s*DENIED\s*\}/);
  assert.match(schema, /model AuditEvent\s*\{[\s\S]*?actorUserId\s+String[\s\S]*?resourceId\s+String\?[\s\S]*?metadata\s+Json[\s\S]*?createdAt\s+DateTime/);
});
