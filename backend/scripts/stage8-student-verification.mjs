import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const API_ORIGIN = "http://localhost:5000";
const FRONTEND_ORIGIN = "http://localhost:5173";
const EXPECTED_DATABASE = "futurepath_stage4_test";
const TEST_AGENCY_ID = "cmxr3o4zm0007mjfw8whp9b7m";
const TEST_EMAILS = {
  a: "stage88-student-a@example.test",
  b: "stage88-student-b@example.test",
};
const STUDENT_NAMES = {
  a: "STAGE 8.8 TEST ONLY Student A",
  b: "STAGE 8.8 TEST ONLY Student B",
};
const UPDATED_NAMES = {
  a: "STAGE 8.8 TEST ONLY Student A Updated",
  b: "STAGE 8.8 TEST ONLY Student B Updated",
};
const ENQUIRY_SUBJECTS = {
  a: "STAGE 8.8 TEST ONLY - Student A ownership check",
  b: "STAGE 8.8 TEST ONLY - Student B ownership check",
};
const ENQUIRY_STATUSES = new Set([
  "NEW",
  "IN_PROGRESS",
  "RESPONDED",
  "CLOSED",
  "SPAM",
]);
const ALLOWED_RESULT_STATUSES = new Set([
  "PASS",
  "FAIL",
  "BLOCKED",
  "NOT TESTED",
]);

const TEST_PLAN = [
  "Local process DATABASE_URL preflight",
  "SELECT current_database() identity check",
  "Owner confirmation of running API database",
  "Local backend HTTP connectivity",
  "Trusted frontend Origin CORS response",
  "Untrusted Origin CORS response",
  "Unauthenticated GET /api/auth/me",
  "Unauthenticated student enquiry request",
  "Unauthenticated admin endpoint request",
  "Unauthenticated agency endpoint request",
  "Forged cookie rejected",
  "Missing-Origin anonymous mutation rejected",
  "Untrusted-Origin anonymous mutation rejected",
  "Invalid registration rejected",
  "Student A account reuse or registration",
  "Student B account reuse or registration",
  "Server-controlled USER role assignment",
  "Duplicate registration rejected",
  "Invalid student login rejected",
  "Student A session and GET /api/auth/me",
  "Student B session and GET /api/auth/me",
  "Unauthenticated profile update rejected",
  "Student access to admin endpoint rejected A",
  "Student access to admin endpoint rejected B",
  "Student access to agency endpoint rejected A",
  "Student access to agency endpoint rejected B",
  "Untrusted-Origin cookie profile mutation rejected",
  "Missing-Origin cookie profile mutation rejected",
  "Invalid profile names rejected A",
  "Invalid profile names rejected (length) A",
  "Invalid profile names rejected B",
  "Invalid profile names rejected (length) B",
  "Protected profile fields and user IDs rejected A",
  "Protected profile fields and user IDs rejected B",
  "Student A profile name update",
  "Student B profile name update",
  "Updated names returned by authenticated session A",
  "Updated names returned by authenticated session B",
  "Approved test agency verified",
  "Student A enquiry listing and pagination",
  "Student B enquiry listing and pagination",
  "Invalid enquiry pagination rejected",
  "Student A test enquiry created or reused",
  "Student B test enquiry created or reused",
  "Submitted user IDs do not override enquiry ownership",
  "Student A POST owner derived from session",
  "Student B POST owner derived from session",
  "Student A list ignores supplied userId",
  "Student B list ignores supplied userId",
  "Student A cannot read Student B enquiry",
  "Student B cannot read Student A enquiry",
  "Student B logout succeeds",
  "Student B private request rejected after logout",
  "Student A session isolated from Student B logout",
  "Student A logout succeeds",
  "Student A private request rejected after logout",
  "Browser navigation and responsive rendering",
  "Admin and agency credential-based runtime checks",
];

const results = new Map();
const fixtureRecords = [];
let prismaClient;
let studentRoleProbePassed = false;

class VerificationStop extends Error {
  constructor(status, label, detail) {
    super(detail);
    this.status = status;
    this.label = label;
    this.detail = detail;
  }
}

function record(status, label, detail = "") {
  if (!ALLOWED_RESULT_STATUSES.has(status)) {
    throw new Error("Invalid internal result status.");
  }
  results.set(label, { status, label, detail });
}

function stop(status, label, detail) {
  throw new VerificationStop(status, label, detail);
}

function assertCheck(condition, label, detail) {
  if (!condition) stop("FAIL", label, detail);
  record("PASS", label, detail);
}

function expectStatus(label, response, expectedStatus) {
  if (response.status === 429) {
    stop("BLOCKED", label, "The API rate limit was reached; no retry was attempted.");
  }
  if (response.status !== expectedStatus) {
    stop("FAIL", label, "Expected HTTP " + expectedStatus + "; received HTTP " + response.status + ".");
  }
  record("PASS", label, "HTTP " + expectedStatus + ".");
  return response.data;
}

