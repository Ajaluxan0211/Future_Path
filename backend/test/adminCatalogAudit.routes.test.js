import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { readFileSync } from "node:fs";
import { requestCorrelationMiddleware } from "../src/middleware/requestCorrelation.js";
import { createCountryMutationHandlers } from "../src/routes/country.routes.js";
import { createAdminUniversityMutationHandlers } from "../src/routes/university.routes.js";
import { createAdminCourseMutationHandlers } from "../src/routes/course.routes.js";
import { createAdminVisaMutationHandlers } from "../src/routes/visa.routes.js";
import { createAdminScholarshipMutationHandlers } from "../src/routes/scholarship.routes.js";

function clone(value) {
  return structuredClone(value);
}

function createDatabase({ records = {}, failAudit = false, serializationConflicts = 0 } = {}) {
  const state = {
    records: Object.fromEntries(Object.entries(records).map(([model, values]) => [model, new Map(values.map((value) => [value.id, clone(value)]))])),
    events: [],
    transactions: 0,
    operationClients: [],
  };
  let conflictsLeft = serializationConflicts;
  let nextId = 0;

  const database = {
    state,
    async $transaction(callback, options) {
      state.transactions += 1;
      assert.equal(options?.isolationLevel, "Serializable");
      const pending = {
        records: Object.fromEntries(Object.entries(state.records).map(([model, values]) => [model, new Map([...values].map(([id, value]) => [id, clone(value)]))])),
        events: [],
      };
      const transaction = {};
      for (const modelName of ["country", "university", "course", "visa", "scholarship"]) {
        const map = pending.records[modelName] ?? (pending.records[modelName] = new Map());
        transaction[modelName] = {
          findUnique: async ({ where, select, include } = {}) => {
            const value = map.get(where?.id);
            if (!value) return null;
            if (select) return Object.fromEntries(Object.entries(select).filter(([, enabled]) => enabled === true).map(([field]) => [field, clone(value[field])]));
            if (include) return clone(value);
            return clone(value);
          },
          findMany: async ({ where } = {}) => {
            const values = [...map.values()].filter((value) => {
              if (where?.id?.in && !where.id.in.includes(value.id)) return false;
              if (where?.countryId !== undefined && value.countryId !== where.countryId) return false;
              return true;
            });
            return values.map((value) => ({ id: value.id, countryId: value.countryId }));
          },
          create: async ({ data } = {}) => {
            nextId += 1;
            const id = `${modelName}_created_${nextId}`;
            const value = createRecord(modelName, id, data);
            map.set(id, value);
            state.operationClients.push(transaction);
            return clone(value);
          },
          update: async ({ where, data } = {}) => {
            const current = map.get(where?.id);
            if (!current) throw Object.assign(new Error("Synthetic missing record"), { code: "P2025" });
            const value = applyUpdate(modelName, current, data);
            map.set(where.id, value);
            state.operationClients.push(transaction);
            return clone(value);
          },
        };
      }
      transaction.auditEvent = {
        create: async ({ data }) => {
          if (failAudit) throw new Error("Synthetic audit insert failure");
          const event = { id: `audit_${pending.events.length + 1}`, ...clone(data) };
          pending.events.push(event);
          state.operationClients.push(transaction);
          return clone(event);
        },
      };

      const result = await callback(transaction);
      if (conflictsLeft > 0) {
        conflictsLeft -= 1;
        const conflict = new Error("Synthetic serialization conflict");
        conflict.code = "P2034";
        throw conflict;
      }
      state.records = pending.records;
      state.events.push(...pending.events);
      return result;
    },
  };
  return database;
}

function createRecord(model, id, data) {
  const value = { ...clone(data), id };
  if (model === "country") value.status ??= "ACTIVE";
  else value.status ??= "DRAFT";
  if (model === "course") value.universities = data.universities?.create?.map((item) => ({ universityId: item.university.connect.id })) ?? [];
  if (model === "visa") {
    value.requirements = data.requirements?.create ?? [];
    value.steps = data.steps?.create ?? [];
  }
  if (model === "scholarship") {
    value.countries = data.countries?.create?.map((item) => ({ countryId: item.country.connect.id })) ?? [];
    value.universities = data.universities?.create?.map((item) => ({ universityId: item.university.connect.id })) ?? [];
  }
  return value;
}

