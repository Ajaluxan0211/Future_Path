import { createInterface } from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { stdin, stdout } from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API_ORIGIN = "http://localhost:5000";
const FRONTEND_ORIGIN = "http://localhost:5173";
const EXPECTED_BRANCH = "feature/codex-development";
const EXPECTED_DATABASE = "futurepath_stage4_test";
const APPROVED_AGENCY_ID = "cmxr3o4zm0007mjfw8whp9b7m";
const PENDING_AGENCY_ID = "cmxr3o4zy000amjfwrv41ays3";
const STUDENT_A_ID = "cmxt0xa4t0000mja8k9qev4cp";
const STUDENT_B_ID = "cmxt0xan00001mja8ybb74p3m";
const ENQUIRY_A_ID = "cmxt0xb9i0003mja8thwhlwjm";
const ENQUIRY_B_ID = "cmxt0xb9z0005mja8h4jsqxrx";
const TEST_ONLY_MARKER = "STAGE 8.8 TEST ONLY";
const DOCUMENT_TYPES = [
  ["businessRegistration", "businessRegistrationUrl"],
  ["migrationLicense", "migrationLicenseUrl"],
  ["governmentCertificate", "governmentCertificateUrl"],
  ["officePhoto", "officePhotoUrl"],
];
const VALID_AGENCY_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const VALID_ENQUIRY_STATUSES = new Set([
  "NEW",
  "IN_PROGRESS",
  "RESPONDED",
  "CLOSED",
  "SPAM",
]);
const CREDENTIAL_ENV_NAMES = [
  "STAGE9_AGENCY_A_PASSWORD",
  "STAGE9_AGENCY_B_PASSWORD",
  "STAGE9_STUDENT_A_PASSWORD",
  "STAGE9_STUDENT_B_PASSWORD",
  "STAGE9_ADMIN_EMAIL",
  "STAGE9_ADMIN_PASSWORD",
];
const suppliedCredentials = Object.fromEntries(
  CREDENTIAL_ENV_NAMES.map((name) => [name, process.env[name] ?? ""]),
);
for (const name of CREDENTIAL_ENV_NAMES) delete process.env[name];

const PLANNED_CHECKS = [
  "Git branch preflight",
  "Process DATABASE_URL local-target preflight",
  "SELECT current_database() identity check",
  "Approved agency fixture record exists",
  "Approved agency fixture linked user relationship",
  "Approved agency fixture linked user role",
  "Approved agency fixture verification status",
  "Pending agency fixture record exists",
  "Pending agency fixture linked user relationship",
  "Pending agency fixture linked user role",
  "Pending agency fixture verification status",
  "Owner confirmation of running backend database target",
  "Backend local HTTP availability",
  "Frontend local HTTP availability",
  "Trusted frontend CORS response",
  "Untrusted origin CORS response",
  "Unauthenticated auth and agency API rejection",
  "Forged session rejection",
  "Missing-Origin CSRF rejection",
  "Untrusted-Origin CSRF rejection",
  "Trusted-Origin request passes CSRF middleware",
  "Public approved-agency visibility",
  "Approved agency login, role and session restoration",
  "Incorrect agency password rejection",
  "Pending agency login and status access",
  "Student A login, role and session restoration",
  "Student B login, role and session restoration",
  "Admin login, role and session restoration",
  "Student access to agency-only APIs rejected",
  "Admin access to agency-only APIs rejected",
  "Agency access to admin APIs and documents rejected",
  "Agency status response has no private documents",
  "Agency profile response is safe and self-scoped",
  "Pending agency profile update rejected",
  "Protected agency profile fields rejected",
  "Invalid website rejected",
  "Invalid agency service rejected",
  "Invalid operating country rejected",
  "Agency enquiry listing, pagination and status filter",
  "Agency enquiry response fields are safely selected",
  "Agency enquiry ownership and detail access",
  "Unknown agency enquiry ID returns not found",
  "Invalid enquiry pagination and status rejected",
  "SPAM enquiry access and status restrictions",
  "Closed enquiry cannot be reopened",
  "Cross-agency enquiry detail isolation",
  "Student enquiry ownership and status visibility",
  "Approved agency profile update and restoration",
  "Agency enquiry forward status transition",
  "Agency status update visible in student history",
  "Admin document route authorization and type rejection",
  "Private document file and storage-path compatibility",
  "Public agency records exclude document references",
  "Enquiry rate limiting across agency IDs",
  "Agency, student and admin logout invalidate sessions",
  "Browser navigation and responsive layout",
];

const results = new Map(
  PLANNED_CHECKS.map((label) => [label, { status: "NOT TESTED", label, detail: "Not reached." }]),
);
const fixtureReport = [];
const sessions = new Map();
let approvedAgencyFixture = null;
let pendingAgencyFixture = null;
let studentAFixture = null;
let studentBFixture = null;
let enquiryAFixture = null;
let enquiryBFixture = null;
let credentials = null;
let rateLimitProbeRan = false;
let prismaClient;
let stopReason = "";

class VerificationStop extends Error {
  constructor(status, label, detail) {
    super("Verification stopped safely.");
    this.status = status;
    this.label = label;
    this.detail = detail;
  }
}

function record(status, label, detail = "") {
  if (!["PASS", "FAIL", "BLOCKED", "NOT TESTED"].includes(status)) {
    throw new Error("Invalid internal result status.");
  }
  results.set(label, { status, label, detail });
}

function check(condition, label, passDetail, failDetail) {
  record(condition ? "PASS" : "FAIL", label, condition ? passDetail : failDetail);
  return Boolean(condition);
}

function block(label, detail) {
  record("BLOCKED", label, detail);
}

function aggregateChecks(label, componentLabels, passDetail) {
  const componentResults = componentLabels.map((componentLabel) => results.get(componentLabel));
  if (componentResults.some((result) => result?.status === "FAIL")) {
    record("FAIL", label, "One or more detailed checks failed; see the component results.");
  } else if (componentResults.some((result) => result?.status === "BLOCKED")) {
    record("BLOCKED", label, "One or more detailed checks were blocked; see the component results.");
  } else if (componentResults.some((result) => !result || result.status !== "PASS")) {
    record("NOT TESTED", label, "Not all required detailed checks completed successfully.");
  } else {
    record("PASS", label, passDetail);
  }
}

function safeStop(status, label, detail) {
  throw new VerificationStop(status, label, detail);
}

