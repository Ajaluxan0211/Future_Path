import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createStudentRouter } from "../src/routes/student.routes.js";

const enquiries = [
  {
    id: "student-a-enquiry",
    userId: "student-a",
    contactName: "Student A",
    email: "student-a@example.test",
    status: "NEW",
    submittedAt: new Date("2026-12-01T10:00:00.000Z"),
    agency: { id: "agency-a", name: "Test Agency A", country: "Testland A" },
    adminNote: "private admin note",
  },
  {
    id: "student-b-enquiry",
    userId: "student-b",
    contactName: "Student B",
    email: "student-b@example.test",
    status: "IN_PROGRESS",
    submittedAt: new Date("2026-12-02T10:00:00.000Z"),
    agency: { id: "agency-b", name: "Test Agency B", country: "Testland B" },
  },
];

function applySelect(record, select) {
  return Object.fromEntries(
    Object.entries(select).flatMap(([field, selection]) => {
      if (selection === true) return [[field, record[field]]];
      if (selection?.select && record[field]) {
        return [[field, applySelect(record[field], selection.select)]];
      }
      return [];
    }),
  );
}

async function startApi(t, user) {
  const calls = [];
  const db = {
    agencyEnquiry: {
      findMany: async ({ where, select }) => {
        calls.push(where);
        return enquiries
          .filter((enquiry) => enquiry.userId === where.userId)
          .map((enquiry) => applySelect(enquiry, select));
      },
      count: async ({ where }) => enquiries.filter((enquiry) => enquiry.userId === where.userId).length,
    },
  };
  const authenticate = (req, res, next) => {
    if (!user) return res.status(401).json({ success: false });
    req.user = user;
    return next();
  };
  const app = express();
  app.use("/api/student", createStudentRouter({ db, authenticate }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return { url: `http://127.0.0.1:${server.address().port}/api/student/enquiries`, calls };
}

test("student enquiry history is scoped to the authenticated user, not query parameters", async (t) => {
  for (const user of [
    { id: "student-a", role: "USER" },
    { id: "student-b", role: "USER" },
  ]) {
    const api = await startApi(t, user);
    const response = await fetch(`${api.url}?userId=${user.id === "student-a" ? "student-b" : "student-a"}`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.pagination.total, 1);
    assert.equal(body.enquiries.length, 1);
    assert.equal(body.enquiries[0].id, `${user.id}-enquiry`);
    assert.deepEqual(api.calls, [{ userId: user.id }]);
    assert.equal(Object.hasOwn(body.enquiries[0], "userId"), false);
    assert.equal(Object.hasOwn(body.enquiries[0], "adminNote"), false);
  }
});

test("student-only enquiry history rejects admin sessions before database access", async (t) => {
  const api = await startApi(t, { id: "admin-a", role: "ADMIN" });
  const response = await fetch(api.url);
  assert.equal(response.status, 403);
  assert.deepEqual(api.calls, []);
});