function applyUpdate(model, current, data) {
  const value = { ...clone(current) };
  for (const [field, next] of Object.entries(data ?? {})) {
    if (field === "universities" && model === "course") {
      value.universities = next.create.map((item) => ({ universityId: item.university.connect.id }));
    } else if (field === "requirements" && model === "visa") {
      value.requirements = clone(next.create);
    } else if (field === "steps" && model === "visa") {
      value.steps = clone(next.create);
    } else if (field === "countries" && model === "scholarship") {
      value.countries = next.create.map((item) => ({ countryId: item.country.connect.id }));
    } else if (field === "universities" && model === "scholarship") {
      value.universities = next.create.map((item) => ({ universityId: item.university.connect.id }));
    } else {
      value[field] = clone(next);
    }
  }
  return value;
}

function authenticated(user) {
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

async function createApi(t, { db, user = { id: "admin_audit_test", role: "ADMIN" } }) {
  const app = express();
  app.use(requestCorrelationMiddleware);
  app.use(express.json());
  const requireAuth = authenticated(user);
  const admin = express.Router();
  admin.use(requireAuth, adminOnly);
  const university = createAdminUniversityMutationHandlers({ db });
  admin.post("/universities", university.create);
  admin.patch("/universities/:id", university.update);
  admin.delete("/universities/:id", university.archive);
  const course = createAdminCourseMutationHandlers({ db });
  admin.post("/courses", course.create);
  admin.patch("/courses/:id", course.update);
  admin.delete("/courses/:id", course.archive);
  const visa = createAdminVisaMutationHandlers({ db });
  admin.post("/visas", visa.create);
  admin.patch("/visas/:id", visa.update);
  admin.delete("/visas/:id", visa.archive);
  const scholarship = createAdminScholarshipMutationHandlers({ db });
  admin.post("/scholarships", scholarship.create);
  admin.patch("/scholarships/:id", scholarship.update);
  admin.delete("/scholarships/:id", scholarship.archive);
  app.use("/api/admin", admin);

  const country = createCountryMutationHandlers({ db });
  app.post("/api/countries", requireAuth, adminOnly, country.create);
  app.patch("/api/countries/:id/status", requireAuth, adminOnly, country.status);
  app.patch("/api/countries/:id", requireAuth, adminOnly, country.update);
  app.delete("/api/countries/:id", requireAuth, adminOnly, country.deactivate);

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}`;
}

async function send(api, path, method, body, { silenceErrors = false } = {}) {
  const originalError = console.error;
  if (silenceErrors) console.error = () => {};
  try {
    return await fetch(`${api}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } finally {
    console.error = originalError;
  }
}

const countryRecord = (overrides = {}) => ({ id: "country_1", name: "Old Country", code: "OLD", region: "Region", status: "ACTIVE", ...overrides });
const universityRecord = (overrides = {}) => ({ id: "university_1", name: "Old University", slug: "old-university", countryId: "country_1", status: "DRAFT", tuitionMin: null, tuitionMax: null, tuitionCurrency: null, fieldsOfStudy: [], ...overrides });
const courseRecord = (overrides = {}) => ({ id: "course_1", title: "Old Course", slug: "old-course", category: "Science", subject: "Physics", countryId: "country_1", status: "DRAFT", tuitionAmount: null, tuitionCurrency: null, durationMin: null, durationMax: null, universities: [{ universityId: "university_1" }], ...overrides });
const visaRecord = (overrides = {}) => ({ id: "visa_1", name: "Old Visa", slug: "old-visa", category: "Student", countryId: "country_1", status: "DRAFT", feeAmount: null, feeCurrency: null, processingMin: null, processingMax: null, requirements: [], steps: [], ...overrides });
const scholarshipRecord = (overrides = {}) => ({ id: "scholarship_1", name: "Old Scholarship", slug: "old-scholarship", isGlobal: false, status: "DRAFT", fundingAmount: null, fundingCurrency: null, countries: [{ countryId: "country_1" }], universities: [], ...overrides });