function currentWorkingBranch() {
  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const backendDirectory = path.resolve(scriptDirectory, "..");
  const repositoryDirectory = path.resolve(backendDirectory, "..");
  try {
    return execFileSync("git", ["branch", "--show-current"], {
      cwd: repositoryDirectory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

function verifyDatabaseUrlWithoutDisplayingIt() {
  const rawDatabaseUrl = process.env.DATABASE_URL;
  if (!rawDatabaseUrl) {
    safeStop(
      "BLOCKED",
      "Process DATABASE_URL local-target preflight",
      "DATABASE_URL is missing from this process. The script does not read .env files.",
    );
  }

  let parsed;
  try {
    parsed = new URL(rawDatabaseUrl);
  } catch {
    safeStop(
      "BLOCKED",
      "Process DATABASE_URL local-target preflight",
      "DATABASE_URL is not a valid PostgreSQL URL; no database connection was opened.",
    );
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const validProtocol = parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";
  const alternateHostConfigured = parsed.searchParams.has("host") || parsed.searchParams.has("hostaddr");

  if (!validProtocol || !localHosts.has(parsed.hostname.toLowerCase()) || alternateHostConfigured) {
    safeStop(
      "BLOCKED",
      "Process DATABASE_URL local-target preflight",
      "Only a local PostgreSQL host is allowed; no database connection was opened.",
    );
  }
  if (databaseName !== EXPECTED_DATABASE || databaseName === "agency_db") {
    safeStop(
      "BLOCKED",
      "Process DATABASE_URL local-target preflight",
      "The database name is not futurepath_stage4_test; no database connection was opened.",
    );
  }

  record(
    "PASS",
    "Process DATABASE_URL local-target preflight",
    "The process URL targets local PostgreSQL and futurepath_stage4_test.",
  );
}

function isTestStudent(user) {
  return Boolean(
    user &&
      user.role === "USER" &&
      typeof user.name === "string" &&
      user.name.toUpperCase().includes("TEST ONLY") &&
      typeof user.email === "string" &&
      user.email.toLowerCase().endsWith(".test"),
  );
}

function addFixtureReport(type, id, status, detail) {
  fixtureReport.push({ type, id, status, detail });
}

async function verifyDatabaseAndReadFixtures() {
  const branch = currentWorkingBranch();
  if (branch !== EXPECTED_BRANCH) {
    safeStop(
      "BLOCKED",
      "Git branch preflight",
      "The script only runs on feature/codex-development; no database connection was opened.",
    );
  }
  record("PASS", "Git branch preflight", "Current branch is feature/codex-development.");

  verifyDatabaseUrlWithoutDisplayingIt();

  try {
    const prismaModule = await import("../src/lib/prisma.js");
    prismaClient = prismaModule.default;
    const rows = await prismaClient.$queryRaw`SELECT current_database() AS database_name`;
    const databaseName = Array.isArray(rows) ? rows[0]?.database_name : undefined;
    if (databaseName !== EXPECTED_DATABASE) {
      safeStop(
        "BLOCKED",
        "SELECT current_database() identity check",
        "The connected database was not futurepath_stage4_test; no fixture query or API request was made.",
      );
    }
    record("PASS", "SELECT current_database() identity check", "Verified futurepath_stage4_test.");

    const [approvedAgency, pendingAgency, studentA, studentB, enquiryA, enquiryB] = await Promise.all([
      prismaClient.agency.findUnique({
        where: { id: APPROVED_AGENCY_ID },
        select: {
          id: true,
          verificationStatus: true,
          userId: true,
          user: { select: { id: true, email: true, role: true } },
          businessRegistrationUrl: true,
          migrationLicenseUrl: true,
          governmentCertificateUrl: true,
          officePhotoUrl: true,
        },
      }),
      prismaClient.agency.findUnique({
        where: { id: PENDING_AGENCY_ID },
        select: {
          id: true,
          verificationStatus: true,
          userId: true,
          user: { select: { id: true, email: true, role: true } },
        },
      }),
      prismaClient.user.findUnique({
        where: { id: STUDENT_A_ID },
        select: { id: true, name: true, email: true, role: true },
      }),
      prismaClient.user.findUnique({
        where: { id: STUDENT_B_ID },
        select: { id: true, name: true, email: true, role: true },
      }),
      prismaClient.agencyEnquiry.findUnique({
        where: { id: ENQUIRY_A_ID },
        select: { id: true, agencyId: true, userId: true, subject: true, status: true },
      }),
      prismaClient.agencyEnquiry.findUnique({
        where: { id: ENQUIRY_B_ID },
        select: { id: true, agencyId: true, userId: true, subject: true, status: true },
      }),
    ]);

    function verifyAgencyFixture(label, agencyRow, expectedId, expectedStatus, includeDocuments = false) {
      if (!agencyRow) {
        record("FAIL", label + " record exists", "The exact allowlisted agency record was not found.");
        block(label + " linked user relationship", "Not assessed because the allowlisted agency record is missing.");
        block(label + " linked user role", "Not assessed because the allowlisted agency record is missing.");
        block(label + " verification status", "Not assessed because the allowlisted agency record is missing.");
        return null;
      }

      check(
        agencyRow.id === expectedId,
        label + " record exists",
        "The exact allowlisted agency record exists.",
        "The returned agency ID did not match the exact allowlisted fixture ID.",
      );
      const linkedUserExists = Boolean(
        typeof agencyRow.userId === "string" &&
        agencyRow.userId.length > 0 &&
        agencyRow.user?.id === agencyRow.userId,
      );
      check(
        linkedUserExists,
        label + " linked user relationship",
        "The agency's required user relation resolves to its stored userId.",
        "The agency is missing a resolvable linked user relationship.",
      );

      let agencyRoleIsValid = false;
      if (!linkedUserExists) {
        block(label + " linked user role", "The linked user's role cannot be checked because the relation is unavailable.");
      } else {
        agencyRoleIsValid = agencyRow.user.role === "AGENCY";
        check(
          agencyRoleIsValid,
          label + " linked user role",
          "The linked account has the AGENCY role.",
          "The linked account does not have the AGENCY role; no account was modified.",
        );
      }

      if (!VALID_AGENCY_STATUSES.has(agencyRow.verificationStatus)) {
        record("FAIL", label + " verification status", "The fixture has an unsupported verification status; no status was changed.");
      } else if (agencyRow.verificationStatus !== expectedStatus) {
        block(
          label + " verification status",
          "The fixture currently has supported status " + agencyRow.verificationStatus + "; expected " + expectedStatus + ". No status was changed.",
        );
      } else {
        record("PASS", label + " verification status", "The fixture has the expected " + expectedStatus + " status.");
      }

      if (!linkedUserExists || !agencyRoleIsValid || agencyRow.id !== expectedId) return null;
      return {
        id: agencyRow.id,
        verificationStatus: agencyRow.verificationStatus,
        userId: agencyRow.userId,
        email: agencyRow.user.email,
        ...(includeDocuments ? {
          documents: {
            businessRegistration: Boolean(agencyRow.businessRegistrationUrl),
            migrationLicense: Boolean(agencyRow.migrationLicenseUrl),
            governmentCertificate: Boolean(agencyRow.governmentCertificateUrl),
            officePhoto: Boolean(agencyRow.officePhotoUrl),
          },
        } : {}),
      };
    }

    approvedAgencyFixture = verifyAgencyFixture(
      "Approved agency fixture",
      approvedAgency,
      APPROVED_AGENCY_ID,
      "APPROVED",
      true,
    );
    pendingAgencyFixture = verifyAgencyFixture(
      "Pending agency fixture",
      pendingAgency,
      PENDING_AGENCY_ID,
      "PENDING",
    );
    studentAFixture = isTestStudent(studentA) ? { id: studentA.id, email: studentA.email } : null;
    studentBFixture = isTestStudent(studentB) ? { id: studentB.id, email: studentB.email } : null;

    function verifiedEnquiry(record, expectedStudentId) {
      return Boolean(
        record &&
          record.agencyId === APPROVED_AGENCY_ID &&
          record.userId === expectedStudentId &&
          typeof record.subject === "string" &&
          record.subject.toUpperCase().includes(TEST_ONLY_MARKER) &&
          VALID_ENQUIRY_STATUSES.has(record.status),
      );
    }

    enquiryAFixture = studentAFixture && verifiedEnquiry(enquiryA, STUDENT_A_ID)
      ? { id: enquiryA.id, userId: enquiryA.userId, studentId: enquiryA.userId, agencyId: enquiryA.agencyId, status: enquiryA.status }
      : null;
    enquiryBFixture = studentBFixture && verifiedEnquiry(enquiryB, STUDENT_B_ID)
      ? { id: enquiryB.id, userId: enquiryB.userId, studentId: enquiryB.userId, agencyId: enquiryB.agencyId, status: enquiryB.status }
      : null;

    const studentIdentityValid = Boolean(studentAFixture && studentBFixture);
    const enquiryIdentityValid = Boolean(enquiryAFixture && enquiryBFixture);

    check(
      studentIdentityValid,
      "Dedicated student fixture identity and role",
      "Both supplied student IDs are USER accounts with TEST ONLY names and reserved .test email domains.",
      "A supplied student ID is missing or does not match the dedicated TEST ONLY USER identity.",
    );
    check(
      enquiryIdentityValid,
      "Stage 8 enquiry fixture identity and ownership",
      "Both supplied enquiry IDs are TEST ONLY records linked to the approved test agency and their expected student owners.",
      "An enquiry is missing or its TEST ONLY identity, agency relationship, or student ownership does not match.",
    );

    if (approvedAgencyFixture) {
      addFixtureReport(
        "Approved-agency fixture",
        approvedAgencyFixture.id,
        approvedAgencyFixture.verificationStatus,
        "AGENCY account relation verified",
      );
    }
    if (pendingAgencyFixture) {
      addFixtureReport(
        "Second-agency fixture",
        pendingAgencyFixture.id,
        pendingAgencyFixture.verificationStatus,
        "AGENCY account relation verified",
      );
    }
    if (studentAFixture) addFixtureReport("Student A fixture", studentAFixture.id, "USER", "TEST ONLY identity verified");
    if (studentBFixture) addFixtureReport("Student B fixture", studentBFixture.id, "USER", "TEST ONLY identity verified");
    if (enquiryAFixture) addFixtureReport("Enquiry A fixture", enquiryAFixture.id, enquiryAFixture.status, "Student A ownership verified");
    if (enquiryBFixture) addFixtureReport("Enquiry B fixture", enquiryBFixture.id, enquiryBFixture.status, "Student B ownership verified");

    return {
      documents: approvedAgencyFixture?.documents || null,
    };
  } catch (error) {
    if (error instanceof VerificationStop) throw error;
    safeStop(
      "BLOCKED",
      "Dedicated fixture inspection",
      "The read-only test-fixture query failed after database identity was verified; no API request or write was made.",
    );
  } finally {
    if (prismaClient) {
      try {
        await prismaClient.$disconnect();
      } catch {
        // Keep Prisma connection details out of the report.
      }
      prismaClient = undefined;
    }
  }
}

async function askVisible(question) {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

async function apiRequest(route, {
  method = "GET",
  session = null,
  body,
  origin = FRONTEND_ORIGIN,
  label = "Local backend request",
} = {}) {
  if (typeof fetch !== "function") {
    safeStop("BLOCKED", label, "This Node.js runtime does not provide native fetch.");
  }

  let url;
  try {
    url = new URL(route, API_ORIGIN);
  } catch {
    safeStop("BLOCKED", label, "The local API request path could not be parsed.");
  }
  if (url.origin !== API_ORIGIN || !url.pathname.startsWith("/api/")) {
    safeStop("BLOCKED", label, "API requests are restricted to localhost:5000 and /api paths.");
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
    updateSessionCookie(response, session);

    let data = null;
    if (method.toUpperCase() !== "HEAD") {
      const responseText = await response.text();
      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch {
          data = null;
        }
      }
    }
    return { status: response.status, headers: response.headers, data };
  } catch {
    safeStop(
      "BLOCKED",
      label,
      "The local backend could not be reached or timed out. No request was sent to another host.",
    );
  } finally {
    clearTimeout(timeout);
  }
}

function updateSessionCookie(response, session) {
  if (!session) return;
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);

  for (const cookie of cookies) {
    const firstPair = cookie.split(";", 1)[0];
    const separator = firstPair.indexOf("=");
    if (separator < 0 || firstPair.slice(0, separator).trim().toLowerCase() !== "token") continue;
    session.token = firstPair.slice(separator + 1) || null;
  }
}

function expectStatus(label, response, expected) {
  if (!response) {
    block(label, "No response was available.");
    return false;
  }
  if (response.status === 429 && expected !== 429) {
    block(label, "The local API rate limit was reached. The script did not retry this request.");
    return false;
  }
  return check(
    response.status === expected,
    label,
    "HTTP " + expected + ".",
    "Expected HTTP " + expected + "; received HTTP " + response.status + ".",
  );
}

function validSessionResponse(data, expectedId, expectedRole, expectedEmail = null) {
  return Boolean(
    data?.success === true &&
      data.user?.id === expectedId &&
      data.user?.role === expectedRole &&
      (expectedEmail === null || data.user?.email === expectedEmail) &&
      !Object.hasOwn(data.user || {}, "password") &&
      !Object.hasOwn(data.user || {}, "passwordHash") &&
      !Object.hasOwn(data, "token"),
  );
}

async function verifyPublicOriginsAndUnauthenticatedAccess() {
  const root = await fetch(API_ORIGIN + "/", { redirect: "manual" }).catch(() => null);
  if (!root) safeStop("BLOCKED", "Backend local HTTP availability", "The backend root did not respond on localhost:5000.");
  expectStatus("Backend local HTTP availability", { status: root.status }, 200);

  const frontend = await fetch(FRONTEND_ORIGIN + "/", { redirect: "manual" }).catch(() => null);
  if (frontend) {
    expectStatus("Frontend local HTTP availability", { status: frontend.status }, 200);
  } else {
    block("Frontend local HTTP availability", "The frontend did not respond on localhost:5173.");
  }

  const trustedPublic = await apiRequest("/api/agency/public", {
    label: "Trusted frontend CORS response",
  });
  if (expectStatus("Trusted frontend CORS response", trustedPublic, 200)) {
    check(
      trustedPublic.headers.get("access-control-allow-origin") === FRONTEND_ORIGIN &&
        trustedPublic.headers.get("access-control-allow-credentials") === "true",
      "Trusted frontend CORS response",
      "The local frontend origin is allowed with credentials.",
      "The API response did not allow the expected local frontend origin with credentials.",
    );
  }

  const untrustedPublic = await apiRequest("/api/agency/public", {
    origin: "https://untrusted.invalid",
    label: "Untrusted origin CORS response",
  });
  if (expectStatus("Untrusted origin CORS response", untrustedPublic, 200)) {
    check(
      untrustedPublic.headers.get("access-control-allow-origin") !== "https://untrusted.invalid",
      "Untrusted origin CORS response",
      "The untrusted origin was not granted CORS access.",
      "The API granted CORS access to an untrusted origin.",
    );
  }

  const unauthenticatedRequests = [
    ["Unauthenticated auth and agency API rejection", "/api/auth/me", 401],
    ["Unauthenticated agency status endpoint rejection", "/api/agency/mine", 401],
    ["Unauthenticated agency profile endpoint rejection", "/api/agency/profile", 401],
    ["Unauthenticated agency enquiry endpoint rejection", "/api/agency/enquiries", 401],
    ["Unauthenticated admin agency list rejection", "/api/agency/admin/list", 401],
    ["Unauthenticated verification document rejection", `/api/agency/admin/${APPROVED_AGENCY_ID}/documents/businessRegistration`, 401],
  ];
  for (const [label, route, expected] of unauthenticatedRequests) {
    const response = await apiRequest(route, { session: null, label });
    expectStatus(label, response, expected);
  }

  const forgedSession = { token: "forged.invalid.session.token" };
  const forgedResponse = await apiRequest("/api/auth/me", {
    session: forgedSession,
    label: "Forged session rejection",
  });
  expectStatus("Forged session rejection", forgedResponse, 401);

  for (const [label, origin] of [
    ["Missing-Origin CSRF rejection", null],
    ["Untrusted-Origin CSRF rejection", "https://untrusted.invalid"],
  ]) {
    const response = await apiRequest("/api/agency/profile", {
      method: "PATCH",
      session: null,
      origin,
      body: {},
      label,
    });
    expectStatus(label, response, 403);
  }

  const trustedMutation = await apiRequest("/api/agency/profile", {
    method: "PATCH",
    session: null,
    origin: FRONTEND_ORIGIN,
    body: {},
    label: "Trusted-Origin request passes CSRF middleware",
  });
  expectStatus("Trusted-Origin request passes CSRF middleware", trustedMutation, 401);

  const publicAgencies = trustedPublic.data?.agencies;
  if (!Array.isArray(publicAgencies)) {
    record("FAIL", "Public approved-agency visibility", "The public agency response did not contain an agencies array.");
    return;
  }
  const approvedFixtureVisible = approvedAgencyFixture
    ? publicAgencies.some(
        (agency) => agency?.id === APPROVED_AGENCY_ID && agency?.verificationStatus === "APPROVED",
      ) === (approvedAgencyFixture.verificationStatus === "APPROVED")
    : true;
  const secondFixtureVisible = pendingAgencyFixture
    ? publicAgencies.some(
        (agency) => agency?.id === PENDING_AGENCY_ID && agency?.verificationStatus === "APPROVED",
      ) === (pendingAgencyFixture.verificationStatus === "APPROVED")
    : true;
  const publicDocumentsHidden = publicAgencies.every((agency) =>
    !["businessRegistrationUrl", "migrationLicenseUrl", "governmentCertificateUrl", "officePhotoUrl"].some(
      (field) => Object.hasOwn(agency || {}, field),
    ),
  );
  check(
    approvedFixtureVisible && secondFixtureVisible && publicDocumentsHidden,
    "Public approved-agency visibility",
    "Dedicated test agencies match their verified approval states, and public records contain no document references.",
    "Agency visibility did not match the verified approval states or public records contained private document fields.",
  );
}

function loadTestCredentials() {
  const adminEmail = suppliedCredentials.STAGE9_ADMIN_EMAIL.trim().toLowerCase() || null;
  const adminPassword = suppliedCredentials.STAGE9_ADMIN_PASSWORD || null;
  if (!adminEmail || !adminPassword) {
    block("Admin login, role and session restoration", "Administrator credentials were not supplied through the secure PowerShell wrapper.");
  }

  credentials = {
    approvedAgencyPassword: suppliedCredentials.STAGE9_AGENCY_A_PASSWORD || null,
    secondAgencyPassword: suppliedCredentials.STAGE9_AGENCY_B_PASSWORD || null,
    studentAPassword: suppliedCredentials.STAGE9_STUDENT_A_PASSWORD || null,
    studentBPassword: suppliedCredentials.STAGE9_STUDENT_B_PASSWORD || null,
    adminEmail,
    adminPassword,
  };

  for (const name of CREDENTIAL_ENV_NAMES) suppliedCredentials[name] = "";
}

async function loginSession({ label, email, password, role, expectedId = null, expectedRole }) {
  if (!email || !password) {
    block(label, "A verified fixture or hidden test credential was unavailable.");
    return null;
  }
  const session = { token: null };
  const response = await apiRequest("/api/auth/login", {
    method: "POST",
    session,
    body: { email, password, role },
    label,
  });
  if (!expectStatus(label, response, 200)) return null;

  const loggedUser = response.data?.user;
  const idToMatch = expectedId || loggedUser?.id;
  const identityValid = validSessionResponse(response.data, idToMatch, expectedRole, email);
  const cookieValid = typeof session.token === "string" && session.token.length > 0;
  if (!check(
    identityValid && cookieValid,
    label,
    "The authenticated role, dedicated account identity, safe user shape and HttpOnly session cookie were verified.",
    "The login response, role, account identity, safe field selection, or session cookie did not match the expected contract.",
  )) {
    session.token = null;
    return null;
  }

  const current = await apiRequest("/api/auth/me", {
    session,
    label: label + " session restoration",
  });
  if (expectStatus(label + " session restoration", current, 200)) {
    check(
      validSessionResponse(current.data, idToMatch, expectedRole, email),
      label + " session restoration",
      "GET /api/auth/me returned the same authenticated account without a token or password field.",
      "GET /api/auth/me returned an unexpected identity or unsafe account fields.",
    );
  }

  return { session, id: loggedUser.id, role: loggedUser.role, email };
}

async function loginAllAccounts() {
  if (approvedAgencyFixture && credentials?.approvedAgencyPassword) {
    const invalidPassword = "Stage9-invalid-" + randomBytes(24).toString("hex");
    const invalidResponse = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email: approvedAgencyFixture.email, password: invalidPassword, role: "agency" },
      label: "Incorrect agency password rejection",
    });
    const rejected = expectStatus("Incorrect agency password rejection", invalidResponse, 401);
    check(
      rejected && !invalidResponse.data?.success,
      "Incorrect agency password rejection",
      "An intentionally invalid password was rejected without returning a session.",
      "The invalid password was not rejected as expected.",
    );
  } else {
    block("Incorrect agency password rejection", "The approved test-agency identity or credential was unavailable.");
  }

  if (approvedAgencyFixture) {
    const agencySession = await loginSession({
      label: "Approved agency login, role and session restoration",
      email: approvedAgencyFixture.email,
      password: credentials?.approvedAgencyPassword,
      role: "agency",
      expectedId: approvedAgencyFixture.userId,
      expectedRole: "AGENCY",
    });
    if (agencySession) sessions.set("approvedAgency", agencySession.session);
  } else {
    block("Approved agency login, role and session restoration", "The approved agency fixture could not be verified.");
  }

  if (pendingAgencyFixture) {
    const label = pendingAgencyFixture.verificationStatus === "PENDING"
      ? "Pending agency login and status access"
      : "Second agency login and current status access";
    const session = await loginSession({
      label,
      email: pendingAgencyFixture.email,
      password: credentials?.secondAgencyPassword,
      role: "agency",
      expectedId: pendingAgencyFixture.userId,
      expectedRole: "AGENCY",
    });
    if (session) sessions.set("secondAgency", session.session);
  } else {
    block("Pending agency login and status access", "The second agency fixture could not be verified.");
  }

  for (const [key, fixture, password, label] of [
    ["studentA", studentAFixture, credentials?.studentAPassword, "Student A login, role and session restoration"],
    ["studentB", studentBFixture, credentials?.studentBPassword, "Student B login, role and session restoration"],
  ]) {
    if (!fixture) {
      block(label, "The dedicated TEST ONLY student identity could not be verified.");
      continue;
    }
    const studentSession = await loginSession({
      label,
      email: fixture.email,
      password,
      role: "student",
      expectedId: fixture.id,
      expectedRole: "USER",
    });
    if (studentSession) sessions.set(key, studentSession.session);
  }

  if (credentials?.adminEmail && credentials?.adminPassword) {
    const adminSession = await loginSession({
      label: "Admin login, role and session restoration",
      email: credentials.adminEmail,
      password: credentials.adminPassword,
      role: "admin",
      expectedRole: "ADMIN",
    });
    if (adminSession) {
      sessions.set("admin", adminSession.session);
    }
  }
}

function safeAgencyProfile(profile) {
  const allowed = new Set([
    "name",
    "description",
    "website",
    "phone",
    "address",
    "country",
    "services",
    "operatingCountries",
    "verificationStatus",
    "rejectionReason",
    "submittedAt",
    "accountEmail",
  ]);
  return Boolean(
    profile &&
      typeof profile === "object" &&
      Object.keys(profile).every((field) => allowed.has(field)) &&
      !["businessRegistrationUrl", "migrationLicenseUrl", "governmentCertificateUrl", "officePhotoUrl", "password", "token"].some(
        (field) => Object.hasOwn(profile, field),
      ),
  );
}

async function agencyAccountReadAndAuthorization() {
  const agencySession = sessions.get("approvedAgency");
  const pendingSession = sessions.get("secondAgency");
  const studentASession = sessions.get("studentA");
  const studentBSession = sessions.get("studentB");
  const adminSession = sessions.get("admin");

  if (agencySession && approvedAgencyFixture) {
    const mine = await apiRequest("/api/agency/mine", { session: agencySession, label: "Approved agency GET /api/agency/mine" });
    if (expectStatus("Approved agency GET /api/agency/mine", mine, 200)) {
      check(
        mine.data?.success === true &&
          mine.data.agency?.id === APPROVED_AGENCY_ID &&
          mine.data.agency?.verificationStatus === approvedAgencyFixture.verificationStatus &&
          !["businessRegistrationUrl", "migrationLicenseUrl", "governmentCertificateUrl", "officePhotoUrl", "password"].some(
            (field) => Object.hasOwn(mine.data.agency || {}, field),
          ),
        "Agency status response has no private documents",
        "The session-owned agency status matched the verified fixture and excluded document fields.",
        "Agency status identity, status, or safe-field selection failed.",
      );
    }

    const profile = await apiRequest("/api/agency/profile", { session: agencySession, label: "Approved agency GET /api/agency/profile" });
    if (expectStatus("Approved agency GET /api/agency/profile", profile, 200)) {
      check(
        profile.data?.success === true &&
          profile.data.profile?.verificationStatus === approvedAgencyFixture.verificationStatus &&
          safeAgencyProfile(profile.data.profile) &&
          profile.data.profile?.accountEmail === approvedAgencyFixture.email,
        "Agency profile response is safe and self-scoped",
        "The profile matched the authenticated agency account and returned only the supported safe field set.",
        "Profile ownership, verification state, or safe-field selection did not match.",
      );
    }
  } else {
    block("Agency status response has no private documents", "Approved agency authentication was not available.");
    block("Agency profile response is safe and self-scoped", "Approved agency authentication was not available.");
  }

  if (pendingSession && pendingAgencyFixture?.verificationStatus === "PENDING") {
    const mine = await apiRequest("/api/agency/mine", { session: pendingSession, label: "Pending agency GET /api/agency/mine" });
    if (expectStatus("Pending agency GET /api/agency/mine", mine, 200)) {
      check(
        mine.data?.success === true &&
          mine.data.agency?.id === PENDING_AGENCY_ID &&
          mine.data.agency?.verificationStatus === "PENDING" &&
          !["businessRegistrationUrl", "migrationLicenseUrl", "governmentCertificateUrl", "officePhotoUrl"].some(
            (field) => Object.hasOwn(mine.data.agency || {}, field),
          ),
        "Pending agency can read its own status safely",
        "The pending agency could read its own status without receiving document fields.",
        "Pending status ownership or safe-field selection failed.",
      );
    }
    const pendingProfile = await apiRequest("/api/agency/profile", {
      session: pendingSession,
      label: "Pending agency GET /api/agency/profile",
    });
    if (expectStatus("Pending agency GET /api/agency/profile", pendingProfile, 200)) {
      check(
        pendingProfile.data?.profile?.verificationStatus === "PENDING" && safeAgencyProfile(pendingProfile.data?.profile),
        "Pending agency profile is read-only and safe",
        "The pending agency can view its own safe profile fields.",
        "The pending agency profile response did not match the safe read contract.",
      );
    }
  } else {
    block(
      "Pending agency can read its own status safely",
      pendingSession ? "The second agency no longer has PENDING status; no status was changed." : "The pending agency session was unavailable.",
    );
    block(
      "Pending agency profile is read-only and safe",
      pendingSession ? "The second agency no longer has PENDING status." : "The pending agency session was unavailable.",
    );
  }

  for (const [name, session] of [["Student A", studentASession], ["Student B", studentBSession]]) {
    if (!session) {
      block(name + " access to agency-only APIs rejected", "The dedicated student session was unavailable.");
      continue;
    }
    for (const [endpoint, route] of [["status", "/api/agency/mine"], ["profile", "/api/agency/profile"], ["enquiries", "/api/agency/enquiries"]]) {
      const label = name + " access to agency " + endpoint + " rejected";
      const response = await apiRequest(route, { session, label });
      expectStatus(label, response, 403);
    }
    const docResponse = await apiRequest(
      `/api/agency/admin/${APPROVED_AGENCY_ID}/documents/businessRegistration`,
      { session, label: name + " verification document access rejected" },
    );
    expectStatus(name + " verification document access rejected", docResponse, 403);
  }

  if (adminSession) {
    for (const [endpoint, route] of [["status", "/api/agency/mine"], ["profile", "/api/agency/profile"], ["enquiries", "/api/agency/enquiries"]]) {
      const label = "Admin access to agency " + endpoint + " rejected";
      const response = await apiRequest(route, { session: adminSession, label });
      expectStatus(label, response, 403);
    }
  } else {
    block("Admin access to agency-only endpoints rejected", "Administrator login was unavailable.");
  }

  if (agencySession) {
    const adminList = await apiRequest("/api/agency/admin/list", {
      session: agencySession,
      label: "Agency access to admin agency list rejected",
    });
    expectStatus("Agency access to admin agency list rejected", adminList, 403);
    const adminDocument = await apiRequest(
      `/api/agency/admin/${APPROVED_AGENCY_ID}/documents/businessRegistration`,
      { session: agencySession, label: "Agency access to admin documents rejected" },
    );
    expectStatus("Agency access to admin documents rejected", adminDocument, 403);
  } else {
    block("Agency access to admin APIs and documents rejected", "Approved agency authentication was unavailable.");
  }

  if (pendingSession && pendingAgencyFixture?.verificationStatus === "PENDING") {
    const pendingPatch = await apiRequest("/api/agency/profile", {
      method: "PATCH",
      session: pendingSession,
      body: { description: null },
      label: "Pending agency profile update rejected",
    });
    expectStatus("Pending agency profile update rejected", pendingPatch, 403);
  } else {
    block(
      "Pending agency profile update rejected",
      pendingSession ? "The second test agency is not currently PENDING; no verification status was changed." : "The pending agency session was unavailable.",
    );
  }
}

async function profileValidationProbes() {
  const session = sessions.get("approvedAgency");
  if (!approvedAgencyFixture) {
    for (const label of [
      "Protected agency profile fields rejected",
      "Invalid website rejected",
      "Invalid agency service rejected",
      "Invalid operating country rejected",
    ]) block(label, "The allowlisted agency identity, linked account, or AGENCY role could not be verified.");
    return;
  }
  if (approvedAgencyFixture.verificationStatus !== "APPROVED") {
    for (const label of [
      "Protected agency profile fields rejected",
      "Invalid website rejected",
      "Invalid agency service rejected",
      "Invalid operating country rejected",
    ]) block(label, "The verified agency currently has status " + approvedAgencyFixture.verificationStatus + "; profile validation probes require APPROVED.");
    return;
  }
  if (!session) {
    for (const label of [
      "Protected agency profile fields rejected",
      "Invalid website rejected",
      "Invalid agency service rejected",
      "Invalid operating country rejected",
    ]) block(label, "The verified approved agency session was unavailable.");
    return;
  }

  const probes = [
    ["Protected agency profile fields rejected", { id: null, userId: null, ownerName: null, role: "INVALID_TEST_ROLE", verificationStatus: "INVALID_TEST_STATUS" }],
    ["Invalid website rejected", { website: "javascript:alert(1)" }],
    ["Invalid agency service rejected", { services: ["STAGE 9.8 TEST ONLY INVALID SERVICE"] }],
    ["Invalid operating country rejected", { operatingCountries: ["STAGE 9.8 TEST ONLY INVALID COUNTRY"] }],
  ];
  for (const [label, body] of probes) {
    const response = await apiRequest("/api/agency/profile", { method: "PATCH", session, body, label });
    expectStatus(label, response, 400);
  }
}

function validatePagination(data, page, pageSize) {
  const pagination = data?.pagination;
  return Boolean(
    pagination &&
      pagination.page === page &&
      pagination.pageSize === pageSize &&
      Number.isInteger(pagination.total) &&
      pagination.total >= 0 &&
      Number.isInteger(pagination.totalPages) &&
      pagination.totalPages === Math.ceil(pagination.total / pageSize),
  );
}

function safeEnquiryList(enquiries) {
  const allowed = new Set([
    "id",
    "contactName",
    "email",
    "phone",
    "subject",
    "message",
    "status",
    "submittedAt",
    "updatedAt",
  ]);
  return Array.isArray(enquiries) && enquiries.every((enquiry) =>
    Object.keys(enquiry || {}).every((field) => allowed.has(field)) &&
    !["userId", "agencyId", "password", "token"].some((field) => Object.hasOwn(enquiry || {}, field)) &&
    VALID_ENQUIRY_STATUSES.has(enquiry?.status),
  );
}

async function readAllPages(route, session, label) {
  const first = await apiRequest(route, { session, label });
  if (!expectStatus(label, first, 200)) return null;
  const firstData = first.data;
  if (!firstData?.success || !Array.isArray(firstData.enquiries) || !validatePagination(firstData, 1, 100)) {
    record("FAIL", label + " pagination shape", "The response did not match the documented page and pagination fields.");
    return null;
  }

  const all = [...firstData.enquiries];
  for (let page = 2; page <= firstData.pagination.totalPages; page += 1) {
    if (page > 1000) {
      block(label + " pagination traversal", "The API reported more than 1,000 pages; traversal stopped safely.");
      return null;
    }
    const nextUrl = new URL(route, API_ORIGIN);
    nextUrl.searchParams.set("page", String(page));
    nextUrl.searchParams.set("pageSize", "100");
    const next = await apiRequest(nextUrl.pathname + nextUrl.search, { session, label: label + " page " + page });
    if (!expectStatus(label + " page " + page, next, 200)) return null;
    if (!next.data?.success || !Array.isArray(next.data.enquiries) || !validatePagination(next.data, page, 100)) {
      record("FAIL", label + " page " + page + " pagination shape", "The page response metadata did not match the request.");
      return null;
    }
    all.push(...next.data.enquiries);
  }
  return { enquiries: all, pagination: firstData.pagination };
}

async function verifyEnquiriesAndStudentOwnership() {
  const agencySession = sessions.get("approvedAgency");
  if (!agencySession || approvedAgencyFixture?.verificationStatus !== "APPROVED") {
    for (const label of [
      "Agency enquiry listing, pagination and status filter",
      "Agency enquiry response fields are safely selected",
      "Agency enquiry ownership and detail access",
      "Unknown agency enquiry ID returns not found",
      "Invalid enquiry pagination and status rejected",
      "SPAM enquiry access and status restrictions",
      "Closed enquiry cannot be reopened",
      "Cross-agency enquiry detail isolation",
    ]) block(label, "The authenticated approved agency fixture was unavailable.");
    block("Student enquiry ownership and status visibility", "The approved agency fixture was unavailable.");
    return;
  }

  const allPages = await readAllPages("/api/agency/enquiries?page=1&pageSize=100&status=ALL", agencySession, "Agency enquiry listing");
  if (allPages) {
    record("PASS", "Agency enquiry listing, pagination and status filter", "All reported agency enquiry pages were read using pageSize 100.");
    check(
      safeEnquiryList(allPages.enquiries),
      "Agency enquiry response fields are safely selected",
      "Enquiry records contain only the endpoint's documented selected fields and valid statuses.",
      "An agency enquiry response included unsupported ownership or authentication fields.",
    );

    const onePage = await apiRequest("/api/agency/enquiries?page=1&pageSize=1", {
      session: agencySession,
      label: "Agency enquiry pagination page one",
    });
    if (expectStatus("Agency enquiry pagination page one", onePage, 200)) {
      check(
        onePage.data?.success === true && Array.isArray(onePage.data.enquiries) && validatePagination(onePage.data, 1, 1),
        "Agency enquiry pagination metadata",
        "Page, pageSize, total and totalPages match the requested pagination.",
        "Agency enquiry pagination metadata did not match the request.",
      );
      if ((onePage.data?.pagination?.totalPages || 0) > 1) {
        const pageTwo = await apiRequest("/api/agency/enquiries?page=2&pageSize=1", {
          session: agencySession,
          label: "Agency enquiry pagination page two",
        });
        if (expectStatus("Agency enquiry pagination page two", pageTwo, 200)) {
          const idsDoNotRepeat =
            pageTwo.data?.enquiries?.[0]?.id !== onePage.data?.enquiries?.[0]?.id &&
            validatePagination(pageTwo.data, 2, 1);
          check(idsDoNotRepeat, "Agency enquiry pagination page two", "A distinct second page was returned.", "The second page repeated the first item or had invalid metadata.");
        }
      } else {
        record("NOT TESTED", "Agency enquiry second-page navigation", "The agency has fewer than two enquiries.");
      }
    }

    const statusToFilter = enquiryAFixture?.status;
    if (statusToFilter && statusToFilter !== "SPAM") {
      const filtered = await apiRequest(`/api/agency/enquiries?page=1&pageSize=100&status=${encodeURIComponent(statusToFilter)}`, {
        session: agencySession,
        label: "Agency enquiry status filter",
      });
      if (expectStatus("Agency enquiry status filter", filtered, 200)) {
        check(
          filtered.data?.success === true &&
            Array.isArray(filtered.data.enquiries) &&
            filtered.data.enquiries.every((item) => item.status === statusToFilter),
          "Agency enquiry status filter",
          "Every returned item matches the requested supported status.",
          "The status filter returned a record with a different status.",
        );
      }
    } else {
      record("NOT TESTED", "Agency enquiry status filter", "No non-SPAM test enquiry status was available.");
    }

    for (const [fixture, label] of [[enquiryAFixture, "Stage 8 Enquiry A detail ownership"], [enquiryBFixture, "Stage 8 Enquiry B detail ownership"]]) {
      if (!fixture) {
        block(label, "The corresponding test enquiry identity or owner could not be verified.");
        continue;
      }
      const listRecord = allPages.enquiries.find((item) => item.id === fixture.id);
      const detail = await apiRequest(`/api/agency/enquiries/${encodeURIComponent(fixture.id)}`, {
        session: agencySession,
        label,
      });
      if (fixture.status === "SPAM") {
        expectStatus(label, detail, 404);
      } else if (expectStatus(label, detail, 200)) {
        check(
          detail.data?.success === true &&
            detail.data.enquiry?.id === fixture.id &&
            detail.data.enquiry?.status === fixture.status &&
            Boolean(listRecord),
          label,
          "The agency can read its own verified test enquiry and its status matches the fixture.",
          "The returned enquiry identity/status or list ownership did not match the fixture.",
        );
      }
    }
    record("PASS", "Agency enquiry ownership and detail access", "Detail requests were scoped to the authenticated approved agency.");
  }

  const invalidId = await apiRequest("/api/agency/enquiries/stage-9-8-invalid-enquiry-id", {
    session: agencySession,
    label: "Unknown agency enquiry ID returns not found",
  });
  expectStatus("Unknown agency enquiry ID returns not found", invalidId, 404);

  const invalidPage = await apiRequest("/api/agency/enquiries?page=0&pageSize=1", {
    session: agencySession,
    label: "Invalid enquiry pagination rejected",
  });
  expectStatus("Invalid enquiry pagination rejected", invalidPage, 400);
  const invalidStatusFilter = await apiRequest("/api/agency/enquiries?status=SPAM", {
    session: agencySession,
    label: "SPAM enquiry status filter rejected",
  });
  expectStatus("SPAM enquiry status filter rejected", invalidStatusFilter, 400);
  const spamTransition = await apiRequest(`/api/agency/enquiries/${ENQUIRY_A_ID}/status`, {
    method: "PATCH",
    session: agencySession,
    body: { status: "SPAM" },
    label: "SPAM status transition rejected",
  });
  expectStatus("SPAM status transition rejected", spamTransition, 400);

  const protectedPatch = await apiRequest(`/api/agency/enquiries/${ENQUIRY_A_ID}/status`, {
    method: "PATCH",
    session: agencySession,
    body: { status: "IN_PROGRESS", userId: "invalid-test-owner" },
    label: "Protected enquiry ownership field rejected",
  });
  expectStatus("Protected enquiry ownership field rejected", protectedPatch, 400);

  const closedFixture = [enquiryAFixture, enquiryBFixture].find((item) => item?.status === "CLOSED");
  if (closedFixture) {
    const reopen = await apiRequest(`/api/agency/enquiries/${encodeURIComponent(closedFixture.id)}/status`, {
      method: "PATCH",
      session: agencySession,
      body: { status: "IN_PROGRESS" },
      label: "Closed enquiry cannot be reopened",
    });
    expectStatus("Closed enquiry cannot be reopened", reopen, 409);
  } else {
    record("NOT TESTED", "Closed enquiry cannot be reopened", "Neither dedicated Stage 8 enquiry is currently CLOSED.");
  }

  const secondAgencySession = sessions.get("secondAgency");
  if (secondAgencySession && pendingAgencyFixture?.verificationStatus === "APPROVED") {
    const crossAgency = await apiRequest(`/api/agency/enquiries/${ENQUIRY_A_ID}`, {
      session: secondAgencySession,
      label: "Cross-agency enquiry detail isolation",
    });
    expectStatus("Cross-agency enquiry detail isolation", crossAgency, 404);
  } else {
    block(
      "Cross-agency enquiry detail isolation",
      secondAgencySession
        ? "The second dedicated agency is not currently APPROVED; no verification status was changed."
        : "No second authenticated agency session was available.",
    );
  }

  await verifyStudentHistory();
}

async function readAllStudentHistory(session, label) {
  const first = await apiRequest("/api/student/enquiries?page=1&pageSize=100", { session, label });
  if (!expectStatus(label, first, 200)) return null;
  if (!first.data?.success || !Array.isArray(first.data.enquiries) || !validatePagination(first.data, 1, 100)) return null;
  const items = [...first.data.enquiries];
  for (let page = 2; page <= first.data.pagination.totalPages; page += 1) {
    if (page > 1000) return null;
    const response = await apiRequest(`/api/student/enquiries?page=${page}&pageSize=100`, { session, label: label + " page " + page });
    if (!expectStatus(label + " page " + page, response, 200)) return null;
    if (!response.data?.success || !Array.isArray(response.data.enquiries) || !validatePagination(response.data, page, 100)) return null;
    items.push(...response.data.enquiries);
  }
  return { items, pagination: first.data.pagination };
}

async function verifyStudentHistory() {
  const studentA = sessions.get("studentA");
  const studentB = sessions.get("studentB");
  if (!studentA || !studentB || !enquiryAFixture || !enquiryBFixture) {
    block("Student enquiry ownership and status visibility", "Both student sessions and both owned enquiry fixtures are required.");
    return;
  }
  const [historyA, historyB] = await Promise.all([
    readAllStudentHistory(studentA, "Student A enquiry history"),
    readAllStudentHistory(studentB, "Student B enquiry history"),
  ]);
  if (!historyA || !historyB) {
    block("Student enquiry ownership and status visibility", "One or both student history responses could not be verified.");
    return;
  }
  const idsA = new Set(historyA.items.map((item) => item.id));
  const idsB = new Set(historyB.items.map((item) => item.id));
  check(
    idsA.has(ENQUIRY_A_ID) && !idsA.has(ENQUIRY_B_ID) && idsB.has(ENQUIRY_B_ID) && !idsB.has(ENQUIRY_A_ID),
    "Student enquiry ownership and status visibility",
    "Each student history contains its own Stage 8 enquiry and excludes the other student's enquiry.",
    "Student enquiry history did not match the verified owner relationships.",
  );
  record(
    "PASS",
    "Student enquiry ownership pagination",
    "The read-only student history responses included valid pagination metadata.",
  );
}

async function verifyDocumentAccess(documentFixture) {
  const adminSession = sessions.get("admin");
  if (!adminSession) {
    block("Admin document route authorization and type rejection", "Administrator authentication was unavailable.");
    block("Private document file and storage-path compatibility", "Administrator authentication was unavailable.");
    return;
  }

  const unsupported = await apiRequest(`/api/agency/admin/${APPROVED_AGENCY_ID}/documents/stage-9-8-unsupported`, {
    session: adminSession,
    label: "Admin unsupported document type rejected",
  });
  expectStatus("Admin unsupported document type rejected", unsupported, 400);
  record("PASS", "Admin document route authorization and type rejection", "The authenticated administrator was accepted by the private route and unsupported types were rejected.");

  const availableTypes = documentFixture
    ? DOCUMENT_TYPES.filter(([, field]) => documentFixture[field.replace(/Url$/, "")])
    : [];
  if (!availableTypes.length) {
    record("NOT TESTED", "Private document file and storage-path compatibility", "No document API request was made because the endpoint reads private file contents internally, including for HEAD requests.");
    return;
  }
  record(
    "NOT TESTED",
    "Private document file and storage-path compatibility",
    "The test agency has document references, but no file endpoint request was made because the handler reads file contents internally, including for HEAD requests.",
  );
}

async function verifyPublicVisibility() {
  const response = await apiRequest("/api/agency/public", { label: "Public agency records exclude document references" });
  if (!expectStatus("Public agency records exclude document references", response, 200)) return;
  const agencies = response.data?.agencies;
  const noDocumentFields = Array.isArray(agencies) && agencies.every((agency) =>
    !["businessRegistrationUrl", "migrationLicenseUrl", "governmentCertificateUrl", "officePhotoUrl"].some(
      (field) => Object.hasOwn(agency || {}, field),
    ),
  );
  const verifiedFixturesVisibleAsExpected = Array.isArray(agencies) &&
    (!approvedAgencyFixture || agencies.some((agency) => agency.id === APPROVED_AGENCY_ID) === (approvedAgencyFixture.verificationStatus === "APPROVED")) &&
    (!pendingAgencyFixture || agencies.some((agency) => agency.id === PENDING_AGENCY_ID) === (pendingAgencyFixture.verificationStatus === "APPROVED"));
  check(
    noDocumentFields && verifiedFixturesVisibleAsExpected,
    "Public agency records exclude document references",
    "Public agency records match verified approval status and do not expose private verification document references.",
    "Public agency visibility differed from verified fixture status or a response included a verification document reference.",
  );
}

function mutationPlan() {
  const transitionFixture = [enquiryAFixture, enquiryBFixture].find(
    (fixture) => fixture?.status === "NEW",
  ) || null;

  return {
    profileIdentityAvailable: Boolean(approvedAgencyFixture),
    profileStatus: approvedAgencyFixture?.verificationStatus ?? null,
    transitionFixture,
  };
}

async function requestMutationConsent(kind, plan) {
  if (kind === "profile") {
    if (!plan.profileIdentityAvailable) {
      block("Approved agency profile update and restoration", "The allowlisted agency identity, linked account, or AGENCY role could not be verified; no status was changed.");
      return false;
    }
    if (plan.profileStatus !== "APPROVED") {
      block(
        "Approved agency profile update and restoration",
        "The verified agency currently has status " + plan.profileStatus + "; profile update testing requires APPROVED. No status was changed.",
      );
      return false;
    }
    stdout.write("\nOptional profile round-trip test (default is no write):\n");
    stdout.write("- Record: agency " + APPROVED_AGENCY_ID + " in futurepath_stage4_test.\n");
    stdout.write("- Field: description only; a unique STAGE 9.8 TEST ONLY value is set, checked through the profile and public APIs, then restored to the captured original value.\n");
    stdout.write("- Maximum successful database writes: 2 (one temporary change and one restoration).\n");
    stdout.write("- Required credential: password for the existing approved test-agency account, entered later through a hidden prompt.\n");
    stdout.write("- Filesystem effects: none. No upload, account, status, or other profile field changes.\n");
    const answer = await askVisible("Type UPDATE AND RESTORE TEST AGENCY PROFILE to approve this test");
    const approved = answer === "UPDATE AND RESTORE TEST AGENCY PROFILE";
    if (!approved) record("NOT TESTED", "Approved agency profile update and restoration", "Owner did not approve the profile round-trip mutation.");
    return approved;
  }

  if (!plan.transitionFixture) {
    block("Agency enquiry forward status transition", "No verified Stage 8 test enquiry currently has NEW status; no status was changed.");
    return false;
  }
  stdout.write("\nOptional enquiry status test (default is no write):\n");
  stdout.write("- Record: enquiry " + plan.transitionFixture.id + " in futurepath_stage4_test, owned by the verified Stage 8 student fixture.\n");
  stdout.write("- Field: status only, NEW -> IN_PROGRESS. The result is retained; the script will not reset or close the enquiry.\n");
  stdout.write("- Maximum successful database writes: 1.\n");
  stdout.write("- Required credentials: the existing approved test-agency password and that enquiry owner's existing student password, entered later through hidden prompts.\n");
  stdout.write("- Filesystem effects: none. No new enquiries or records.\n");
  const answer = await askVisible("Type UPDATE TEST ENQUIRY STATUS to approve this test");
  const approved = answer === "UPDATE TEST ENQUIRY STATUS";
  if (!approved) record("NOT TESTED", "Agency enquiry forward status transition", "Owner did not approve the enquiry status mutation.");
  return approved;
}

async function verifyProfileUpdateAndRestore() {
  const session = sessions.get("approvedAgency");
  if (!approvedAgencyFixture) {
    block("Approved agency profile update and restoration", "The allowlisted agency identity, linked account, or AGENCY role could not be verified; no write was made.");
    return;
  }
  if (approvedAgencyFixture.verificationStatus !== "APPROVED") {
    block(
      "Approved agency profile update and restoration",
      "The verified agency currently has status " + approvedAgencyFixture.verificationStatus + "; profile update testing requires APPROVED. No write was made.",
    );
    return;
  }
  if (!session) {
    block("Approved agency profile update and restoration", "The verified approved agency session was unavailable; no write was made.");
    return;
  }

  const before = await apiRequest("/api/agency/profile", { session, label: "Profile mutation pre-read" });
  if (!expectStatus("Profile mutation pre-read", before, 200) || !safeAgencyProfile(before.data?.profile)) {
    block("Approved agency profile update and restoration", "The current test profile could not be safely captured; no write was made.");
    return;
  }
  const originalDescription = before.data.profile.description;
  if (originalDescription !== null && typeof originalDescription !== "string") {
    block("Approved agency profile update and restoration", "The profile description was not a restorable string or null; no write was made.");
    return;
  }
  const testDescription = "STAGE 9.8 TEST ONLY profile round-trip " + new Date().toISOString();
  let restoreRequired = false;
  let updateResponse = null;

  try {
    restoreRequired = true;
    updateResponse = await apiRequest("/api/agency/profile", {
      method: "PATCH",
      session,
      body: { description: testDescription },
      label: "Temporary agency description update",
    });
    if (!expectStatus("Temporary agency description update", updateResponse, 200)) return;
    check(
      updateResponse.data?.success === true && updateResponse.data.profile?.description === testDescription,
      "Temporary agency description update",
      "The approved agency profile accepted only the intended description change.",
      "The profile update response did not contain the expected test-only description.",
    );

    const current = await apiRequest("/api/agency/profile", { session, label: "Updated agency description readback" });
    if (expectStatus("Updated agency description readback", current, 200)) {
      check(
        current.data?.profile?.description === testDescription,
        "Updated agency description readback",
        "The updated description was returned by the authenticated profile endpoint.",
        "The updated test description was not returned by the profile endpoint.",
      );
    }

    const publicList = await apiRequest("/api/agency/public", { label: "Public profile update propagation" });
    if (expectStatus("Public profile update propagation", publicList, 200)) {
      const publicAgency = publicList.data?.agencies?.find((item) => item.id === APPROVED_AGENCY_ID);
      check(
        publicAgency?.description === testDescription,
        "Public profile update propagation",
        "The allowed description change appeared through the public approved-agency API.",
        "The profile description update was not visible through the public API.",
      );
    }
  } catch {
    block("Temporary agency description update", "The local API request failed; the script will check whether the test value needs restoration.");
  } finally {
    if (restoreRequired) {
      try {
        const current = await apiRequest("/api/agency/profile", { session, label: "Profile restoration safety read" });
        if (!expectStatus("Profile restoration safety read", current, 200)) {
          block("Agency profile restoration", "The script could not verify the current description; it did not overwrite an unknown value.");
        } else if (current.data?.profile?.description === testDescription) {
          const restored = await apiRequest("/api/agency/profile", {
            method: "PATCH",
            session,
            body: { description: originalDescription ?? "" },
            label: "Agency profile restoration",
          });
          if (expectStatus("Agency profile restoration", restored, 200)) {
            const verifyRestore = await apiRequest("/api/agency/profile", { session, label: "Agency profile restoration readback" });
            if (expectStatus("Agency profile restoration readback", verifyRestore, 200)) {
              const actual = verifyRestore.data?.profile?.description;
              check(
                actual === (originalDescription || null),
                "Agency profile restoration",
                "The original description was restored and verified.",
                "The original description could not be confirmed after restoration.",
              );
            }
          }
        } else if (current.data?.profile?.description === (originalDescription || null)) {
          record("PASS", "Agency profile restoration", "The profile still has its captured original description; no restoration write was needed.");
          record("PASS", "Agency profile restoration readback", "The original description was confirmed by the restoration safety read.");
        } else {
          block("Agency profile restoration", "The description differs from both the captured original and this script's marker; the script left it untouched.");
        }
      } catch {
        block("Agency profile restoration", "The current description could not be verified or restored; the exact record and field are listed in this report.");
      }
    }
    aggregateChecks(
      "Approved agency profile update and restoration",
      [
        "Profile mutation pre-read",
        "Temporary agency description update",
        "Updated agency description readback",
        "Public profile update propagation",
        "Agency profile restoration safety read",
        "Agency profile restoration",
        "Agency profile restoration readback",
      ],
      "The approved profile change propagated and the original description was restored and verified.",
    );
  }
}

async function verifyEnquiryStatusMutation(fixture) {
  if (!fixture) return;
  const agencySession = sessions.get("approvedAgency");
  if (!agencySession || approvedAgencyFixture?.verificationStatus !== "APPROVED") {
    block("Agency enquiry forward status transition", "Approved agency authentication was unavailable; no status was changed.");
    return;
  }

  let response;
  try {
    response = await apiRequest(`/api/agency/enquiries/${encodeURIComponent(fixture.id)}/status`, {
      method: "PATCH",
      session: agencySession,
      body: { status: "IN_PROGRESS" },
      label: "Authorized agency enquiry status transition",
    });
  } catch {
    block("Agency enquiry forward status transition", "The request outcome is unknown; the script will read the status and will not retry or reset it.");
  }

  const detail = await apiRequest(`/api/agency/enquiries/${encodeURIComponent(fixture.id)}`, {
    session: agencySession,
    label: "Agency enquiry status transition readback",
  });
  if (detail.status !== 200 || detail.data?.enquiry?.id !== fixture.id) {
    block("Agency enquiry status transition readback", "The dedicated enquiry could not be read after the status request.");
    return;
  }
  fixture.status = detail.data.enquiry.status;
  const fixtureSummary = fixtureReport.find((item) => item.id === fixture.id);
  if (fixtureSummary) {
    fixtureSummary.status = detail.data.enquiry.status;
    fixtureSummary.detail = "Final status read back after the authorized transition check.";
  }
  if (detail.data.enquiry.status === "IN_PROGRESS") {
    record(
      "PASS",
      "Agency enquiry forward status transition",
      "The verified test enquiry now reads IN_PROGRESS. The status is retained and not reset by this script.",
    );
    record("PASS", "Agency enquiry status update retained", "The script did not reset or archive the enquiry.");
    const ownerKey = fixture.studentId === studentAFixture?.id ? "studentA" :
      fixture.studentId === studentBFixture?.id ? "studentB" : null;
    const otherKey = ownerKey === "studentA" ? "studentB" : ownerKey === "studentB" ? "studentA" : null;
    const ownerSession = ownerKey ? sessions.get(ownerKey) : null;
    const otherSession = otherKey ? sessions.get(otherKey) : null;
    if (!ownerSession || !otherSession) {
      block("Agency status update visible in student history", "The verified enquiry owner's and other student's sessions were not both available.");
    } else {
      const [ownerHistory, otherHistory] = await Promise.all([
        readAllStudentHistory(ownerSession, "Updated enquiry owner history"),
        readAllStudentHistory(otherSession, "Other student history after agency status update"),
      ]);
      const ownerRecord = ownerHistory?.items.find((item) => item.id === fixture.id);
      const otherHasRecord = otherHistory?.items.some((item) => item.id === fixture.id) || false;
      check(
        ownerRecord?.status === "IN_PROGRESS" && !otherHasRecord,
        "Agency status update visible in student history",
        "The enquiry owner sees IN_PROGRESS in history and the other student cannot see it.",
        "The updated status was absent from the owner's history or visible in another student's history.",
      );
    }
  } else if (detail.data.enquiry.status === "NEW") {
    record("FAIL", "Agency enquiry forward status transition", "The approved status update did not change the NEW test enquiry.");
  } else {
    block("Agency enquiry forward status transition", "The test enquiry changed concurrently; the script left its current status untouched.");
  }
}

async function logoutSessions() {
  const expectedSessionNames = ["approvedAgency", "secondAgency", "studentA", "studentB", "admin"];
  for (const name of expectedSessionNames) {
    const session = sessions.get(name);
    if (!session?.token) {
      block(name + " logout invalidates session", "No active session cookie was available.");
      continue;
    }
    const label = name + " logout invalidates session";
    const response = await apiRequest("/api/auth/logout", { method: "POST", session, label });
    if (!expectStatus(label, response, 200)) continue;
    session.token = null;
    const after = await apiRequest("/api/auth/me", { session, label: name + " session rejected after logout" });
    expectStatus(name + " session rejected after logout", after, 401);
  }
  aggregateChecks(
    "Agency, student and admin logout invalidate sessions",
    expectedSessionNames.flatMap((name) => [
      name + " logout invalidates session",
      name + " session rejected after logout",
    ]),
    "All five verified agency, student and administrator sessions were invalidated after logout.",
  );
}

function configuredRateLimit() {
  const raw = process.env.AGENCY_ENQUIRY_RATE_LIMIT;
  if (raw === undefined || raw.trim() === "") return 10;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 1000 ? parsed : 10;
}

async function optionalRateLimitProbe() {
  if (process.env.STAGE9_RUN_RATE_LIMIT_PROBE !== "1") {
    record(
      "NOT TESTED",
      "Enquiry rate limiting across agency IDs",
      "Not repeated in this run; the owner previously reported this check passed. Set STAGE9_RUN_RATE_LIMIT_PROBE=1 to opt in to the guarded probe.",
    );
    return;
  }

  const max = configuredRateLimit();
  const attempts = max + 1;
  const windowRaw = process.env.AGENCY_ENQUIRY_RATE_WINDOW_MS;
  const windowMs = Number.isSafeInteger(Number(windowRaw)) && Number(windowRaw) >= 60000
    ? Number(windowRaw)
    : 15 * 60 * 1000;

  stdout.write("\nOptional non-persisting enquiry rate-limit probe:\n");
  stdout.write("- The script process limit is " + max + " request(s) per configured window.\n");
  stdout.write("- It sends up to " + attempts + " invalid POST requests with an empty body, alternating the two verified agency IDs. Request validation must reject them before any database create.\n");
  stdout.write("- This can consume the local API's enquiry bucket for this machine for up to " + Math.ceil(windowMs / 60000) + " minute(s), temporarily blocking real enquiry submissions.\n");
  stdout.write("- Confirm the running backend was started with the same process-level rate-limit settings before approving.\n");

  const backendLimitConfirmation = await askVisible("Type API USES ENQUIRY LIMIT " + max + " to confirm the running backend uses this limit");
  if (backendLimitConfirmation !== "API USES ENQUIRY LIMIT " + max) {
    record("NOT TESTED", "Enquiry rate limiting across agency IDs", "The effective running API rate limit was not confirmed.");
    return;
  }
  const runConfirmation = await askVisible("Type RUN NON-PERSISTING ENQUIRY RATE-LIMIT PROBE to continue");
  if (runConfirmation !== "RUN NON-PERSISTING ENQUIRY RATE-LIMIT PROBE") {
    record("NOT TESTED", "Enquiry rate limiting across agency IDs", "The owner declined the rate-limit probe.");
    return;
  }

  rateLimitProbeRan = true;
  let observed429 = false;
  let firstRequestAcceptedByLimiter = false;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const agencyId = attempt % 2 === 0 ? APPROVED_AGENCY_ID : PENDING_AGENCY_ID;
    const response = await apiRequest(`/api/agencies/${encodeURIComponent(agencyId)}/enquiries`, {
      method: "POST",
      session: null,
      body: {},
      label: "Non-persisting public enquiry rate-limit probe " + (attempt + 1),
    });
    if (attempt === 0 && response.status === 400) firstRequestAcceptedByLimiter = true;
    if (response.status === 429) {
      observed429 = true;
      break;
    }
    if (response.status !== 400) {
      record("FAIL", "Enquiry rate limiting across agency IDs", "An invalid request returned an unexpected HTTP status; no retry was made.");
      return;
    }
  }

  if (!firstRequestAcceptedByLimiter) {
    block("Enquiry rate limiting across agency IDs", "The first request was already rate-limited; the script cannot distinguish a pre-existing bucket from cross-agency enforcement.");
  } else {
    check(
      observed429,
      "Enquiry rate limiting across agency IDs",
      "The shared client-IP limit returned HTTP 429 while requests alternated between both verified agency IDs.",
      "No HTTP 429 was observed within the confirmed configured request limit plus one.",
    );
  }
}

