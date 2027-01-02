import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createAgencyVerificationDocumentRouter } from "../src/routes/agencyVerificationDocument.routes.js";
import { privateResponseCacheProtection } from "../src/middleware/privateResponseCache.js";
import { requestCorrelationMiddleware } from "../src/middleware/requestCorrelation.js";

function makePdf() {
  return Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\nstartxref\n9\n%%EOF\n", "ascii");
}

function createDatabase({ agency, failAudit = false, timeline = [] } = {}) {
  const state = { events: [], transactionCount: 0 };
  const db = {
    state,
    agency: {
      findUnique: async ({ where, select }) => {
        state.lookup = { where, select };
        return agency && agency.id === where.id ? { id: agency.id, [Object.keys(select).find((field) => field !== "id")]: agency[Object.keys(select).find((field) => field !== "id")] } : null;
      },
    },
    async $transaction(callback, options) {
      state.transactionCount += 1;
      assert.equal(options?.isolationLevel, "Serializable");
      const pending = [];
      const transaction = {
        auditEvent: {
          create: async ({ data }) => {
            timeline.push("audit-attempt");
            if (failAudit) throw new Error("synthetic audit failure");
            const event = { id: `event_${pending.length + 1}`, ...structuredClone(data) };
            pending.push(event);
            timeline.push("audit-persisted");
            return event;
          },
        },
      };
      const result = await callback(transaction);
      state.events.push(...pending);
      return result;
    },
  };
  return db;
}

async function createApi(t, {
  user = { id: "admin_doc_1", role: "ADMIN" },
  storedUrl = null,
  directory,
  agencyId = "agency-test",
  failAudit = false,
  timeline = [],
} = {}) {
  const app = express();
  app.use(requestCorrelationMiddleware);
  app.use(privateResponseCacheProtection);
  app.use((req, res, next) => {
    const end = res.end.bind(res);
    res.end = (chunk, ...args) => {
      if (chunk && Buffer.byteLength(chunk) > 0 && /application\/pdf|multipart\/byteranges/.test(String(res.getHeader("content-type")))) {
        timeline.push("document-body");
      }
      return end(chunk, ...args);
    };
    next();
  });
  const db = createDatabase({
    agency: { id: agencyId, businessRegistrationUrl: storedUrl },
    failAudit,
    timeline,
  });
  const authenticate = (req, res, next) => {
    if (!user) return res.status(401).json({ success: false, message: "Authentication required." });
    req.user = user;
    return next();
  };
  const authorizeAdmin = (req, res, next) => {
    if (req.user?.role !== "ADMIN") return res.status(403).json({ success: false, message: "Administrator access required." });
    return next();
  };

  app.use("/api/agency/admin/:id/documents", createAgencyVerificationDocumentRouter({
    db,
    authenticate,
    authorizeAdmin,
    documentDirectories: directory ? [directory] : [],
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return { baseUrl: `http://127.0.0.1:${server.address().port}/api/agency/admin/${agencyId}/documents`, db, timeline };
}

test("authorized document access is audited before bytes and keeps private response headers", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = `${randomUUID()}.pdf`;
  const document = makePdf();
  await writeFile(path.join(directory, filename), document);
  const timeline = [];
  const api = await createApi(t, {
    storedUrl: `/uploads/agency-documents/${filename}`,
    directory,
    timeline,
  });

  const response = await fetch(`${api.baseUrl}/businessRegistration`, { headers: { "X-Correlation-ID": "caller-supplied" } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("cache-control"), /private.*no-store/);
  assert.equal(response.headers.get("pragma"), "no-cache");
  assert.equal(response.headers.get("expires"), "0");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.match(response.headers.get("content-disposition"), /^inline; filename="[0-9a-f-]+\.pdf"$/i);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), document);

  const event = api.db.state.events[0];
  assert.equal(event.actorUserId, "admin_doc_1");
  assert.equal(event.action, "agency.document.read");
  assert.equal(event.resourceType, "AGENCY_DOCUMENT");
  assert.equal(event.resourceId, "agency-test");
  assert.deepEqual(event.metadata, { documentType: "businessRegistration" });
  assert.equal(event.correlationId, response.headers.get("x-correlation-id"));
  assert.notEqual(event.correlationId, "caller-supplied");
  assert.deepEqual(timeline, ["audit-attempt", "audit-persisted", "document-body"]);
  assert.doesNotMatch(JSON.stringify(event), new RegExp(`${filename}|${directory.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|PDF-1.4`));
  assert.deepEqual(api.db.state.lookup.select, { id: true, businessRegistrationUrl: true });
});

test("unauthenticated USER and AGENCY requests are rejected before database lookup", async (t) => {
  for (const [user, expected] of [
    [null, 401],
    [{ id: "student_1", role: "USER" }, 403],
    [{ id: "agency_1", role: "AGENCY" }, 403],
  ]) {
    const api = await createApi(t, { user, storedUrl: "/uploads/agency-documents/not-used.pdf" });
    assert.equal((await fetch(`${api.baseUrl}/businessRegistration`)).status, expected);
    assert.equal(api.db.state.transactionCount, 0);
    assert.equal(api.db.state.lookup, undefined);
    assert.equal(api.db.state.events.length, 0);
  }
});

test("invalid type or agency ID, missing agency, and missing document create no access event", async (t) => {
  const api = await createApi(t, { storedUrl: null });
  assert.equal((await fetch(`${api.baseUrl}/unsupported`)).status, 400);
  assert.equal(api.db.state.lookup, undefined);
  assert.equal((await fetch(`${api.baseUrl.replace("agency-test", "bad%2Fid")}/businessRegistration`)).status, 400);
  assert.equal((await fetch(`${api.baseUrl.replace("agency-test", "missing")}/businessRegistration`)).status, 404);
  assert.equal((await fetch(`${api.baseUrl}/businessRegistration`)).status, 404);
  assert.equal(api.db.state.events.length, 0);
});

test("unsafe paths, missing files and invalid content do not create success events", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-path-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const missingApi = await createApi(t, {
    storedUrl: "/uploads/agency-documents/../../private.pdf",
    directory,
  });
  const unsafe = await fetch(`${missingApi.baseUrl}/businessRegistration`);
  assert.equal(unsafe.status, 404);
  assert.equal(JSON.stringify(await unsafe.json()).includes(directory), false);
  assert.equal(missingApi.db.state.events.length, 0);

  const filename = `${randomUUID()}.pdf`;
  await writeFile(path.join(directory, filename), Buffer.from("not a PDF document"));
  const invalidApi = await createApi(t, {
    storedUrl: `/uploads/agency-documents/${filename}`,
    directory,
  });
  assert.equal((await fetch(`${invalidApi.baseUrl}/businessRegistration`)).status, 404);
  assert.equal(invalidApi.db.state.events.length, 0);
  assert.equal(await readFile(path.join(directory, filename)).then((buffer) => buffer.toString()), "not a PDF document");
});