test("country create, update, status change and soft deactivation audit their 4 approved actions", async (t) => {
  const db = createDatabase({ records: { country: [countryRecord()] } });
  const api = await createApi(t, { db });
  const createdResponse = await send(api, "/api/countries", "POST", { name: "New Country", code: "NEW", region: "Region", description: "Private description" });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).country;
  assert.equal(created.status, "ACTIVE");
  assert.deepEqual(db.state.events[0].metadata, { status: "ACTIVE" });
  assert.equal(db.state.events[0].action, "country.create");
  assert.equal(db.state.events[0].resourceId, created.id);

  assert.equal((await send(api, "/api/countries/country_1", "PATCH", { name: "Updated Country", description: "Secret content must not be copied." })).status, 200);
  assert.equal(db.state.events[1].action, "country.update");
  assert.deepEqual(db.state.events[1].metadata, { changedFields: ["name", "description"] });
  assert.equal((await send(api, "/api/countries/country_1/status", "PATCH", { status: "INACTIVE" })).status, 200);
  assert.deepEqual(db.state.events[2].metadata, { previousStatus: "ACTIVE", newStatus: "INACTIVE" });
  assert.equal((await send(api, "/api/countries/country_1/status", "PATCH", { status: "INACTIVE" })).status, 200);
  assert.deepEqual(db.state.events[3].metadata, { previousStatus: "INACTIVE", newStatus: "INACTIVE" });
  assert.equal((await send(api, "/api/countries/country_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[4].metadata, { previousStatus: "INACTIVE", newStatus: "INACTIVE" });
  assert.equal(db.state.events[4].action, "country.deactivate");
  assert.doesNotMatch(JSON.stringify(db.state.events), /Updated Country|Private description|Secret content/);
  assert.equal(db.state.operationClients[0], db.state.operationClients[1]);
});

test("university create, update and archive actions preserve DRAFT defaults and status metadata", async (t) => {
  const db = createDatabase({ records: { country: [countryRecord()], university: [universityRecord()] } });
  const api = await createApi(t, { db });
  const createdResponse = await send(api, "/api/admin/universities", "POST", { name: "New University", slug: "new-university", countryId: "country_1", description: "Private university details." });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()).university;
  assert.equal(created.status, "DRAFT");
  assert.deepEqual(db.state.events[0].metadata, { status: "DRAFT" });
  assert.equal((await send(api, "/api/admin/universities/university_1", "PATCH", { name: "Changed University", description: "Private updated details.", status: "PUBLISHED" })).status, 200);
  assert.deepEqual(db.state.events[1].metadata, { changedFields: ["name", "description", "status"], previousStatus: "DRAFT", newStatus: "PUBLISHED" });
  assert.equal((await send(api, "/api/admin/universities/university_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[2].metadata, { previousStatus: "PUBLISHED", newStatus: "ARCHIVED" });
  assert.doesNotMatch(JSON.stringify(db.state.events), /Private university details|Changed University/);
});

test("course create, update and archive actions audit changed fields without tuition or eligibility values", async (t) => {
  const db = createDatabase({ records: { country: [countryRecord()], university: [universityRecord(), universityRecord({ id: "university_2", countryId: "country_1" })], course: [courseRecord()] } });
  const api = await createApi(t, { db });
  const createdResponse = await send(api, "/api/admin/courses", "POST", { title: "New Course", slug: "new-course", category: "Science", subject: "Physics", countryId: "country_1", entryRequirements: "Private eligibility description." });
  assert.equal(createdResponse.status, 201);
  assert.equal((await createdResponse.json()).course.status, "DRAFT");
  assert.deepEqual(db.state.events[0].metadata, { status: "DRAFT" });
  assert.equal((await send(api, "/api/admin/courses/course_1", "PATCH", { title: "Changed Course", universityIds: ["university_2"], status: "PUBLISHED" })).status, 200);
  assert.deepEqual(db.state.events[1].metadata, { changedFields: ["title", "status", "universities"], previousStatus: "DRAFT", newStatus: "PUBLISHED" });
  assert.equal((await send(api, "/api/admin/courses/course_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[2].metadata, { previousStatus: "PUBLISHED", newStatus: "ARCHIVED" });
  assert.doesNotMatch(JSON.stringify(db.state.events), /Private eligibility description|Changed Course/);
});

test("visa create, nested requirements and steps update, and archive actions audit names and status only", async (t) => {
  const db = createDatabase({ records: { country: [countryRecord()], visa: [visaRecord()] } });
  const api = await createApi(t, { db });
  const createdResponse = await send(api, "/api/admin/visas", "POST", { name: "New Visa", slug: "new-visa", category: "Student", countryId: "country_1", summary: "Private immigration summary." });
  assert.equal(createdResponse.status, 201);
  assert.equal((await createdResponse.json()).visa.status, "DRAFT");
  assert.deepEqual(db.state.events[0].metadata, { status: "DRAFT" });
  const body = {
    status: "PUBLISHED",
    requirements: [{ title: "Passport proof", kind: "DOCUMENT", details: "Private document description.", isRequired: true }],
    steps: [{ title: "Provider step", description: "Private process details." }],
  };
  assert.equal((await send(api, "/api/admin/visas/visa_1", "PATCH", body)).status, 200);
  assert.deepEqual(db.state.events[1].metadata, { changedFields: ["status", "requirements", "steps"], previousStatus: "DRAFT", newStatus: "PUBLISHED" });
  assert.equal((await send(api, "/api/admin/visas/visa_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[2].metadata, { previousStatus: "PUBLISHED", newStatus: "ARCHIVED" });
  assert.doesNotMatch(JSON.stringify(db.state.events), /Private immigration summary|Private document description|Private process details/);
});

test("scholarship create, relation and status update, and archive actions omit funding and eligibility values", async (t) => {
  const db = createDatabase({ records: { country: [countryRecord(), countryRecord({ id: "country_2", name: "Second Country", code: "SEC" })], university: [universityRecord()], scholarship: [scholarshipRecord()] } });
  const api = await createApi(t, { db });
  const createdResponse = await send(api, "/api/admin/scholarships", "POST", { name: "Global Scholarship", slug: "global-scholarship", isGlobal: true, eligibility: "Private eligibility narrative." });
  assert.equal(createdResponse.status, 201);
  assert.equal((await createdResponse.json()).scholarship.status, "DRAFT");
  assert.deepEqual(db.state.events[0].metadata, { status: "DRAFT" });
  assert.equal((await send(api, "/api/admin/scholarships/scholarship_1", "PATCH", { provider: "Private provider", countryIds: ["country_2"], status: "PUBLISHED" })).status, 200);
  assert.deepEqual(db.state.events[1].metadata, { changedFields: ["provider", "status", "countries"], previousStatus: "DRAFT", newStatus: "PUBLISHED" });
  assert.equal((await send(api, "/api/admin/scholarships/scholarship_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[2].metadata, { previousStatus: "PUBLISHED", newStatus: "ARCHIVED" });
  assert.doesNotMatch(JSON.stringify(db.state.events), /Private eligibility narrative|Private provider/);
});

test("invalid input, missing records and invalid relationships do not create success events", async (t) => {
  const db = createDatabase({ records: {
    country: [countryRecord()],
    university: [universityRecord({ id: "university_other", countryId: "other_country" })],
    course: [courseRecord()],
    visa: [visaRecord()],
    scholarship: [scholarshipRecord()],
  } });
  const api = await createApi(t, { db });
  assert.equal((await send(api, "/api/countries", "POST", { name: "", code: "BAD", region: "Region" })).status, 400);
  assert.equal((await send(api, "/api/admin/universities", "POST", { name: "Bad", slug: "bad", countryId: "missing" })).status, 400);
  assert.equal((await send(api, "/api/admin/universities/university_other", "PATCH", { countryId: "missing" })).status, 400);
  assert.equal((await send(api, "/api/admin/courses", "POST", { title: "Bad", slug: "bad-course", category: "Science", subject: "Physics", countryId: "country_1", universityIds: ["university_other"] })).status, 400);
  assert.equal((await send(api, "/api/admin/courses/course_1", "PATCH", { universityIds: ["university_other"] })).status, 400);
  assert.equal((await send(api, "/api/admin/visas", "POST", { name: "Bad", slug: "bad-visa", category: "Student", countryId: "missing" })).status, 400);
  assert.equal((await send(api, "/api/admin/visas/missing", "PATCH", { summary: "Missing visa" })).status, 404);
  assert.equal((await send(api, "/api/admin/scholarships", "POST", { name: "Bad", slug: "bad-scholarship", countryIds: ["missing"] })).status, 400);
  assert.equal((await send(api, "/api/admin/scholarships/scholarship_1", "PATCH", { countryIds: ["missing"] })).status, 400);
  assert.equal(db.state.events.length, 0);
});

test("every one of the 16 audited mutation types rolls back when audit insertion fails", async (t) => {
  const cases = [
    { records: { country: [countryRecord()] }, path: "/api/countries", method: "POST", body: { name: "New Country", code: "NEW", region: "Region" } },
    { records: { country: [countryRecord()] }, path: "/api/countries/country_1", method: "PATCH", body: { name: "Changed" } },
    { records: { country: [countryRecord()] }, path: "/api/countries/country_1/status", method: "PATCH", body: { status: "INACTIVE" } },
    { records: { country: [countryRecord()] }, path: "/api/countries/country_1", method: "DELETE" },
    { records: { country: [countryRecord()] }, path: "/api/admin/universities", method: "POST", body: { name: "New University", slug: "new-university", countryId: "country_1" } },
    { records: { country: [countryRecord()], university: [universityRecord()] }, path: "/api/admin/universities/university_1", method: "PATCH", body: { name: "Changed" } },
    { records: { university: [universityRecord()] }, path: "/api/admin/universities/university_1", method: "DELETE" },
    { records: { country: [countryRecord()] }, path: "/api/admin/courses", method: "POST", body: { title: "New Course", slug: "new-course", category: "Science", subject: "Physics", countryId: "country_1" } },
    { records: { country: [countryRecord()], university: [universityRecord()], course: [courseRecord()] }, path: "/api/admin/courses/course_1", method: "PATCH", body: { title: "Changed" } },
    { records: { course: [courseRecord()] }, path: "/api/admin/courses/course_1", method: "DELETE" },
    { records: { country: [countryRecord()] }, path: "/api/admin/visas", method: "POST", body: { name: "New Visa", slug: "new-visa", category: "Student", countryId: "country_1" } },
    { records: { country: [countryRecord()], visa: [visaRecord()] }, path: "/api/admin/visas/visa_1", method: "PATCH", body: { summary: "Changed" } },
    { records: { visa: [visaRecord()] }, path: "/api/admin/visas/visa_1", method: "DELETE" },
    { records: {}, path: "/api/admin/scholarships", method: "POST", body: { name: "New Scholarship", slug: "new-scholarship", isGlobal: true } },
    { records: { country: [countryRecord()], scholarship: [scholarshipRecord()] }, path: "/api/admin/scholarships/scholarship_1", method: "PATCH", body: { name: "Changed" } },
    { records: { scholarship: [scholarshipRecord()] }, path: "/api/admin/scholarships/scholarship_1", method: "DELETE" },
  ];
  for (const item of cases) {
    const db = createDatabase({ records: item.records, failAudit: true });
    const before = JSON.stringify(Object.fromEntries(Object.entries(db.state.records).map(([model, rows]) => [model, [...rows.entries()]])));
    const api = await createApi(t, { db });
    const response = await send(api, item.path, item.method, item.body, { silenceErrors: true });
    assert.equal(response.status, 500, `${item.method} ${item.path}`);
    assert.equal(db.state.events.length, 0, `${item.method} ${item.path} audit event`);
    const after = JSON.stringify(Object.fromEntries(Object.entries(db.state.records).map(([model, rows]) => [model, [...rows.entries()]])));
    assert.equal(after, before, `${item.method} ${item.path} must roll back the resource mutation`);
  }
});

test("unauthenticated, USER and AGENCY callers cannot run any of the 16 audited catalog mutations", async (t) => {
  const requests = [
    ["/api/countries", "POST", { name: "New Country", code: "NEW", region: "Region" }],
    ["/api/countries/country_1", "PATCH", { name: "Changed" }],
    ["/api/countries/country_1/status", "PATCH", { status: "INACTIVE" }],
    ["/api/countries/country_1", "DELETE"],
    ["/api/admin/universities", "POST", { name: "New University", slug: "new-university", countryId: "country_1" }],
    ["/api/admin/universities/university_1", "PATCH", { name: "Changed" }],
    ["/api/admin/universities/university_1", "DELETE"],
    ["/api/admin/courses", "POST", { title: "New Course", slug: "new-course", category: "Science", subject: "Physics", countryId: "country_1" }],
    ["/api/admin/courses/course_1", "PATCH", { title: "Changed" }],
    ["/api/admin/courses/course_1", "DELETE"],
    ["/api/admin/visas", "POST", { name: "New Visa", slug: "new-visa", category: "Student", countryId: "country_1" }],
    ["/api/admin/visas/visa_1", "PATCH", { name: "Changed" }],
    ["/api/admin/visas/visa_1", "DELETE"],
    ["/api/admin/scholarships", "POST", { name: "New Scholarship", slug: "new-scholarship", isGlobal: true }],
    ["/api/admin/scholarships/scholarship_1", "PATCH", { name: "Changed" }],
    ["/api/admin/scholarships/scholarship_1", "DELETE"],
  ];
  for (const user of [null, { id: "user_1", role: "USER" }, { id: "agency_1", role: "AGENCY" }]) {
    const forbiddenDb = createDatabase({ records: { country: [countryRecord()] } });
    const forbiddenApi = await createApi(t, { db: forbiddenDb, user });
    const expected = user ? 403 : 401;
    for (const [path, method, body] of requests) {
      assert.equal((await send(forbiddenApi, path, method, body)).status, expected, `${user?.role ?? "anonymous"} ${method} ${path}`);
    }
    assert.equal(forbiddenDb.state.transactions, 0);
    assert.equal(forbiddenDb.state.events.length, 0);
  }
});

test("catalog retries commit one success event", async (t) => {

  const db = createDatabase({ records: { country: [countryRecord()] }, serializationConflicts: 1 });
  const api = await createApi(t, { db });
  const response = await send(api, "/api/countries/country_1/status", "PATCH", { status: "INACTIVE", actorUserId: "spoofed", correlationId: "spoofed" });
  assert.equal(response.status, 200);
  assert.equal(db.state.transactions, 2);
  assert.equal(db.state.events.length, 1);
  assert.equal(db.state.events[0].actorUserId, "admin_audit_test");
  assert.equal(db.state.events[0].correlationId, response.headers.get("x-correlation-id"));
  assert.notEqual(db.state.events[0].correlationId, "spoofed");
  assert.equal(db.state.operationClients.at(-1), db.state.operationClients.at(-2));
});

test("unchanged catalog updates and repeated archive or deactivation preserve behavior with truthful audit data", async (t) => {
  const db = createDatabase({ records: { country: [countryRecord({ status: "INACTIVE" })], university: [universityRecord({ status: "ARCHIVED" })] } });
  const api = await createApi(t, { db });
  assert.equal((await send(api, "/api/countries/country_1", "PATCH", { name: "Old Country" })).status, 200);
  assert.deepEqual(db.state.events[0].metadata, { changedFields: [] });
  assert.equal((await send(api, "/api/countries/country_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[1].metadata, { previousStatus: "INACTIVE", newStatus: "INACTIVE" });
  assert.equal((await send(api, "/api/admin/universities/university_1", "PATCH", { name: "Old University" })).status, 200);
  assert.deepEqual(db.state.events[2].metadata, { changedFields: [] });
  assert.equal((await send(api, "/api/admin/universities/university_1", "DELETE")).status, 200);
  assert.deepEqual(db.state.events[3].metadata, { previousStatus: "ARCHIVED", newStatus: "ARCHIVED" });
});

test("production admin mounts retain auth guards and public visibility predicates", async () => {
  const files = ["country.routes.js", "university.routes.js", "course.routes.js", "visa.routes.js", "scholarship.routes.js"];
  const sources = Object.fromEntries(files.map((file) => [file, readFileSync(new URL(`../src/routes/${file}`, import.meta.url), "utf8")]));
  assert.match(sources["country.routes.js"], /router\.post\("\/", requireAuth, requireAdmin, countryMutationHandlers\.create\)/);
  assert.match(sources["university.routes.js"], /adminRoutes\.use\(requireAuth, requireAdmin\)/);
  assert.match(sources["course.routes.js"], /adminRoutes\.use\(requireAuth, requireAdmin\)/);
  assert.match(sources["visa.routes.js"], /adminRoutes\.use\(requireAuth, requireAdmin\)/);
  assert.match(sources["scholarship.routes.js"], /adminRoutes\.use\(requireAuth, requireAdmin\)/);
  const appSource = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(appSource, /app\.use\("\/api\/countries", countryRoutes\)/);
  assert.match(appSource, /app\.use\("\/api\/admin\/universities", adminUniversityRoutes\)/);
  assert.match(appSource, /app\.use\("\/api\/admin\/courses", adminCourseRoutes\)/);
  assert.match(appSource, /app\.use\("\/api\/admin\/visas", adminVisaRoutes\)/);
  assert.match(appSource, /app\.use\("\/api\/admin\/scholarships", adminScholarshipRoutes\)/);
  for (const file of ["university.routes.js", "course.routes.js", "visa.routes.js", "scholarship.routes.js"]) {
    assert.match(sources[file], /status: "PUBLISHED"/);
    assert.match(sources[file], /country: \{ status: "ACTIVE" \}/);
  }
});