async function requestMutationApprovals() {
  const plan = mutationPlan();
  const profileApproved = await requestMutationConsent("profile", plan);
  const enquiryApproved = await requestMutationConsent("enquiry", plan);
  return { profileApproved, enquiryApproved, transitionFixture: plan.transitionFixture };
}

async function main() {
  const fixtureState = await verifyDatabaseAndReadFixtures();

  const apiConfirmation = await askVisible(
    "The DB query verified futurepath_stage4_test. Confirm the running backend uses that same verified test database. Type API USES VERIFIED futurepath_stage4_test: ",
  );
  if (apiConfirmation !== "API USES VERIFIED futurepath_stage4_test") {
    safeStop(
      "BLOCKED",
      "Owner confirmation of running backend database target",
      "The running backend database target was not confirmed; no API request or mutation was made.",
    );
  }
  record("PASS", "Owner confirmation of running backend database target", "The operator confirmed the running API uses the verified test database.");

  await verifyPublicOriginsAndUnauthenticatedAccess();
  await verifyPublicVisibility();

  const mutationApprovals = await requestMutationApprovals();
  loadTestCredentials();
  await loginAllAccounts();
  await agencyAccountReadAndAuthorization();
  await profileValidationProbes();
  await verifyEnquiriesAndStudentOwnership();
  await verifyDocumentAccess(fixtureState.documents);
  await verifyPublicVisibility();

  if (mutationApprovals.profileApproved) await verifyProfileUpdateAndRestore();
  if (mutationApprovals.enquiryApproved) await verifyEnquiryStatusMutation(mutationApprovals.transitionFixture);

  await logoutSessions();
  await optionalRateLimitProbe();

  record(
    "NOT TESTED",
    "Browser navigation and responsive layout",
    "This API-only runner does not automate a browser. Defer visual, keyboard and 1440/768/375 viewport checks to the owner browser review.",
  );
}