test("private document symlinks are rejected", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-symlink-root-"));
  const outside = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-symlink-outside-"));
  t.after(async () => {
    await rm(directory, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });
  const filename = `${randomUUID()}.pdf`;
  const outsideFile = path.join(outside, filename);
  await writeFile(outsideFile, makePdf());
  try {
    await symlink(outsideFile, path.join(directory, filename), "file");
  } catch (error) {
    if (["EPERM", "EACCES", "ENOTSUP"].includes(error?.code)) {
      t.skip("the local Windows environment does not permit creating a synthetic symlink");
      return;
    }
    throw error;
  }

  const api = await createApi(t, {
    storedUrl: `/uploads/agency-documents/${filename}`,
    directory,
  });
  const response = await fetch(`${api.baseUrl}/businessRegistration`);
  assert.equal(response.status, 404);
  assert.equal(api.db.state.events.length, 0);
});

test("audit insertion failure fails closed before document headers or content are released", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-audit-fail-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = `${randomUUID()}.pdf`;
  await writeFile(path.join(directory, filename), makePdf());
  const timeline = [];
  const api = await createApi(t, {
    storedUrl: `/uploads/agency-documents/${filename}`,
    directory,
    failAudit: true,
    timeline,
  });
  const response = await fetch(`${api.baseUrl}/businessRegistration`);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "Could not retrieve the verification document.",
  });
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.deepEqual(timeline, ["audit-attempt"]);
  assert.equal(api.db.state.events.length, 0);
});

test("repeated accesses create separate events; HEAD and single or multiple ranges retain content semantics", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-methods-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = `${randomUUID()}.pdf`;
  const document = makePdf();
  await writeFile(path.join(directory, filename), document);
  const api = await createApi(t, { storedUrl: `/uploads/agency-documents/${filename}`, directory });

  const head = await fetch(`${api.baseUrl}/businessRegistration`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), String(document.length));
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  assert.equal(api.db.state.events.length, 1);

  const range = await fetch(`${api.baseUrl}/businessRegistration`, { headers: { Range: "bytes=0-4" } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("content-range"), `bytes 0-4/${document.length}`);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), document.subarray(0, 5));

  const multiple = await fetch(`${api.baseUrl}/businessRegistration`, { headers: { Range: "bytes=0-4,10-14" } });
  assert.equal(multiple.status, 206);
  assert.match(multiple.headers.get("content-type"), /^multipart\/byteranges; boundary=/);
  const multipartBody = Buffer.from(await multiple.arrayBuffer()).toString("latin1");
  assert.match(multipartBody, /Content-Range: bytes 0-4\//);
  assert.match(multipartBody, /Content-Range: bytes 10-14\//);

  const conditional = await fetch(`${api.baseUrl}/businessRegistration`, {
    headers: { "If-None-Match": '"old-etag"', "If-Modified-Since": "Wed, 21 Oct 2015 07:28:00 GMT" },
  });
  assert.equal(conditional.status, 200);
  assert.deepEqual(Buffer.from(await conditional.arrayBuffer()), document);
  assert.equal(api.db.state.events.length, 4);
  assert.deepEqual(api.db.state.events.map((event) => event.action), Array(4).fill("agency.document.read"));
});

test("unsatisfiable ranges return 416 without a successful access event", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-unsat-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = `${randomUUID()}.pdf`;
  await writeFile(path.join(directory, filename), makePdf());
  const api = await createApi(t, { storedUrl: `/uploads/agency-documents/${filename}`, directory });
  const response = await fetch(`${api.baseUrl}/businessRegistration`, { headers: { Range: "bytes=99999-100000" } });
  assert.equal(response.status, 416);
  assert.equal(response.headers.get("content-range"), `bytes */${makePdf().length}`);
  assert.equal((await response.arrayBuffer()).byteLength, 0);
  assert.equal(api.db.state.events.length, 0);
});
