import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createAgencyPrivateEnquiryRouter } from "../src/routes/agencyPrivateEnquiry.routes.js";

const baseEnquiries = [
  {
    id: "enquiry-new",
    agencyId: "agency-a",
    userId: "student-private-id",
    contactName: "Test Contact",
    email: "contact@example.test",
    phone: "+1 555 0100",
    subject: "Course information",
    message: "Please send me information about this course.",
    status: "NEW",
    submittedAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    adminNote: "Private moderator note",
    moderationMetadata: { source: "internal" },
    password: "must-not-be-selected",
  },
  {
    id: "enquiry-closed",
    agencyId: "agency-a",
    userId: null,
    contactName: "Guest Contact",
    email: "guest@example.test",
    phone: null,
    subject: null,
    message: "This is a guest enquiry message with enough detail.",
    status: "CLOSED",
    submittedAt: new Date("2026-11-30T10:00:00.000Z"),
    updatedAt: new Date("2026-12-02T10:00:00.000Z"),
    adminNote: "Another private note",
  },
  {
    id: "enquiry-spam",
    agencyId: "agency-a",
    userId: null,
    contactName: "Spam Contact",
    email: "spam@example.test",
    phone: null,
    subject: "Spam",
    message: "Spam message must not be exposed to an agency.",
    status: "SPAM",
    submittedAt: new Date("2026-11-29T10:00:00.000Z"),
    updatedAt: new Date("2026-11-29T10:00:00.000Z"),
    adminNote: "Moderated as spam",
  },
  {
    id: "other-agency-enquiry",
    agencyId: "agency-b",
    userId: null,
    contactName: "Other Agency Contact",
    email: "other@example.test",
    phone: null,
    subject: "Private enquiry",
    message: "Belongs to another agency.",
    status: "NEW",
    submittedAt: new Date("2026-11-28T10:00:00.000Z"),
    updatedAt: new Date("2026-11-28T10:00:00.000Z"),
  },
];

function createFakeDatabase({
  agencyStatus = "APPROVED",
  statusBeforeUpdate,
} = {}) {
  const enquiries = structuredClone(baseEnquiries);
  const agenciesByUser = new Map([
    ["agency-user", { id: "agency-a", verificationStatus: agencyStatus }],
    ["other-agency-user", { id: "agency-b", verificationStatus: "APPROVED" }],
  ]);
  let requestedUpdateWhere;
  let transactionOptions;

  const agency = {
    findUnique: async ({ where }) => {
      return agenciesByUser.get(where.userId) ?? null;
    },
  };

  const agencyEnquiry = {
    findMany: async ({ where, skip, take, select }) => {
      const records = enquiries
        .filter((record) => record.agencyId === where.agencyId)
        .filter((record) => {
          if (typeof where.status === "string") return record.status === where.status;
          if (where.status?.not) return record.status !== where.status.not;
          return true;
        })
        .sort((left, right) => right.submittedAt - left.submittedAt || right.id.localeCompare(left.id))
        .slice(skip, skip + take);
      return records.map((record) => selectFields(record, select));
    },
    count: async ({ where }) => enquiries
      .filter((record) => record.agencyId === where.agencyId)
      .filter((record) => {
        if (typeof where.status === "string") return record.status === where.status;
        if (where.status?.not) return record.status !== where.status.not;
        return true;
      }).length,
    findFirst: async ({ where, select }) => {
      const record = enquiries.find((candidate) => {
        if (candidate.id !== where.id || candidate.agencyId !== where.agencyId) return false;
        if (typeof where.status === "string") return candidate.status === where.status;
        if (where.status?.not) return candidate.status !== where.status.not;
        return true;
      });
      return record ? selectFields(record, select) : null;
    },
    updateMany: async ({ where, data }) => {
      requestedUpdateWhere = where;
      const record = enquiries.find((candidate) => candidate.id === where.id);
      const requestingAgency = agenciesByUser.get(where.agency?.is?.userId);
      if (statusBeforeUpdate && record) record.status = statusBeforeUpdate;
      if (
        !record ||
        record.agencyId !== where.agencyId ||
        record.status !== where.status ||
        requestingAgency?.id !== where.agencyId ||
        requestingAgency.verificationStatus !== "APPROVED" ||
        where.agency?.is?.verificationStatus !== "APPROVED"
      ) {
        return { count: 0 };
      }
      record.status = data.status;
      record.updatedAt = new Date("2026-12-03T10:00:00.000Z");
      return { count: 1 };
    },
  };

  const db = {
    agency,
    agencyEnquiry,
    $transaction: async (callback, options) => {
      transactionOptions = options;
      return callback(db);
    },
  };

  return {
    db,
    enquiries,
    get requestedUpdateWhere() { return requestedUpdateWhere; },
    get transactionOptions() { return transactionOptions; },
  };
}