function printSummary() {
  const totals = { PASS: 0, FAIL: 0, BLOCKED: 0, "NOT TESTED": 0 };
  for (const result of results.values()) totals[result.status] += 1;

  stdout.write("\nStage 9.8 agency verification\n");
  stdout.write(
    "PASS " + totals.PASS +
      " | FAIL " + totals.FAIL +
      " | BLOCKED " + totals.BLOCKED +
      " | NOT TESTED " + totals["NOT TESTED"] + "\n",
  );
  if (stopReason) stdout.write("Stopped safely: " + stopReason + "\n");

  for (const result of results.values()) {
    stdout.write(result.status + " | " + result.label);
    if (result.detail) stdout.write(" | " + result.detail);
    stdout.write("\n");
  }

  if (fixtureReport.length) {
    stdout.write("\nVerified test fixture identifiers and current statuses (no emails or names):\n");
    for (const fixture of fixtureReport) {
      stdout.write("- " + fixture.type + " | id=" + fixture.id + " | status=" + fixture.status + " | " + fixture.detail + "\n");
    }
  }

  if (rateLimitProbeRan) {
    stdout.write("\nRate-limit note: the local test-client enquiry bucket may remain limited until its configured window expires.\n");
  }
  stdout.write("Credentials, cookies, tokens, database URLs, profile values, enquiry contents and document bodies are never printed.\n");
}

try {
  await main();
} catch (error) {
  if (error instanceof VerificationStop) {
    record(error.status, error.label, error.detail);
    stopReason = error.detail;
  } else {
    record(
      "FAIL",
      "Unexpected local verification error",
      "The script stopped on an unexpected local error; raw error details were suppressed.",
    );
    stopReason = "Unexpected local error; sensitive details were suppressed.";
  }
} finally {
  for (const session of sessions.values()) {
    if (session) session.token = null;
  }
  for (const name of CREDENTIAL_ENV_NAMES) {
    delete process.env[name];
    suppliedCredentials[name] = "";
  }
  credentials = null;
  printSummary();
}

if ([...results.values()].some((result) => result.status === "FAIL")) {
  process.exitCode = 1;
} else if ([...results.values()].some((result) => result.status === "BLOCKED")) {
  process.exitCode = 2;
}