function parseDatabaseUrlWithoutDisplayingIt() {
  const rawDatabaseUrl = process.env.DATABASE_URL;
  if (!rawDatabaseUrl) {
    stop(
      "BLOCKED",
      "Local process DATABASE_URL preflight",
      "DATABASE_URL is not present in this process. The script does not load .env files."
    );
  }

  let parsed;
  try {
    parsed = new URL(rawDatabaseUrl);
  } catch {
    stop("BLOCKED", "Local process DATABASE_URL preflight", "DATABASE_URL is not a valid PostgreSQL URL.");
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const isPostgres = parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";

  if (!isPostgres || !localHosts.has(parsed.hostname.toLowerCase())) {
    stop(
      "BLOCKED",
      "Local process DATABASE_URL preflight",
      "The database host or protocol is not an approved local PostgreSQL target."
    );
  }
  if (databaseName !== EXPECTED_DATABASE) {
    stop(
      "BLOCKED",
      "Local process DATABASE_URL preflight",
      "The configured database name is not futurepath_stage4_test; no database connection was opened."
    );
  }

  record("PASS", "Local process DATABASE_URL preflight", "Local PostgreSQL URL targets futurepath_stage4_test.");
}

async function verifyDatabaseIdentity() {
  parseDatabaseUrlWithoutDisplayingIt();

  try {
    const module = await import("../src/lib/prisma.js");
    prismaClient = module.default;
    const rows = await prismaClient.$queryRawUnsafe(
      "SELECT current_database() AS database_name"
    );
    const actualDatabase = Array.isArray(rows) ? rows[0]?.database_name : undefined;

    if (actualDatabase !== EXPECTED_DATABASE) {
      stop(
        "BLOCKED",
        "SELECT current_database() identity check",
        "The connected database is not futurepath_stage4_test; no API requests were made."
      );
    }

    record("PASS", "SELECT current_database() identity check", "Verified futurepath_stage4_test.");
  } catch (error) {
    if (error instanceof VerificationStop) throw error;
    stop(
      "BLOCKED",
      "SELECT current_database() identity check",
      "The test database identity query failed; no API requests or writes were made."
    );
  } finally {
    if (prismaClient) {
      try {
        await prismaClient.$disconnect();
      } catch {
        // Do not expose connection details.
      }
      prismaClient = undefined;
    }
  }
}

async function requireRunningApiConfirmation() {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question(
      "Confirm the running backend was started with this same process-level DATABASE_URL. Type API USES VERIFIED futurepath_stage4_test: "
    );
    if (answer.trim() !== "API USES VERIFIED futurepath_stage4_test") {
      stop(
        "BLOCKED",
        "Owner confirmation of running API database",
        "The running API database target was not confirmed; no API requests or writes were made."
      );
    }
    record(
      "PASS",
      "Owner confirmation of running API database",
      "Operator confirmed the running backend uses the verified test database."
    );
  } finally {
    prompt.close();
  }
}

function applySessionCookie(response, session) {
  if (!session) return;

  const cookieHeaders =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter(Boolean);

  for (const cookieHeader of cookieHeaders) {
    const firstPair = cookieHeader.split(";", 1)[0];
    const separator = firstPair.indexOf("=");
    if (separator < 0 || firstPair.slice(0, separator).trim().toLowerCase() !== "token") {
      continue;
    }
    const value = firstPair.slice(separator + 1);
    session.token = value || null;
  }
}

async function backendRequest(path, options = {}) {
  const {
    method = "GET",
    session = null,
    body,
    origin = FRONTEND_ORIGIN,
    label = "Local backend HTTP request",
  } = options;

  if (typeof fetch !== "function") {
    stop("BLOCKED", label, "This Node.js runtime does not provide native fetch.");
  }

  let url;
  try {
    url = new URL(path, API_ORIGIN);
  } catch {
    stop("BLOCKED", label, "The request URL could not be constructed.");
  }
  if (url.origin !== API_ORIGIN || !url.pathname.startsWith("/")) {
    stop("BLOCKED", label, "Requests are restricted to the configured local backend.");
  }

  const headers = new Headers({ Accept: "application/json" });
  if (origin) headers.set("Origin", origin);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (session?.token) headers.set("Cookie", "token=" + session.token);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "include",
      redirect: "manual",
      signal: controller.signal,
    });
    applySessionCookie(response, session);

    let data = null;
    const responseText = await response.text();
    if (responseText) {
      try {
        data = JSON.parse(responseText);
      } catch {
        data = null;
      }
    }

    return { status: response.status, headers: response.headers, data };
  } catch {
    stop(
      "BLOCKED",
      label,
      "The local backend request failed or timed out. No request was sent to another host."
    );
  } finally {
    clearTimeout(timeout);
  }
}