function selectFields(record, select = {}) {
  return Object.fromEntries(
    Object.keys(select).filter((field) => select[field] === true).map((field) => [field, record[field]]),
  );
}

async function startApi(t, { user = { id: "agency-user", role: "AGENCY" }, database = createFakeDatabase() } = {}) {
  const app = express();
  app.use(express.json());
  const authenticate = (req, res, next) => {
    if (!user) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }
    req.user = user;
    return next();
  };
  app.use("/api/agency/enquiries", createAgencyPrivateEnquiryRouter({ db: database.db, authenticate }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return { baseUrl: `http://127.0.0.1:${server.address().port}/api/agency/enquiries`, database };
}

async function request(baseUrl, path = "", { method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

test("unauthenticated and non-agency accounts cannot access the agency inbox", async (t) => {
  const unauthenticated = await startApi(t, { user: null });
  assert.equal((await request(unauthenticated.baseUrl)).status, 401);

  const student = await startApi(t, { user: { id: "student-user", role: "USER" } });
  assert.equal((await request(student.baseUrl)).status, 403);
});

test("pending and rejected agencies receive no private enquiry data", async (t) => {
  for (const status of ["PENDING", "REJECTED"]) {
    const database = createFakeDatabase({ agencyStatus: status });
    const originalStatuses = database.enquiries.map((enquiry) => enquiry.status);
    const api = await startApi(t, { database });
    const list = await request(api.baseUrl);
    const detail = await request(api.baseUrl, "/enquiry-new");
    const update = await request(api.baseUrl, "/enquiry-new/status", {
      method: "PATCH",
      body: { status: "IN_PROGRESS" },
    });

    for (const response of [list, detail, update]) {
      assert.equal(response.status, 403);
      assert.equal(response.body.enquiries, undefined);
      assert.equal(response.body.enquiry, undefined);
    }
    assert.deepEqual(database.enquiries.map((enquiry) => enquiry.status), originalStatuses);
  }
});

test("two approved agencies cannot list, view, or update each other's enquiries", async (t) => {
  const database = createFakeDatabase();
  const agencyA = await startApi(t, {
    user: { id: "agency-user", role: "AGENCY" },
    database,
  });
  const agencyB = await startApi(t, {
    user: { id: "other-agency-user", role: "AGENCY" },
    database,
  });

  const listA = await request(agencyA.baseUrl);
  const listB = await request(agencyB.baseUrl);
  assert.deepEqual(listA.body.enquiries.map(({ id }) => id).sort(), ["enquiry-closed", "enquiry-new"]);
  assert.deepEqual(listB.body.enquiries.map(({ id }) => id), ["other-agency-enquiry"]);

  assert.equal((await request(agencyA.baseUrl, "/other-agency-enquiry")).status, 404);
  assert.equal((await request(agencyB.baseUrl, "/enquiry-new")).status, 404);

  assert.equal((await request(agencyA.baseUrl, "/other-agency-enquiry/status", {
    method: "PATCH",
    body: { status: "IN_PROGRESS" },
  })).status, 404);
  assert.equal((await request(agencyB.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "IN_PROGRESS" },
  })).status, 404);
  assert.equal(database.enquiries.find(({ id }) => id === "other-agency-enquiry").status, "NEW");
  assert.equal(database.enquiries.find(({ id }) => id === "enquiry-new").status, "NEW");
});

test("approved agency listing is paginated, newest first, and excludes spam and private fields", async (t) => {
  const api = await startApi(t);
  const response = await request(api.baseUrl, "?page=1&pageSize=1");

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.enquiries.length, 1);
  assert.equal(response.body.enquiries[0].id, "enquiry-new");
  assert.deepEqual(response.body.pagination, { page: 1, pageSize: 1, total: 2, totalPages: 2 });
  assert.equal(response.body.enquiries[0].status, "NEW");
  for (const forbidden of ["userId", "agencyId", "adminNote", "moderationMetadata", "password"]) {
    assert.equal(Object.hasOwn(response.body.enquiries[0], forbidden), false);
  }

  const secondPage = await request(api.baseUrl, "?page=2&pageSize=1");
  assert.equal(secondPage.body.enquiries[0].id, "enquiry-closed");

  const filtered = await request(api.baseUrl, "?status=CLOSED");
  assert.equal(filtered.body.pagination.total, 1);
  assert.equal(filtered.body.enquiries[0].status, "CLOSED");
});

