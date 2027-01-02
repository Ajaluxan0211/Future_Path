import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import process from "node:process";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import {
  isAdminAuditAction,
  isAdminAuditResourceType,
  getAdminAuditResourceType,
  isValidAdminAuditActorId,
  isValidAdminAuditResourceId,
  projectAdminAuditMetadata,
} from "../services/adminAudit.js";

const QUERY_KEYS = new Set([
  "action", "actorUserId", "resourceType", "resourceId", "outcome", "from", "to", "pageSize", "cursor",
]);
const FILTER_KEYS = ["action", "actorUserId", "resourceType", "resourceId", "outcome"];
const CURSOR_FILTER_KEYS = [...FILTER_KEYS, "from", "to"];
const OUTCOMES = new Set(["SUCCEEDED", "FAILED", "DENIED"]);
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 366;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const MAX_CURSOR_LENGTH = 2048;
const CURSOR_DOMAIN = "futurepath:admin-audit-cursor:v1\0";

class AuditQueryError extends Error {}

function invalid(message) {
  throw new AuditQueryError(message);
}

function decodeFormComponent(value) {
  try {
    return decodeURIComponent(value.replaceAll("+", " "));
  } catch {
    invalid("Query string contains malformed encoding.");
  }
}

function readScalarQuery(req) {
  const question = String(req.originalUrl || req.url || "").indexOf("?");
  if (question < 0) return new Map();
  const rawQuery = String(req.originalUrl || req.url).slice(question + 1);
  if (rawQuery.length > 8192) invalid("Query string is too long.");

  const values = new Map();
  if (!rawQuery) return values;
  for (const pair of rawQuery.split("&")) {
    if (!pair) invalid("Query string contains an empty parameter.");
    const separator = pair.indexOf("=");
    const key = decodeFormComponent(separator < 0 ? pair : pair.slice(0, separator));
    const value = decodeFormComponent(separator < 0 ? "" : pair.slice(separator + 1));
    if (!key) invalid("Query parameter names cannot be empty.");
    if (!QUERY_KEYS.has(key)) invalid("Unsupported query parameter.");
    if (values.has(key)) invalid(`Query parameter '${key}' must appear only once.`);
    values.set(key, value);
  }
  return values;
}

function validateDateTime(value, label) {
  const match = DATE_TIME.exec(value);
  if (!match) invalid(`${label} must be an ISO 8601 date-time with an explicit timezone.`);
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction = "", zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (year < 1 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) {
    invalid(`${label} is not a valid date-time.`);
  }
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const monthDays = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > monthDays[month - 1]) invalid(`${label} is not a valid date-time.`);
  if (zone !== "Z") {
    const offsetHour = Number(zone.slice(1, 3));
    const offsetMinute = Number(zone.slice(4, 6));
    if (offsetHour > 14 || offsetMinute > 59 || (offsetHour === 14 && offsetMinute !== 0) || zone === "-00:00") {
      invalid(`${label} has an invalid timezone offset.`);
    }
  }
  const milliseconds = Number(fraction.padEnd(3, "0") || 0);
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || !Number.isInteger(milliseconds)) invalid(`${label} is not a valid date-time.`);
  return new Date(timestamp);
}

function validateRange(from, to) {
  if (from.getTime() >= to.getTime()) invalid("The date range must have from earlier than to.");
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    invalid(`The requested date range cannot exceed ${MAX_RANGE_DAYS} days.`);
  }
}

function validatePageSize(value) {
  if (value === undefined) return DEFAULT_PAGE_SIZE;
  if (!/^(?:0|[1-9]\d*)$/.test(value)) invalid("pageSize must be an integer from 1 to 100.");
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_PAGE_SIZE) {
    invalid("pageSize must be an integer from 1 to 100.");
  }
  return size;
}

function parseFilterValues(values) {
  const filters = { action: null, actorUserId: null, resourceType: null, resourceId: null, outcome: null };
  if (values.has("action")) {
    const value = values.get("action");
    if (!isAdminAuditAction(value)) invalid("action is not an approved audit action.");
    filters.action = value;
  }
  if (values.has("actorUserId")) {
    const value = values.get("actorUserId");
    if (!isValidAdminAuditActorId(value)) invalid("actorUserId is invalid.");
    filters.actorUserId = value;
  }
  if (values.has("resourceType")) {
    const value = values.get("resourceType");
    if (!isAdminAuditResourceType(value)) invalid("resourceType is not an approved resource type.");
    filters.resourceType = value;
  }
  if (values.has("resourceId")) {
    const value = values.get("resourceId");
    if (!isValidAdminAuditResourceId(value)) invalid("resourceId is invalid.");
    filters.resourceId = value;
  }
  if (values.has("outcome")) {
    const value = values.get("outcome");
    if (!OUTCOMES.has(value)) invalid("outcome must be SUCCEEDED, FAILED, or DENIED.");
    filters.outcome = value;
  }
  if (filters.action && filters.resourceType && filters.resourceType !== getAdminAuditResourceType(filters.action)) {
    invalid("action and resourceType do not identify a valid combination.");
  }
  return filters;
}