function requireApiObject(label, data, key, type) {
  const valid =
    data &&
    data.success === true &&
    (type === "array" ? Array.isArray(data[key]) : Boolean(data[key]) && typeof data[key] === "object");
  assertCheck(valid, label, "The expected API response structure was returned.");
}

function validatePagination(label, pagination, requestedPage, requestedPageSize) {
  const valid =
    pagination &&
    pagination.page === requestedPage &&
    pagination.pageSize === requestedPageSize &&
    Number.isInteger(pagination.total) &&
    pagination.total >= 0 &&
    Number.isInteger(pagination.totalPages) &&
    pagination.totalPages === Math.ceil(pagination.total / requestedPageSize);
  assertCheck(valid, label, "Pagination fields match page, pageSize, total, and totalPages.");
}

async function verifyApprovedTestAgency() {
  const agenciesResponse = await backendRequest("/api/agency/public", {
    label: "Approved test agency verified",
  });
  const agenciesData = expectStatus("Approved test agency verified", agenciesResponse, 200);
  requireApiObject("Approved test agency response structure", agenciesData, "agencies", "array");
  const approvedTestAgency = agenciesData.agencies.find(
    (agency) => agency?.id === TEST_AGENCY_ID && agency?.verificationStatus === "APPROVED"
  );
  assertCheck(
    Boolean(approvedTestAgency),
    "Approved test agency verified",
    "The previously identified test agency is currently visible with APPROVED status."
  );
}

function reservedPasswords() {
  const passwordA = process.env.STAGE8_TEST_STUDENT_A_PASSWORD;
  const passwordB = process.env.STAGE8_TEST_STUDENT_B_PASSWORD;
  if (
    typeof passwordA !== "string" ||
    passwordA.length < 8 ||
    typeof passwordB !== "string" ||
    passwordB.length < 8
  ) {
    stop(
      "BLOCKED",
      "Student test credentials",
      "Provide both dedicated test passwords through the secure PowerShell command; each must meet the backend's 8-character minimum."
    );
  }
  return { a: passwordA, b: passwordB };
}

function accountBody(key, password, includeRoleProbe) {
  const nameParts = STUDENT_NAMES[key].split(" ");
  return {
    firstName: nameParts.slice(0, -1).join(" "),
    lastName: nameParts.at(-1),
    email: TEST_EMAILS[key],
    password,
    confirmPassword: password,
    ...(includeRoleProbe ? { role: "ADMIN" } : {}),
  };
}

function isTestOnlyName(value) {
  return typeof value === "string" && value.toUpperCase().includes("TEST ONLY");
}

async function loginSession(key, password, session) {
  const response = await backendRequest("/api/auth/login", {
    method: "POST",
    session,
    body: {
      email: TEST_EMAILS[key],
      password,
      role: "student",
    },
    label: "Student " + key.toUpperCase() + " login",
  });
  return response;
}

