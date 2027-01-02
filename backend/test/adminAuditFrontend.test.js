import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACTION_RESOURCE_TYPES,
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  buildAuditQuery,
  formatAuditAction,
  getApprovedMetadataEntries,
  localCalendarRangeToIso,
  shortAuditIdentifier,
  validateAuditFilters,
} from "../../src/pages/Admin/auditLogsUtils.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(testDirectory, "../..");
const readSource = (relativePath) => readFileSync(path.join(repositoryRoot, relativePath), "utf8");
const defaultFilters = {
  action: "",
  resourceType: "",
  outcome: "",
  actorUserId: "",
  resourceId: "",
  fromDate: "",
  toDate: "",
  pageSize: 25,
};

test("frontend audit action and resource mapping matches the backend registry exactly", () => {
  const service = readSource("backend/src/services/adminAudit.js");
  const registry = service.match(/const RESOURCE_BY_ACTION = Object\.freeze\(\{([\s\S]*?)\n\}\);/);
  assert.ok(registry, "backend action registry is present");
  const backendEntries = [...registry[1].matchAll(/^\s*"([^"]+)": "([A-Z_]+)",?\s*$/gm)]
    .map(([, action, resourceType]) => [action, resourceType]);
  assert.equal(backendEntries.length, 25);
  assert.deepEqual(Object.entries(ACTION_RESOURCE_TYPES), backendEntries);
  assert.deepEqual(AUDIT_ACTIONS, backendEntries.map(([action]) => action));
});

test("action labels stay readable while the API action value remains exact", () => {
  assert.equal(formatAuditAction("scam_report.priority.change"), "Scam Report · Priority · Change");
  assert.equal(formatAuditAction("unsupported.action"), "Unrecognized action");
});

test("audit filter validation accepts supported values and rejects unsupported combinations", () => {
  const now = new Date(2026, 5, 20, 12);
  assert.equal(validateAuditFilters({ ...defaultFilters, action: "course.archive", resourceType: "COURSE", outcome: "DENIED" }, now), "");
  assert.equal(validateAuditFilters({ ...defaultFilters, action: "course.archive", resourceType: "VISA" }, now), "The selected action does not apply to the selected resource type.");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, action: "made.up" }, now), "");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, outcome: "UNKNOWN" }, now), "");
  assert.ok(AUDIT_OUTCOMES.includes("SUCCEEDED"));
});

test("administrator and resource identifiers follow backend limits", () => {
  const now = new Date(2026, 5, 20, 12);
  assert.equal(validateAuditFilters({ ...defaultFilters, actorUserId: "cmx_Ab-12", resourceId: "item / 4" }, now), "");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, actorUserId: "bad id" }, now), "");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, actorUserId: "x".repeat(129) }, now), "");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, resourceId: " item" }, now), "");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, resourceId: `bad\u0000id` }, now), "");
  assert.notEqual(validateAuditFilters({ ...defaultFilters, resourceId: "x".repeat(129) }, now), "");
});

test("query construction uses only supported API parameters and encodes exact identifiers", () => {
  const query = new URLSearchParams(buildAuditQuery({
    ...defaultFilters,
    action: "agency.document.read",
    resourceType: "AGENCY_DOCUMENT",
    outcome: "SUCCEEDED",
    actorUserId: "actor_1",
    resourceId: "record / 2",
    pageSize: 50,
  }, "signed.cursor", new Date(2026, 5, 20, 12)));
  assert.deepEqual([...query.keys()].sort(), ["action", "actorUserId", "cursor", "outcome", "pageSize", "resourceId", "resourceType"].sort());
  assert.equal(query.get("action"), "agency.document.read");
  assert.equal(query.get("resourceId"), "record / 2");
  assert.equal(query.get("cursor"), "signed.cursor");
  assert.equal(query.get("pageSize"), "50");
});

test("inclusive local calendar dates become local-midnight UTC bounds and handle DST-length days", () => {
  const fromLocal = new Date(2026, 2, 8, 0, 0, 0, 0);
  const nextLocalMidnight = new Date(2026, 2, 9, 0, 0, 0, 0);
  const now = new Date(2026, 2, 10, 12, 0, 0, 0);
  const range = localCalendarRangeToIso("2026-03-08", "2026-03-08", now);
  assert.equal(range.from, fromLocal.toISOString());
  assert.equal(range.to, nextLocalMidnight.toISOString());
  assert.ok([23, 24, 25].includes((Date.parse(range.to) - Date.parse(range.from)) / 3_600_000));
  assert.deepEqual(localCalendarRangeToIso("", "", now), { from: "", to: "" });
});

test("date range validation rejects partial, future, reversed and overlong ranges", () => {
  const now = new Date(2026, 5, 20, 12);
  assert.throws(() => localCalendarRangeToIso("2026-06-01", "", now), /both a start date and an end date/);
  assert.throws(() => localCalendarRangeToIso("2026-06-02", "2026-06-01", now), /on or before/);
  assert.throws(() => localCalendarRangeToIso("2026-01-01", "2026-06-20", now), /end date before today/);
  assert.throws(() => localCalendarRangeToIso("2025-05-01", "2026-06-19", now), /366 days/);
  assert.throws(() => localCalendarRangeToIso("2026-02-30", "2026-03-01", now), /valid calendar date/);
});

test("approved metadata exposes only explicit safe fields and no arbitrary stored values", () => {
  const entries = getApprovedMetadataEntries({
    previousStatus: "PENDING",
    newStatus: "APPROVED",
    changedFields: ["status", "countryId"],
    noteChanged: false,
    message: "private content must not appear",
    documentPath: "private/path",
    html: "<script>unsafe</script>",
  });
  assert.deepEqual(entries, [
    { key: "previousStatus", label: "Previous status", value: "PENDING" },
    { key: "newStatus", label: "New status", value: "APPROVED" },
    { key: "changedFields", label: "Changed field names", value: "status, countryId" },
    { key: "noteChanged", label: "Note changed", value: "No" },
  ]);
  assert.deepEqual(getApprovedMetadataEntries(["not", "an object"]), []);
  assert.deepEqual(getApprovedMetadataEntries({ message: "private" }), []);
});

test("long identifiers are shortened only for summaries", () => {
  assert.equal(shortAuditIdentifier("12345678901234567890", 10), "1234567890…");
  assert.equal(shortAuditIdentifier("short", 10), "short");
});

test("audit page source keeps cursor navigation in memory and renders bounded real responses", () => {
  const source = readSource("src/pages/Admin/AuditLogs.jsx");
  assert.match(source, /useState\(\[null\]\)/);
  assert.match(source, /pagination\.nextCursor/);
  assert.match(source, /credentials: 'include'/);
  assert.match(source, /cache: 'no-store'/);
  assert.match(source, /AbortController/);
  assert.match(source, /metadataWithheld === true/);
  assert.match(source, /No events in the selected range/);
  assert.match(source, /Could not load audit events/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|dangerouslySetInnerHTML|Export CSV|Live Tail|initialLogs/);
});