function digestFilters(filters) {
  return createHash("sha256").update(JSON.stringify(filters)).digest("base64url");
}

function signCursor(payloadPart, secret) {
  return createHmac("sha256", secret).update(CURSOR_DOMAIN, "utf8").update(payloadPart, "ascii").digest("base64url");
}

function encodeCursor(position, filters, secret) {
  const payload = {
    v: 1,
    position: { createdAt: position.createdAt.toISOString(), id: position.id },
    filters,
    filterDigest: digestFilters(filters),
  };
  const payloadPart = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${payloadPart}.${signCursor(payloadPart, secret)}`;
}

function exactKeys(value, expected) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function parseCursor(value, secret) {
  if (value.length > MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value)) {
    invalid("cursor is malformed.");
  }
  const [payloadPart, signaturePart] = value.split(".");
  let bytes;
  let signature;
  try {
    bytes = Buffer.from(payloadPart, "base64url");
    signature = Buffer.from(signaturePart, "base64url");
  } catch {
    invalid("cursor is malformed.");
  }
  if (
    bytes.toString("base64url") !== payloadPart ||
    signature.toString("base64url") !== signaturePart ||
    signature.length !== 32
  ) invalid("cursor is malformed.");
  const expectedSignature = Buffer.from(signCursor(payloadPart, secret), "base64url");
  if (!timingSafeEqual(signature, expectedSignature)) invalid("cursor is invalid.");

  let payload;
  try {
    payload = JSON.parse(bytes.toString("utf8"));
  } catch {
    invalid("cursor is malformed.");
  }
  if (!exactKeys(payload, ["v", "position", "filters", "filterDigest"]) || payload.v !== 1) invalid("cursor is malformed.");
  if (!exactKeys(payload.filters, CURSOR_FILTER_KEYS)) invalid("cursor filters are malformed.");

  const values = new Map();
  for (const key of FILTER_KEYS) {
    const filterValue = payload.filters[key];
    if (filterValue !== null) values.set(key, filterValue);
  }
  const filters = parseFilterValues(values);
  filters.from = payload.filters.from;
  filters.to = payload.filters.to;
  if (typeof filters.from !== "string" || typeof filters.to !== "string") invalid("cursor date range is malformed.");
  const from = validateDateTime(filters.from, "cursor from");
  const to = validateDateTime(filters.to, "cursor to");
  validateRange(from, to);
  filters.from = from.toISOString();
  filters.to = to.toISOString();
  if (payload.filterDigest !== digestFilters(filters)) invalid("cursor filter binding is invalid.");

  if (!exactKeys(payload.position, ["createdAt", "id"])) invalid("cursor position is malformed.");
  const createdAt = validateDateTime(payload.position.createdAt, "cursor position");
  if (createdAt.toISOString() !== payload.position.createdAt || !isValidAdminAuditResourceId(payload.position.id)) {
    invalid("cursor position is malformed.");
  }
  if (createdAt < from || createdAt >= to) invalid("cursor position is outside its date range.");
  return { filters, position: { createdAt, id: payload.position.id } };
}

function filtersFromValues(values, nowProvider, secret) {
  const filters = parseFilterValues(values);
  const now = nowProvider();
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw new Error("Audit query clock is invalid.");
  const explicitFrom = values.has("from") ? validateDateTime(values.get("from"), "from") : null;
  const explicitTo = values.has("to") ? validateDateTime(values.get("to"), "to") : null;
  const to = explicitTo || now;
  const from = explicitFrom || new Date(to.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);
  if (from > now || to > now) invalid("from and to cannot be in the future.");
  validateRange(from, to);
  filters.from = from.toISOString();
  filters.to = to.toISOString();
  return { filters, position: null, secret };
}

function assertExplicitFiltersMatch(values, filters) {
  for (const key of FILTER_KEYS) {
    if (values.has(key) && values.get(key) !== filters[key]) invalid(`cursor does not match the supplied ${key} filter.`);
  }
  for (const key of ["from", "to"]) {
    if (values.has(key) && validateDateTime(values.get(key), key).toISOString() !== filters[key]) {
      invalid(`cursor does not match the supplied ${key} date bound.`);
    }
  }
}

function parseRequest(req, { nowProvider, cursorSecretProvider }) {
  const values = readScalarQuery(req);
  const pageSize = validatePageSize(values.get("pageSize"));
  const secret = cursorSecretProvider();
  if (typeof secret !== "string" || !secret) throw new Error("Cursor signing is unavailable.");
  if (values.has("cursor")) {
    const cursor = parseCursor(values.get("cursor"), secret);
    const explicit = parseFilterValues(values);
    for (const key of FILTER_KEYS) {
      if (values.has(key) && explicit[key] !== cursor.filters[key]) invalid(`cursor does not match the supplied ${key} filter.`);
    }
    assertExplicitFiltersMatch(values, cursor.filters);
    return { pageSize, ...cursor, secret };
  }
  return { pageSize, ...filtersFromValues(values, nowProvider, secret) };
}

function buildWhere(filters, position) {
  const where = {
    createdAt: { gte: new Date(filters.from), lt: new Date(filters.to) },
  };
  for (const key of FILTER_KEYS) {
    if (filters[key] !== null) where[key] = filters[key];
  }
  if (position) {
    where.OR = [
      { createdAt: { lt: position.createdAt } },
      { createdAt: position.createdAt, id: { lt: position.id } },
    ];
  }
  return where;
}

function safeEvent(event) {
  const knownAction = isAdminAuditAction(event.action);
  const knownResourceType = isAdminAuditResourceType(event.resourceType);
  const knownOutcome = OUTCOMES.has(event.outcome);
  const actionResourceMatches = knownAction && getAdminAuditResourceType(event.action) === event.resourceType;
  const projection = actionResourceMatches && knownResourceType && knownOutcome
    ? projectAdminAuditMetadata(event.action, event.metadata)
    : { metadata: null, metadataWithheld: true };
  const createdAt = event.createdAt instanceof Date && Number.isFinite(event.createdAt.getTime())
    ? event.createdAt.toISOString()
    : null;
  return {
    id: isValidAdminAuditResourceId(event.id) ? event.id : null,
    actorUserId: isValidAdminAuditActorId(event.actorUserId) ? event.actorUserId : null,
    action: knownAction ? event.action : "unrecognized",
    resourceType: knownResourceType ? event.resourceType : "unrecognized",
    resourceId: event.resourceId === null || isValidAdminAuditResourceId(event.resourceId) ? event.resourceId : null,
    outcome: knownOutcome ? event.outcome : "UNKNOWN",
    metadata: projection.metadata,
    metadataWithheld: projection.metadataWithheld || !actionResourceMatches || !knownResourceType || !knownOutcome,
    correlationId: typeof event.correlationId === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(event.correlationId)
      ? event.correlationId
      : null,
    createdAt,
  };
}

export function createAdminAuditRouter({
  db = prisma,
  authenticate = requireAuth,
  authorizeAdmin = requireAdmin,
  nowProvider = () => new Date(),
  cursorSecretProvider = () => process.env.JWT_SECRET,
} = {}) {
  const router = Router();
  router.get("/", authenticate, authorizeAdmin, async (req, res) => {
    let query;
    try {
      query = parseRequest(req, { nowProvider, cursorSecretProvider });
    } catch (error) {
      if (error instanceof AuditQueryError) {
        return res.status(400).json({ success: false, message: error.message });
      }
      console.error("Admin audit query validation is unavailable.");
      return res.status(500).json({ success: false, message: "Failed to load audit events." });
    }

    try {
      const rows = await db.auditEvent.findMany({
        where: buildWhere(query.filters, query.position),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: query.pageSize + 1,
        select: {
          id: true,
          actorUserId: true,
          action: true,
          resourceType: true,
          resourceId: true,
          outcome: true,
          metadata: true,
          correlationId: true,
          createdAt: true,
        },
      });
      const hasMore = rows.length > query.pageSize;
      const page = rows.slice(0, query.pageSize);
      const last = page.at(-1);
      const nextCursor = hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id }, query.filters, query.secret)
        : null;
      return res.json({
        success: true,
        events: page.map(safeEvent),
        pagination: { pageSize: query.pageSize, hasMore, nextCursor },
        effectiveRange: {
          from: query.filters.from,
          to: query.filters.to,
          fromInclusive: true,
          toExclusive: true,
        },
      });
    } catch {
      console.error("Admin audit retrieval failed.");
      return res.status(500).json({ success: false, message: "Failed to load audit events." });
    }
  });
  return router;
}

export default createAdminAuditRouter();