async function ensureStudent(key, password) {
  const label = "Student " + key.toUpperCase();
  const session = { token: null };
  const firstLogin = await loginSession(key, password, session);

  let account;
  let action;
  if (firstLogin.status === 200) {
    if (
      firstLogin.data?.success !== true ||
      firstLogin.data?.user?.role !== "USER" ||
      firstLogin.data?.user?.email !== TEST_EMAILS[key] ||
      typeof firstLogin.data?.user?.id !== "string"
    ) {
      stop("FAIL", label + " account reuse or registration", "The authenticated account did not match the dedicated USER fixture.");
    }
    account = firstLogin.data.user;
    action = "REUSED";
    if (!isTestOnlyName(account.name)) {
      stop(
        "BLOCKED",
        label + " account reuse or registration",
        "The reserved test address authenticated an account without a TEST ONLY name; it was not modified."
      );
    }
  } else if (firstLogin.status === 401) {
    const registration = await backendRequest("/api/auth/register", {
      method: "POST",
      session,
      body: accountBody(key, password, true),
      label: label + " registration",
    });

    if (registration.status === 409) {
      stop(
        "BLOCKED",
        label + " account reuse or registration",
        "The reserved address already exists but the supplied test credential did not authenticate; no account was changed."
      );
    }
    const registered = expectStatus(label + " account reuse or registration", registration, 201);
    if (
      registered?.success !== true ||
      registered?.user?.role !== "USER" ||
      registered?.user?.email !== TEST_EMAILS[key] ||
      typeof registered?.user?.id !== "string" ||
      !isTestOnlyName(registered?.user?.name)
    ) {
      stop("FAIL", label + " account reuse or registration", "Registration did not return the expected TEST ONLY USER account.");
    }
    account = registered.user;
    action = "CREATED";
    fixtureRecords.push({ type: label + " student", action, id: account.id, status: account.role });

    if (!studentRoleProbePassed) {
      studentRoleProbePassed = true;
      record(
        "PASS",
        "Server-controlled USER role assignment",
        "Registration included a client-supplied ADMIN role, but the server created a USER account."
      );
    }

    const secondLogin = await loginSession(key, password, session);
    const loginData = expectStatus(label + " login after registration", secondLogin, 200);
    if (
      loginData?.success !== true ||
      loginData?.user?.id !== account.id ||
      loginData?.user?.role !== "USER"
    ) {
      stop("FAIL", label + " account reuse or registration", "The new USER account could not establish its own session.");
    }
  } else if (firstLogin.status === 429) {
    stop("BLOCKED", label + " account reuse or registration", "Login rate limit reached; no retry was attempted.");
  } else {
    stop("FAIL", label + " account reuse or registration", "Unexpected HTTP " + firstLogin.status + " during account verification.");
  }

  if (action === "REUSED") {
    fixtureRecords.push({ type: label + " student", action, id: account.id, status: account.role });
  }

  if (!session.token) {
    stop("FAIL", label + " account reuse or registration", "Login succeeded without an HttpOnly token cookie.");
  }
  record(
    "PASS",
    label + " account reuse or registration",
    action === "CREATED" ? "Created a dedicated TEST ONLY USER account." : "Reused an authenticated dedicated TEST ONLY USER account."
  );

  const me = await backendRequest("/api/auth/me", {
    session,
    label: label + " GET /api/auth/me",
  });
  const current = expectStatus(label + " session and GET /api/auth/me", me, 200);
  if (
    current?.success !== true ||
    current?.user?.id !== account.id ||
    current?.user?.role !== "USER" ||
    current?.user?.email !== TEST_EMAILS[key]
  ) {
    stop("FAIL", label + " session and GET /api/auth/me", "The authenticated session returned an unexpected account.");
  }

  return {
    key,
    id: account.id,
    email: TEST_EMAILS[key],
    session,
    name: current.user.name,
    action,
  };
}

async function validateHistoryResponse(label, response, page, pageSize) {
  const data = expectStatus(label, response, 200);
  requireApiObject(label + " response structure", data, "enquiries", "array");
  validatePagination(label + " pagination metadata", data.pagination, page, pageSize);
  if (data.enquiries.length > pageSize) {
    stop("FAIL", label + " pagination metadata", "The API returned more rows than the requested page size.");
  }
  return data;
}

async function readStudentHistory(student, otherStudent, pageSize = 100) {
  const label = "Student " + student.key.toUpperCase() + " enquiry listing";
  const page = 1;
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    userId: otherStudent.id,
  });
  const firstResponse = await backendRequest(
    "/api/student/enquiries?" + query.toString(),
    { session: student.session, label }
  );
  const first = await validateHistoryResponse(label, firstResponse, page, pageSize);
  if (first.pagination.totalPages > 100) {
    stop("BLOCKED", label, "History exceeds the script's safe 100-page inspection limit; no enquiry was submitted.");
  }
  const enquiries = [...first.enquiries];

  for (let currentPage = 2; currentPage <= first.pagination.totalPages; currentPage += 1) {
    const pageQuery = new URLSearchParams({
      page: String(currentPage),
      pageSize: String(pageSize),
      userId: otherStudent.id,
    });
    const pageResponse = await backendRequest(
      "/api/student/enquiries?" + pageQuery.toString(),
      { session: student.session, label: label + " page " + currentPage }
    );
    const pageData = await validateHistoryResponse(
      label + " page " + currentPage,
      pageResponse,
      currentPage,
      pageSize
    );
    enquiries.push(...pageData.enquiries);
  }

  return { enquiries, pagination: first.pagination };
}

