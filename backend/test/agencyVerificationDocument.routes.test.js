import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createAgencyVerificationDocumentRouter } from "../src/routes/agencyVerificationDocument.routes.js";

function makePdf() {
  return Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\nstartxref\n9\n%%EOF\n", "ascii");
}

async function createApi(t, { user, storedUrl, directory, dbCalls }) {
  const app = express();
  const db = {
    agency: {
      findUnique: async () => {
        dbCalls.count += 1;
        return { businessRegistrationUrl: storedUrl };
      },
    },
  };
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
  return { baseUrl: `http://127.0.0.1:${server.address().port}/api/agency/admin/agency-test/documents`, dbCalls };
}

test("document endpoint rejects unauthenticated and non-admin requests before file lookup", async (t) => {
  const unauthenticatedCalls = { count: 0 };
  const unauthenticated = await createApi(t, { user: null, storedUrl: null, dbCalls: unauthenticatedCalls });
  const unauthenticatedResponse = await fetch(`${unauthenticated.baseUrl}/businessRegistration`);
  assert.equal(unauthenticatedResponse.status, 401);
  assert.equal(unauthenticatedCalls.count, 0);

  const studentCalls = { count: 0 };
  const student = await createApi(t, {
    user: { id: "student-test", role: "USER" },
    storedUrl: null,
    dbCalls: studentCalls,
  });
  const studentResponse = await fetch(`${student.baseUrl}/businessRegistration`);
  assert.equal(studentResponse.status, 403);
  assert.equal(studentCalls.count, 0);
});

test("admin document access is allowlisted, validates file content, and disables caching", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = `${randomUUID()}.pdf`;
  const document = makePdf();
  await writeFile(path.join(directory, filename), document);
  const dbCalls = { count: 0 };
  const api = await createApi(t, {
    user: { id: "admin-test", role: "ADMIN" },
    storedUrl: `/uploads/agency-documents/${filename}`,
    directory,
    dbCalls,
  });

  const response = await fetch(`${api.baseUrl}/businessRegistration`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("cache-control"), /private.*no-store/);
  assert.equal(response.headers.get("pragma"), "no-cache");
  assert.match(response.headers.get("content-disposition"), /^inline; filename="[0-9a-f-]+\.pdf"$/i);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), document);
  assert.equal(dbCalls.count, 1);

  const unsupported = await fetch(`${api.baseUrl}/password`);
  assert.equal(unsupported.status, 400);
});

test("unsafe stored paths and missing documents return safe errors without filesystem paths", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-path-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const dbCalls = { count: 0 };
  const api = await createApi(t, {
    user: { id: "admin-test", role: "ADMIN" },
    storedUrl: "/uploads/agency-documents/../../private.pdf",
    directory,
    dbCalls,
  });

  const response = await fetch(`${api.baseUrl}/businessRegistration`);
  const body = await response.json();
  assert.equal(response.status, 404);
  assert.equal(body.message, "The verification document is unavailable.");
  assert.equal(JSON.stringify(body).includes(directory), false);
  assert.equal(JSON.stringify(body).includes("private.pdf"), false);
  assert.equal(dbCalls.count, 1);
});

test("invalid or unavailable stored content is never sent to the administrator", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "futurepath-admin-doc-invalid-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filename = `${randomUUID()}.pdf`;
  await writeFile(path.join(directory, filename), Buffer.from("not a PDF document"));
  const api = await createApi(t, {
    user: { id: "admin-test", role: "ADMIN" },
    storedUrl: `/uploads/agency-documents/${filename}`,
    directory,
    dbCalls: { count: 0 },
  });

  const response = await fetch(`${api.baseUrl}/businessRegistration`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    success: false,
    message: "The verification document is unavailable.",
  });
  assert.equal(await readFile(path.join(directory, filename)).then((buffer) => buffer.toString()), "not a PDF document");
});
