import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";

const EXPECTED_BRANCH = "feature/codex-development";
const EXPECTED_DATABASE = "futurepath_stage4_test";
const AGENCIES = [
  { id: "cmxr3o4zm0007mjfw8whp9b7m", label: "Approved agency", expectedStatus: "APPROVED" },
  { id: "cmxr3o4zy000amjfwrv41ays3", label: "Pending agency", expectedStatus: "PENDING" },
];
const STUDENTS = [
  { id: "cmxt0xa4t0000mja8k9qev4cp", label: "Student A" },
  { id: "cmxt0xan00001mja8ybb74p3m", label: "Student B" },
];
const ALLOWED_AGENCY_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const SECRET_ENV_NAMES = [
  "STAGE9_AGENCY_A_PASSWORD",
  "STAGE9_AGENCY_B_PASSWORD",
  "STAGE9_STUDENT_A_PASSWORD",
  "STAGE9_STUDENT_B_PASSWORD",
  "STAGE9_NEW_AGENCY_PASSWORD",
];
const secrets = Object.fromEntries(
  SECRET_ENV_NAMES.map((name) => [name, process.env[name] ?? ""]),
);
for (const name of SECRET_ENV_NAMES) delete process.env[name];

const mode = process.env.STAGE9_MODE ?? "diagnose";
const resetAgencyId = process.env.STAGE9_RESET_AGENCY_ID ?? "";
delete process.env.STAGE9_MODE;
delete process.env.STAGE9_RESET_AGENCY_ID;

const results = [];
let prisma;

class SafeStop extends Error {
  constructor(status, label, detail) {
    super("Safe credential operation stopped.");
    this.status = status;
    this.label = label;
    this.detail = detail;
  }
}

class ResetGuardFailure extends Error {
  constructor() {
    super("Reset safety conditions changed.");
  }
}

function report(status, label, detail) {
  results.push({ status, label, detail });
}

function stop(status, label, detail) {
  throw new SafeStop(status, label, detail);
}

function validateModeAndResetTarget() {
  if (mode !== "diagnose" && mode !== "reset") {
    stop("BLOCKED", "Operation mode", "Only diagnose and reset modes are supported.");
  }
  const allowedIds = new Set(AGENCIES.map((agency) => agency.id));
  if (mode === "diagnose" && resetAgencyId) {
    stop("BLOCKED", "Reset target", "A reset target was supplied in read-only diagnose mode.");
  }
  if (mode === "reset" && !allowedIds.has(resetAgencyId)) {
    stop("BLOCKED", "Reset target", "Reset mode requires one of the two exact allowlisted agency IDs.");
  }
}