function isValidDate(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

async function findOrCreateTestEnquiry(student, otherStudent, agencyId) {
  const key = student.key;
  const label = "Student " + key.toUpperCase() + " test enquiry created or reused";
  const subject = ENQUIRY_SUBJECTS[key];
  const initialHistory = await readStudentHistory(student, otherStudent);
  const matchingSubjects = initialHistory.enquiries.filter((item) => item.subject === subject);

  if (matchingSubjects.length > 1) {
    stop("BLOCKED", label, "More than one matching fixture exists; no new enquiry was submitted.");
  }

  if (matchingSubjects.length === 1) {
    const existing = matchingSubjects[0];
    if (
      existing.agency?.id !== agencyId ||
      !String(existing.message || "").includes("STAGE 8.8 TEST ONLY") ||
      !ENQUIRY_STATUSES.has(existing.status) ||
      !isValidDate(existing.submittedAt)
    ) {
      stop("BLOCKED", label, "A matching subject has conflicting fixture identity or relationship; it was not changed.");
    }
    fixtureRecords.push({
      type: "Student " + key.toUpperCase() + " enquiry",
      action: "REUSED",
      id: existing.id,
      status: existing.status,
      submittedAt: existing.submittedAt,
    });
    record("PASS", label, "Reused the matching TEST ONLY enquiry, status " + existing.status + ".");
    return { id: existing.id, status: existing.status, submittedAt: existing.submittedAt, action: "REUSED" };
  }

  const message =
    "STAGE 8.8 TEST ONLY. Synthetic enquiry for ownership verification; no response or contact is requested.";
  const requestBody = {
    contactName: UPDATED_NAMES[key],
    email: student.email,
    subject,
    message,
    userId: otherStudent.id,
    status: "CLOSED",
  };
  const response = await backendRequest(
    "/api/agencies/" + encodeURIComponent(agencyId) + "/enquiries",
    {
      method: "POST",
      session: student.session,
      body: requestBody,
      label: label + " POST",
    }
  );
  const data = expectStatus(label, response, 201);
  const enquiry = data?.enquiry;
  if (
    data?.success !== true ||
    typeof enquiry?.id !== "string" ||
    enquiry.status !== "NEW" ||
    !isValidDate(enquiry.submittedAt)
  ) {
    stop("FAIL", label, "The API did not return the expected new enquiry status and submission date.");
  }

  fixtureRecords.push({
    type: "Student " + key.toUpperCase() + " enquiry",
    action: "CREATED",
    id: enquiry.id,
    status: enquiry.status,
    submittedAt: enquiry.submittedAt,
  });
  return {
    id: enquiry.id,
    status: enquiry.status,
    submittedAt: enquiry.submittedAt,
    action: "CREATED",
  };
}

async function main() {
  await verifyDatabaseIdentity();
  await requireRunningApiConfirmation();

  const root = await backendRequest("/", {
    origin: null,
    label: "Local backend HTTP connectivity",
  });
  expectStatus("Local backend HTTP connectivity", root, 200);

  const trustedCors = await backendRequest("/", {
    origin: FRONTEND_ORIGIN,
    label: "Trusted frontend Origin CORS response",
  });
  expectStatus("Trusted frontend Origin CORS response", trustedCors, 200);
  assertCheck(
    trustedCors.headers.get("access-control-allow-origin") === FRONTEND_ORIGIN &&
      trustedCors.headers.get("access-control-allow-credentials") === "true",
    "Trusted frontend Origin CORS response",
    "The configured local frontend Origin is allowed with credentials."
  );

  const untrustedCors = await backendRequest("/", {
    origin: "https://stage8.invalid.test",
    label: "Untrusted Origin CORS response",
  });
  expectStatus("Untrusted Origin CORS response", untrustedCors, 200);
  assertCheck(
    !untrustedCors.headers.get("access-control-allow-origin"),
    "Untrusted Origin CORS response",
    "The backend did not grant CORS access to an untrusted Origin."
  );

  const unauthenticatedChecks = [
    ["/api/auth/me", "Unauthenticated GET /api/auth/me"],
    ["/api/student/enquiries?page=1&pageSize=2", "Unauthenticated student enquiry request"],
    ["/api/admin/dashboard/summary?period=30", "Unauthenticated admin endpoint request"],
    ["/api/agency/mine", "Unauthenticated agency endpoint request"],
  ];
  for (const [path, label] of unauthenticatedChecks) {
    const response = await backendRequest(path, { session: null, label });
    expectStatus(label, response, 401);
  }

  const forged = await backendRequest("/api/auth/me", {
    session: { token: "stage8-forged-token.invalid" },
    label: "Forged cookie rejected",
  });
  expectStatus("Forged cookie rejected", forged, 401);

  const missingOriginLogout = await backendRequest("/api/auth/logout", {
    method: "POST",
    origin: null,
    label: "Missing-Origin anonymous mutation rejected",
  });
  expectStatus("Missing-Origin anonymous mutation rejected", missingOriginLogout, 403);

  const untrustedOriginLogout = await backendRequest("/api/auth/logout", {
    method: "POST",
    origin: "https://stage8.invalid.test",
    label: "Untrusted-Origin anonymous mutation rejected",
  });
  expectStatus("Untrusted-Origin anonymous mutation rejected", untrustedOriginLogout, 403);

  const invalidRegistration = await backendRequest("/api/auth/register", {
    method: "POST",
    body: {
      firstName: "",
      lastName: "",
      email: "not-an-email",
      password: "x",
      confirmPassword: "x",
      role: "ADMIN",
    },
    label: "Invalid registration rejected",
  });
  expectStatus("Invalid registration rejected", invalidRegistration, 400);

  await verifyApprovedTestAgency();
  const passwords = reservedPasswords();
  const studentA = await ensureStudent("a", passwords.a);
  const studentB = await ensureStudent("b", passwords.b);

  if (!studentRoleProbePassed) {
    record(
      "NOT TESTED",
      "Server-controlled USER role assignment",
      "Both dedicated accounts already existed, so no new registration role probe was performed."
    );
  }

  const duplicate = await backendRequest("/api/auth/register", {
    method: "POST",
    body: accountBody("a", passwords.a, true),
    label: "Duplicate registration rejected",
  });
  expectStatus("Duplicate registration rejected", duplicate, 409);

  const invalidLogin = await backendRequest("/api/auth/login", {
    method: "POST",
    body: {
      email: TEST_EMAILS.a,
      password: passwords.a + "|invalid-probe",
      role: "student",
    },
    label: "Invalid student login rejected",
  });
  expectStatus("Invalid student login rejected", invalidLogin, 401);

  for (const student of [studentA, studentB]) {
    const repeatMe = await backendRequest("/api/auth/me", {
      session: student.session,
      label: "Student " + student.key.toUpperCase() + " session and GET /api/auth/me",
    });
    const data = expectStatus(
      "Student " + student.key.toUpperCase() + " session and GET /api/auth/me",
      repeatMe,
      200
    );
    if (data?.user?.id !== student.id || data?.user?.role !== "USER") {
      stop("FAIL", "Student " + student.key.toUpperCase() + " session and GET /api/auth/me", "The session did not persist for the same USER account.");
    }
  }

  for (const [student, label] of [
    [studentA, "Student access to admin endpoint rejected"],
    [studentB, "Student access to admin endpoint rejected"],
  ]) {
    const adminLabel = "Student access to admin endpoint rejected " + student.key.toUpperCase();
    const adminResponse = await backendRequest("/api/admin/dashboard/summary?period=30", {
      session: student.session,
      label: adminLabel,
    });
    expectStatus(adminLabel, adminResponse, 403);

    const agencyLabel = "Student access to agency endpoint rejected " + student.key.toUpperCase();
    const agencyResponse = await backendRequest("/api/agency/mine", {
      session: student.session,
      label: agencyLabel,
    });
    expectStatus(agencyLabel, agencyResponse, 403);
  }

  const unauthenticatedProfile = await backendRequest("/api/auth/me", {
    method: "PATCH",
    body: { name: "STAGE 8.8 TEST ONLY Unauthenticated Attempt" },
    session: null,
    label: "Unauthenticated profile update rejected",
  });
  expectStatus("Unauthenticated profile update rejected", unauthenticatedProfile, 401);

  const untrustedProfile = await backendRequest("/api/auth/me", {
    method: "PATCH",
    session: studentA.session,
    origin: "https://stage8.invalid.test",
    body: { name: "STAGE 8.8 TEST ONLY Untrusted Origin Attempt" },
    label: "Untrusted-Origin cookie profile mutation rejected",
  });
  expectStatus("Untrusted-Origin cookie profile mutation rejected", untrustedProfile, 403);

  const missingOriginProfile = await backendRequest("/api/auth/me", {
    method: "PATCH",
    session: studentA.session,
    origin: null,
    body: { name: "STAGE 8.8 TEST ONLY Missing Origin Attempt" },
    label: "Missing-Origin cookie profile mutation rejected",
  });
  expectStatus("Missing-Origin cookie profile mutation rejected", missingOriginProfile, 403);

  for (const student of [studentA, studentB]) {
    const blankName = await backendRequest("/api/auth/me", {
      method: "PATCH",
      session: student.session,
      body: { name: "   " },
      label: "Invalid profile names rejected",
    });
    expectStatus("Invalid profile names rejected " + student.key.toUpperCase(), blankName, 400);

    const longName = await backendRequest("/api/auth/me", {
      method: "PATCH",
      session: student.session,
      body: { name: "N".repeat(121) },
      label: "Invalid profile names rejected",
    });
    expectStatus("Invalid profile names rejected (length) " + student.key.toUpperCase(), longName, 400);

    const protectedFields = await backendRequest("/api/auth/me", {
      method: "PATCH",
      session: student.session,
      body: {
        name: UPDATED_NAMES[student.key],
        role: "ADMIN",
        id: student.key === "a" ? studentB.id : studentA.id,
        email: student.key === "a" ? TEST_EMAILS.b : TEST_EMAILS.a,
      },
      label: "Protected profile fields and user IDs rejected",
    });
    expectStatus("Protected profile fields and user IDs rejected " + student.key.toUpperCase(), protectedFields, 400);
  }

  for (const student of [studentA, studentB]) {
    const update = await backendRequest("/api/auth/me", {
      method: "PATCH",
      session: student.session,
      body: { name: UPDATED_NAMES[student.key] },
      label: "Student " + student.key.toUpperCase() + " profile name update",
    });
    const data = expectStatus("Student " + student.key.toUpperCase() + " profile name update", update, 200);
    if (
      data?.success !== true ||
      data?.user?.id !== student.id ||
      data?.user?.role !== "USER" ||
      data?.user?.name !== UPDATED_NAMES[student.key]
    ) {
      stop("FAIL", "Student " + student.key.toUpperCase() + " profile name update", "The API returned an unexpected profile response.");
    }
    student.name = UPDATED_NAMES[student.key];
    const accountRecord = fixtureRecords.find(
      (fixture) => fixture.type === "Student " + student.key.toUpperCase() + " student" && fixture.id === student.id
    );
    if (accountRecord) accountRecord.modifiedFields = "name";
  }

  for (const student of [studentA, studentB]) {
    const updatedNameLabel = "Updated names returned by authenticated session " + student.key.toUpperCase();
    const me = await backendRequest("/api/auth/me", {
      session: student.session,
      label: updatedNameLabel,
    });
    const data = expectStatus(updatedNameLabel, me, 200);
    if (data?.user?.id !== student.id || data?.user?.name !== UPDATED_NAMES[student.key]) {
      stop("FAIL", updatedNameLabel, "The updated test name was not reflected in the current session.");
    }
  }

  const invalidPagination = await backendRequest("/api/student/enquiries?page=0&pageSize=2", {
    session: studentA.session,
    label: "Invalid enquiry pagination rejected",
  });
  expectStatus("Invalid enquiry pagination rejected", invalidPagination, 400);

  const enquiryA = await findOrCreateTestEnquiry(studentA, studentB, TEST_AGENCY_ID);
  const enquiryB = await findOrCreateTestEnquiry(studentB, studentA, TEST_AGENCY_ID);

  for (const [student, other, ownEnquiry, otherEnquiry] of [
    [studentA, studentB, enquiryA, enquiryB],
    [studentB, studentA, enquiryB, enquiryA],
  ]) {
    const label = "Student " + student.key.toUpperCase() + " enquiry listing and pagination";
    const history = await readStudentHistory(student, other);
    const ownRecord = history.enquiries.find((item) => item.id === ownEnquiry.id);
    const otherRecord = history.enquiries.find((item) => item.id === otherEnquiry.id);

    assertCheck(
      Boolean(ownRecord) && !otherRecord,
      "Student " + student.key.toUpperCase() + " cannot read Student " + other.key.toUpperCase() + " enquiry",
      "The API returned the session owner's test enquiry and excluded the other student's fixture."
    );
    assertCheck(
      Boolean(ownRecord) &&
        ownRecord.agency?.id === TEST_AGENCY_ID &&
        ownRecord.status === ownEnquiry.status &&
        isValidDate(ownRecord.submittedAt),
      "Student " + student.key.toUpperCase() + " enquiry history ownership and fields",
      "Agency relationship, status, and submission date match the test enquiry."
    );
    record(
      "PASS",
      label,
      "Loaded " + history.enquiries.length + " own records; pagination reported " +
        history.pagination.total + " total and " + history.pagination.totalPages + " page(s)."
    );
    record(
      "PASS",
      "Student " + student.key.toUpperCase() + " list ignores supplied userId",
      "The request included the other test user's ID; only the session owner's enquiry was returned."
    );
    record(
      ownEnquiry.action === "CREATED" ? "PASS" : "NOT TESTED",
      "Student " + student.key.toUpperCase() + " POST owner derived from session",
      ownEnquiry.action === "CREATED"
        ? "The POST included the other test user's ID, but the new enquiry appeared only in the authenticated owner's history."
        : "The matching enquiry pre-existed, so this run did not repeat the spoofed-ID POST."
    );

    const pageOneResponse = await backendRequest(
      "/api/student/enquiries?page=1&pageSize=1&userId=" + encodeURIComponent(other.id),
      { session: student.session, label: label + " page-size check" }
    );
    const pageOne = await validateHistoryResponse(label + " page-size check", pageOneResponse, 1, 1);
    if (pageOne.pagination.totalPages > 1) {
      const pageTwoResponse = await backendRequest(
        "/api/student/enquiries?page=2&pageSize=1&userId=" + encodeURIComponent(other.id),
        { session: student.session, label: label + " second page check" }
      );
      await validateHistoryResponse(label + " second page check", pageTwoResponse, 2, 1);
    }
  }

  record(
    enquiryA.action === "CREATED" && enquiryB.action === "CREATED" ? "PASS" : "NOT TESTED",
    "Submitted user IDs do not override enquiry ownership",
    enquiryA.action === "CREATED" && enquiryB.action === "CREATED"
      ? "Both POST payloads included the other test user's ID; each persisted enquiry remained session-owned."
      : "At least one enquiry pre-existed; see each student's POST ownership result."
  );

  const logoutB = await backendRequest("/api/auth/logout", {
    method: "POST",
    session: studentB.session,
    label: "Student B logout succeeds",
  });
  const logoutBData = expectStatus("Student B logout succeeds", logoutB, 200);
  if (logoutBData?.success !== true) {
    stop("FAIL", "Student B logout succeeds", "Logout did not return success.");
  }
  studentB.session.token = null;
  const afterLogoutB = await backendRequest("/api/student/enquiries", {
    session: studentB.session,
    label: "Student B private request rejected after logout",
  });
  expectStatus("Student B private request rejected after logout", afterLogoutB, 401);

  const afterLogoutAStillActive = await backendRequest("/api/auth/me", {
    session: studentA.session,
    label: "Student A session isolated from Student B logout",
  });
  const activeA = expectStatus("Student A session isolated from Student B logout", afterLogoutAStillActive, 200);
  if (activeA?.user?.id !== studentA.id) {
    stop("FAIL", "Student A session isolated from Student B logout", "Logging out Student B affected another student's session.");
  }
  record(
    "PASS",
    "Student A session isolated from Student B logout",
    "Student A's separate cookie session remained authenticated."
  );

  const logoutA = await backendRequest("/api/auth/logout", {
    method: "POST",
    session: studentA.session,
    label: "Student A logout succeeds",
  });
  const logoutAData = expectStatus("Student A logout succeeds", logoutA, 200);
  if (logoutAData?.success !== true) {
    stop("FAIL", "Student A logout succeeds", "Logout did not return success.");
  }
  studentA.session.token = null;
  const afterLogoutA = await backendRequest("/api/auth/me", {
    session: studentA.session,
    label: "Student A private request rejected after logout",
  });
  expectStatus("Student A private request rejected after logout", afterLogoutA, 401);

  record(
    "NOT TESTED",
    "Browser navigation and responsive rendering",
    "Browser automation is unavailable; carry browser and 1440/768/375 viewport checks to Stage 11."
  );
  record(
    "NOT TESTED",
    "Admin and agency credential-based runtime checks",
    "No Admin or Agency credentials were supplied or used."
  );
}

function printSummary(stopReason) {
  for (const label of TEST_PLAN) {
    if (!results.has(label)) {
      record("NOT TESTED", label, "Not reached because a prerequisite failed or the API-only script cannot test this item.");
    }
  }

  const totals = { PASS: 0, FAIL: 0, BLOCKED: 0, "NOT TESTED": 0 };
  for (const result of results.values()) totals[result.status] += 1;

  stdout.write("\nStage 8.8 student verification\n");
  stdout.write(
    "PASS " + totals.PASS +
      " | FAIL " + totals.FAIL +
      " | BLOCKED " + totals.BLOCKED +
      " | NOT TESTED " + totals["NOT TESTED"] + "\n"
  );
  if (stopReason) stdout.write("Stopped safely: " + stopReason + "\n");

  for (const result of results.values()) {
    stdout.write(result.status + " | " + result.label);
    if (result.detail) stdout.write(" | " + result.detail);
    stdout.write("\n");
  }

  if (fixtureRecords.length) {
    stdout.write("\nTEST ONLY records (IDs are safe fixture identifiers; no emails or credentials are shown)\n");
    for (const fixture of fixtureRecords) {
      stdout.write(
        "- " + fixture.type + " | " + fixture.action + " | id=" + fixture.id +
          " | status=" + fixture.status +
          (fixture.modifiedFields ? " | modified=" + fixture.modifiedFields : "") +
          (fixture.submittedAt ? " | submittedAt=" + fixture.submittedAt : "") + "\n"
      );
    }
  }
}

let safeStopReason = "";
try {
  await main();
} catch (error) {
  if (error instanceof VerificationStop) {
    record(error.status, error.label, error.detail);
    safeStopReason = error.detail;
  } else {
    if (!results.has("Unexpected local verification error")) {
      record(
        "FAIL",
        "Unexpected local verification error",
        "The script stopped on an unexpected local error. Sensitive values and raw errors were not printed."
      );
    }
    safeStopReason = "Unexpected local error; sensitive details were suppressed.";
  }
} finally {
  delete process.env.STAGE8_TEST_STUDENT_A_PASSWORD;
  delete process.env.STAGE8_TEST_STUDENT_B_PASSWORD;
  printSummary(safeStopReason);
}

const failed = [...results.values()].some((result) => result.status === "FAIL");
const blocked = [...results.values()].some((result) => result.status === "BLOCKED");
if (failed) process.exitCode = 1;
else if (blocked) process.exitCode = 2;