test("invalid pagination, SPAM filters, and client-supplied ownership filters are rejected", async (t) => {
  const api = await startApi(t);
  for (const query of [
    "?page=0",
    "?pageSize=101",
    "?agencyId=agency-b",
    "?userId=someone-else",
    "?status=SPAM",
  ]) {
    assert.equal((await request(api.baseUrl, query)).status, 400, query);
  }
});

test("detail and status endpoints hide cross-agency and SPAM enquiries", async (t) => {
  const api = await startApi(t);
  for (const id of ["other-agency-enquiry", "enquiry-spam", "missing-enquiry"]) {
    const detail = await request(api.baseUrl, `/${id}`);
    assert.equal(detail.status, 404);
    assert.equal(detail.body.enquiry, undefined);
    const update = await request(api.baseUrl, `/${id}/status`, { method: "PATCH", body: { status: "IN_PROGRESS" } });
    assert.equal(update.status, 404);
  }
});

test("only the three sequential agency status transitions are accepted", async (t) => {
  const api = await startApi(t);

  const started = await request(api.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "IN_PROGRESS" },
  });
  assert.equal(started.status, 200);
  assert.equal(started.body.enquiry.status, "IN_PROGRESS");
  assert.equal(api.database.requestedUpdateWhere.status, "NEW");
  assert.deepEqual(api.database.transactionOptions, { isolationLevel: "Serializable" });
  assert.deepEqual(api.database.requestedUpdateWhere.agency.is, {
    userId: "agency-user",
    verificationStatus: "APPROVED",
  });

  const skippedTransition = await request(api.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "CLOSED" },
  });
  assert.equal(skippedTransition.status, 409);

  const responded = await request(api.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "RESPONDED" },
  });
  assert.equal(responded.status, 200);
  assert.equal(responded.body.enquiry.status, "RESPONDED");

  const closed = await request(api.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "CLOSED" },
  });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.enquiry.status, "CLOSED");

  const reopened = await request(api.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "IN_PROGRESS" },
  });
  assert.equal(reopened.status, 409);
});

test("SPAM, invalid transitions, and protected request fields cannot be set", async (t) => {
  const api = await startApi(t);
  for (const body of [
    { status: "SPAM" },
    { status: "NEW" },
    { status: "IN_PROGRESS", agencyId: "agency-b" },
    { status: "IN_PROGRESS", message: "tampered message" },
    { agencyId: "agency-b" },
  ]) {
    const response = await request(api.baseUrl, "/enquiry-new/status", { method: "PATCH", body });
    assert.equal(response.status, 400);
  }
});

test("a concurrent admin moderation change cannot be overwritten", async (t) => {
  const api = await startApi(t, { database: createFakeDatabase({ statusBeforeUpdate: "SPAM" }) });
  const response = await request(api.baseUrl, "/enquiry-new/status", {
    method: "PATCH",
    body: { status: "IN_PROGRESS" },
  });
  assert.equal(response.status, 404);
  assert.equal(response.body.enquiry, undefined);
  assert.equal(api.database.enquiries.find((record) => record.id === "enquiry-new").status, "SPAM");
});