function currentBranch() {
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

function validateProcessDatabaseUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    stop("BLOCKED", "Process database URL", "DATABASE_URL is missing from this process; no .env fallback is used.");
  }

  let parsed;
  let databaseName;
  try {
    parsed = new URL(raw);
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch {
    stop("BLOCKED", "Process database URL", "DATABASE_URL is invalid; no database connection was opened.");
  }

  const localHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
  const validProtocol = parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";
  if (
    !validProtocol ||
    !localHosts.has(parsed.hostname.toLowerCase()) ||
    parsed.searchParams.has("host") ||
    parsed.searchParams.has("hostaddr")
  ) {
    stop("BLOCKED", "Process database URL", "Only a direct local PostgreSQL host is permitted; no connection was opened.");
  }
  if (databaseName !== EXPECTED_DATABASE || databaseName === "agency_db") {
    stop("BLOCKED", "Process database URL", "Only futurepath_stage4_test is permitted; no connection was opened.");
  }
  report("PASS", "Process database URL", "The process-level URL targets local futurepath_stage4_test.");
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

function verifyAgencyFixture(agency, row) {
  const label = agency.label;
  if (!row) {
    report("FAIL", label + " fixture record", "The exact allowlisted agency record is missing.");
    return { valid: false, row: null };
  }

  const linked = Boolean(
    typeof row.userId === "string" && row.user?.id === row.userId,
  );
  const correctRole = linked && row.user.role === "AGENCY";
  const supportedStatus = ALLOWED_AGENCY_STATUSES.has(row.verificationStatus);
  const expectedStatus = row.verificationStatus === agency.expectedStatus;

  report("PASS", label + " fixture record", "The exact allowlisted agency ID exists.");
  report(
    linked ? "PASS" : "FAIL",
    label + " linked account relationship",
    linked ? "The agency relation resolves to its stored userId." : "The agency does not have a resolvable linked User record.",
  );
  if (!linked) {
    report("BLOCKED", label + " linked account role", "The role cannot be checked without a resolved user relation.");
  } else {
    report(
      correctRole ? "PASS" : "FAIL",
      label + " linked account role",
      correctRole ? "The linked User has the AGENCY role." : "The linked User does not have the AGENCY role; no account was changed.",
    );
  }

  if (!supportedStatus) {
    report("FAIL", label + " verification status", "The record has an unsupported verification status; no status was changed.");
  } else if (!expectedStatus) {
    report(
      "BLOCKED",
      label + " verification status",
      "Current status is " + row.verificationStatus + "; expected " + agency.expectedStatus + ". No status was changed.",
    );
  } else {
    report("PASS", label + " verification status", "The expected " + agency.expectedStatus + " status is present.");
  }

  return { valid: linked && correctRole && supportedStatus && expectedStatus, row };
}

function verifyStudentFixture(student, row) {
  if (!row) {
    report("FAIL", student.label + " fixture identity", "The exact allowlisted student account is missing.");
    return false;
  }
  const valid = isTestStudent(row);
  report(
    valid ? "PASS" : "FAIL",
    student.label + " fixture identity",
    valid
      ? "The allowlisted account is a TEST ONLY USER with a reserved .test email domain."
      : "The account did not meet the TEST ONLY USER safeguards; its password was not checked.",
  );
  return valid;
}

async function verifyDatabaseAndReadFixtures() {
  if (currentBranch() !== EXPECTED_BRANCH) {
    stop("BLOCKED", "Git branch", "The tool only runs on feature/codex-development; no database connection was opened.");
  }
  report("PASS", "Git branch", "Current branch is feature/codex-development.");
  validateProcessDatabaseUrl();

  try {
    const prismaModule = await import("../src/lib/prisma.js");
    prisma = prismaModule.default;
    const identity = await prisma.$queryRaw`SELECT current_database() AS database_name`;
    if (identity[0]?.database_name !== EXPECTED_DATABASE) {
      stop("BLOCKED", "Database identity", "current_database() did not return futurepath_stage4_test; no fixture query was made.");
    }
    report("PASS", "Database identity", "SELECT current_database() verified futurepath_stage4_test.");

    const [agencyRows, studentRows] = await Promise.all([
      Promise.all(AGENCIES.map((agency) => prisma.agency.findUnique({
        where: { id: agency.id },
        select: {
          id: true,
          userId: true,
          verificationStatus: true,
          user: { select: { id: true, role: true, password: true } },
        },
      }))),
      Promise.all(STUDENTS.map((student) => prisma.user.findUnique({
        where: { id: student.id },
        select: { id: true, name: true, email: true, role: true, password: true },
      }))),
    ]);

    const agencies = new Map();
    AGENCIES.forEach((agency, index) => {
      agencies.set(agency.id, verifyAgencyFixture(agency, agencyRows[index]));
    });
    const students = new Map();
    STUDENTS.forEach((student, index) => {
      students.set(student.id, {
        valid: verifyStudentFixture(student, studentRows[index]),
        row: studentRows[index],
      });
    });
    return { agencies, students };
  } catch (error) {
    if (error instanceof SafeStop) throw error;
    stop("BLOCKED", "Read-only fixture lookup", "The test database query failed; sensitive details were suppressed.");
  }
}

async function comparePassword(label, supplied, hash, fixtureValid) {
  if (!fixtureValid) {
    report("BLOCKED", label, "The exact test account identity, role, or expected status was not verified.");
    return;
  }
  if (typeof supplied !== "string" || supplied.length === 0) {
    report("NOT TESTED", label, "No password was supplied through the hidden PowerShell prompt.");
    return;
  }
  if (typeof hash !== "string" || !hash) {
    report("FAIL", label, "The account has no usable password hash; the hash was not displayed.");
    return;
  }

  try {
    const matches = await bcrypt.compare(supplied, hash);
    report(matches ? "PASS" : "FAIL", label, matches ? "MATCH" : "MISMATCH");
  } catch {
    report("FAIL", label, "Password comparison failed; sensitive details were suppressed.");
  }
}

async function askVisible(question) {
  if (!stdin.isTTY) return null;
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

async function resetAgencyPassword(agency, fixtureState) {
  const target = fixtureState.agencies.get(agency.id);
  if (!target?.valid) {
    report("BLOCKED", "Agency password reset", "The target's exact ID, linked AGENCY role, and expected status were not verified; no write occurred.");
    return;
  }

  const newPassword = secrets.STAGE9_NEW_AGENCY_PASSWORD;
  if (typeof newPassword !== "string" || newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
    report("BLOCKED", "Agency password reset", "The hidden replacement password must be at least 8 characters and at most 72 UTF-8 bytes; no write occurred.");
    return;
  }

  stdout.write("\nOptional agency password reset (default is no write):\n");
  stdout.write("- Exact allowlisted agency ID: " + agency.id + "\n");
  stdout.write("- Verified linked role/status: AGENCY / " + agency.expectedStatus + "\n");
  stdout.write("- Only the linked User password hash will change. Agency profile, status, enquiries, and other User columns are preserved.\n");
  stdout.write("- Maximum writes: one parameterized password-column update. No email or notification is sent.\n");
  stdout.write("- Existing authentication cookies are not revoked by changing the password hash.\n");

  const confirmation = await askVisible("Type RESET AGENCY PASSWORD " + agency.id + " to approve this one-account reset: ");
  if (confirmation !== "RESET AGENCY PASSWORD " + agency.id) {
    report("NOT TESTED", "Agency password reset", "The exact owner confirmation was not entered; no write occurred.");
    return;
  }

  const newHash = await bcrypt.hash(newPassword, 12);
  try {
    await prisma.$transaction(async (tx) => {
      const identity = await tx.$queryRaw`SELECT current_database() AS database_name`;
      if (identity[0]?.database_name !== EXPECTED_DATABASE) throw new ResetGuardFailure();

      const rows = await tx.$queryRaw`
        SELECT a."id", a."userId", a."verificationStatus",
               u."id" AS "linkedUserId", u."role"
        FROM "Agency" AS a
        INNER JOIN "User" AS u ON u."id" = a."userId"
        WHERE a."id" = ${agency.id}
        FOR UPDATE OF a, u
      `;
      const current = rows[0];
      if (
        !current ||
        current.id !== agency.id ||
        current.userId !== current.linkedUserId ||
        current.role !== "AGENCY" ||
        current.verificationStatus !== agency.expectedStatus
      ) throw new ResetGuardFailure();

      const changed = await tx.$executeRaw`
        UPDATE "User"
        SET "password" = ${newHash}
        WHERE "id" = ${current.userId} AND "role" = 'AGENCY'
      `;
      if (changed !== 1) throw new ResetGuardFailure();

      const updated = await tx.user.findUnique({
        where: { id: current.userId },
        select: { password: true, role: true },
      });
      if (updated?.role !== "AGENCY" || !(await bcrypt.compare(newPassword, updated.password))) {
        throw new ResetGuardFailure();
      }
    });
    report("PASS", "Agency password reset", "One password hash was updated and verified for the confirmed allowlisted fixture.");
  } catch (error) {
    report(
      error instanceof ResetGuardFailure ? "BLOCKED" : "FAIL",
      "Agency password reset",
      error instanceof ResetGuardFailure
        ? "A database, relationship, role, or status precondition changed; the transaction made no update."
        : "The reset transaction failed; details were suppressed.",
    );
  }
}

async function main() {
  validateModeAndResetTarget();
  const fixtureState = await verifyDatabaseAndReadFixtures();

  for (let index = 0; index < AGENCIES.length; index += 1) {
    const agency = AGENCIES[index];
    const fixture = fixtureState.agencies.get(agency.id);
    await comparePassword(
      agency.label + " password hash comparison",
      secrets[index === 0 ? "STAGE9_AGENCY_A_PASSWORD" : "STAGE9_AGENCY_B_PASSWORD"],
      fixture?.row?.user?.password,
      fixture?.valid,
    );
  }

  for (let index = 0; index < STUDENTS.length; index += 1) {
    const student = STUDENTS[index];
    const fixture = fixtureState.students.get(student.id);
    await comparePassword(
      student.label + " password hash comparison",
      secrets[index === 0 ? "STAGE9_STUDENT_A_PASSWORD" : "STAGE9_STUDENT_B_PASSWORD"],
      fixture?.row?.password,
      fixture?.valid,
    );
  }

  if (mode === "reset") {
    const agency = AGENCIES.find((candidate) => candidate.id === resetAgencyId);
    await resetAgencyPassword(agency, fixtureState);
  } else {
    report("PASS", "Read-only mode", "No password reset or other database write was attempted.");
  }
}

function printResults() {
  const totals = { PASS: 0, FAIL: 0, BLOCKED: 0, "NOT TESTED": 0 };
  for (const item of results) totals[item.status] += 1;
  stdout.write("\nStage 9.8 credential diagnostic\n");
  stdout.write(
    "PASS " + totals.PASS +
      " | FAIL " + totals.FAIL +
      " | BLOCKED " + totals.BLOCKED +
      " | NOT TESTED " + totals["NOT TESTED"] + "\n",
  );
  for (const item of results) {
    stdout.write(item.status + " | " + item.label + " | " + item.detail + "\n");
  }
  stdout.write("Passwords and hashes are never printed.\n");
}

try {
  await main();
} catch (error) {
  if (error instanceof SafeStop) {
    report(error.status, error.label, error.detail);
  } else {
    report("FAIL", "Credential diagnostic", "The operation stopped safely; sensitive error details were suppressed.");
  }
} finally {
  for (const key of Object.keys(secrets)) secrets[key] = "";
  if (prisma) {
    try {
      await prisma.$disconnect();
    } catch {
      // Suppress connection details.
    }
  }
  printResults();
}

if (results.some((item) => item.status === "FAIL")) {
  process.exitCode = 1;
} else if (results.some((item) => item.status === "BLOCKED")) {
  process.exitCode = 2;
}
