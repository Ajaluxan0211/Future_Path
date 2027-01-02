import { getServerCorrelationId } from "../middleware/requestCorrelation.js";

export const MAX_SERIALIZATION_RETRIES = 2;
const MAX_METADATA_BYTES = 4096;
const MAX_METADATA_KEYS = 8;
const MAX_CHANGED_FIELDS = 32;
const ACTIVE_TRANSACTION_CLIENTS = new WeakSet();

const RESOURCE_BY_ACTION = Object.freeze({
  "agency.verification.approve": "AGENCY",
  "agency.verification.reject": "AGENCY",
  "agency.document.read": "AGENCY_DOCUMENT",
  "enquiry.status.change": "AGENCY_ENQUIRY",
  "scam_report.status.change": "SCAM_REPORT",
  "scam_report.priority.change": "SCAM_REPORT",
  "scam_report.note.change": "SCAM_REPORT",
  "country.create": "COUNTRY",
  "country.update": "COUNTRY",
  "country.status.change": "COUNTRY",
  "country.deactivate": "COUNTRY",
  "university.create": "UNIVERSITY",
  "university.update": "UNIVERSITY",
  "university.archive": "UNIVERSITY",
  "course.create": "COURSE",
  "course.update": "COURSE",
  "course.archive": "COURSE",
  "visa.create": "VISA",
  "visa.update": "VISA",
  "visa.archive": "VISA",
  "scholarship.create": "SCHOLARSHIP",
  "scholarship.update": "SCHOLARSHIP",
  "scholarship.archive": "SCHOLARSHIP",
  "story.update": "STORY",
  "story.delete": "STORY",
});
export const ADMIN_AUDIT_ACTIONS = Object.freeze(Object.keys(RESOURCE_BY_ACTION));
export const ADMIN_AUDIT_RESOURCE_TYPES = Object.freeze([...new Set(Object.values(RESOURCE_BY_ACTION))]);

const AGENCY_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const ENQUIRY_STATUSES = new Set(["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED", "SPAM"]);
const SCAM_STATUSES = new Set(["NEW", "INVESTIGATING", "RESOLVED"]);
const SCAM_PRIORITIES = new Set(["LOW", "MEDIUM", "HIGH"]);
const COUNTRY_STATUSES = new Set(["ACTIVE", "INACTIVE", "PENDING"]);
const CATALOG_STATUSES = new Set(["DRAFT", "PUBLISHED", "ARCHIVED"]);
const STORY_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const DOCUMENT_TYPES = new Set([
  "businessRegistration",
  "businessRegistrationDocument",
  "migrationLicense",
  "migrationLicenseDocument",
  "governmentCertificate",
  "governmentRegistrationDocument",
  "officePhoto",
]);

const COUNTRY_FIELDS = new Set([
  "name", "code", "flag", "region", "image", "description", "tuitionMin",
  "tuitionMax", "tuitionCurrency", "approval", "tags", "visas", "universities",
  "scholarships", "visaFee", "processingTime", "postStudyWork", "costOfLiving",
  "prPathway", "popularCourses", "seoTitle", "seoDescription", "status",
]);
const UNIVERSITY_FIELDS = new Set([
  "name", "slug", "ranking", "rankingSource", "rankingYear", "tuitionMin",
  "tuitionMax", "tuitionCurrency", "ieltsOverallMin", "englishRequirement",
  "fieldsOfStudy", "description", "website", "status", "countryId",
]);
const COURSE_FIELDS = new Set([
  "title", "slug", "category", "subject", "tuitionAmount", "tuitionCurrency",
  "tuitionPeriod", "durationMin", "durationMax", "durationUnit", "entryRequirements",
  "englishRequirement", "intake", "status", "countryId", "universities",
]);
const VISA_FIELDS = new Set([
  "name", "slug", "category", "summary", "feeAmount", "feeCurrency", "processingMin",
  "processingMax", "processingUnit", "workRights", "postStudyWork", "status", "countryId",
  "requirements", "steps",
]);
const SCHOLARSHIP_FIELDS = new Set([
  "name", "slug", "provider", "fundingType", "fundingAmount", "fundingCurrency",
  "eligibility", "applicationInformation", "applicationUrl", "deadline", "isGlobal",
  "status", "countries", "universities",
]);
const STORY_FIELDS = new Set(["status", "featured", "adminNote"]);

const fieldRule = (allowedFields, { allowEmpty = false } = {}) => (value) => (
  Array.isArray(value) &&
  (allowEmpty || value.length > 0) &&
  value.length <= MAX_CHANGED_FIELDS &&
  value.every((field) => typeof field === "string" && allowedFields.has(field)) &&
  new Set(value).size === value.length
);
const oneOf = (values) => (value) => typeof value === "string" && values.has(value);
const statusPair = (values, targetStatus = null) => ({
  previousStatus: oneOf(values),
  newStatus: targetStatus ? (value) => value === targetStatus : oneOf(values),
});
const createdDraftStatus = { status: (value) => value === "DRAFT" };
const updateRules = (fields, statuses, { allowEmptyFields = false } = {}) => ({
  changedFields: fieldRule(fields, { allowEmpty: allowEmptyFields }),
  ...(statuses ? statusPair(statuses) : {}),
});

const METADATA_RULES = Object.freeze({
  "agency.verification.approve": { ...statusPair(AGENCY_STATUSES, "APPROVED") },
  "agency.verification.reject": { ...statusPair(AGENCY_STATUSES, "REJECTED") },
  "agency.document.read": { documentType: oneOf(DOCUMENT_TYPES) },
  "enquiry.status.change": { ...statusPair(ENQUIRY_STATUSES) },
  "scam_report.status.change": { ...statusPair(SCAM_STATUSES) },
  "scam_report.priority.change": {
    previousPriority: oneOf(SCAM_PRIORITIES),
    newPriority: oneOf(SCAM_PRIORITIES),
  },
  "scam_report.note.change": { noteChanged: (value) => typeof value === "boolean" },
  "country.create": { status: oneOf(COUNTRY_STATUSES) },
  "country.update": updateRules(COUNTRY_FIELDS, COUNTRY_STATUSES, { allowEmptyFields: true }),
  "country.status.change": { ...statusPair(COUNTRY_STATUSES) },
  "country.deactivate": { ...statusPair(COUNTRY_STATUSES, "INACTIVE") },
  "university.create": createdDraftStatus,
  "university.update": updateRules(UNIVERSITY_FIELDS, CATALOG_STATUSES, { allowEmptyFields: true }),
  "university.archive": { ...statusPair(CATALOG_STATUSES, "ARCHIVED") },
  "course.create": createdDraftStatus,
  "course.update": updateRules(COURSE_FIELDS, CATALOG_STATUSES, { allowEmptyFields: true }),
  "course.archive": { ...statusPair(CATALOG_STATUSES, "ARCHIVED") },
  "visa.create": createdDraftStatus,
  "visa.update": updateRules(VISA_FIELDS, CATALOG_STATUSES, { allowEmptyFields: true }),
  "visa.archive": { ...statusPair(CATALOG_STATUSES, "ARCHIVED") },
  "scholarship.create": createdDraftStatus,
  "scholarship.update": updateRules(SCHOLARSHIP_FIELDS, CATALOG_STATUSES, { allowEmptyFields: true }),
  "scholarship.archive": { ...statusPair(CATALOG_STATUSES, "ARCHIVED") },
  "story.update": {
    ...updateRules(STORY_FIELDS, STORY_STATUSES, { allowEmptyFields: true }),
    previousFeatured: (value) => typeof value === "boolean",
    newFeatured: (value) => typeof value === "boolean",
    adminNoteChanged: (value) => typeof value === "boolean",
  },
  "story.delete": {},
});

const REQUIRED_METADATA_KEYS = Object.freeze({
  "agency.verification.approve": ["previousStatus", "newStatus"],
  "agency.verification.reject": ["previousStatus", "newStatus"],
  "agency.document.read": ["documentType"],
  "enquiry.status.change": ["previousStatus", "newStatus"],
  "scam_report.status.change": ["previousStatus", "newStatus"],
  "scam_report.priority.change": ["previousPriority", "newPriority"],
  "scam_report.note.change": ["noteChanged"],
  "country.create": ["status"],
  "country.update": ["changedFields"],
  "country.status.change": ["previousStatus", "newStatus"],
  "country.deactivate": ["previousStatus", "newStatus"],
  "university.create": ["status"],
  "university.update": ["changedFields"],
  "university.archive": ["previousStatus", "newStatus"],
  "course.create": ["status"],
  "course.update": ["changedFields"],
  "course.archive": ["previousStatus", "newStatus"],
  "visa.create": ["status"],
  "visa.update": ["changedFields"],
  "visa.archive": ["previousStatus", "newStatus"],
  "scholarship.create": ["status"],
  "scholarship.update": ["changedFields"],
  "scholarship.archive": ["previousStatus", "newStatus"],
  "story.update": ["changedFields"],
  "story.delete": [],
});

function fail(message) {
  throw new TypeError(message);
}

function getAuthenticatedAdmin(request) {
  const user = request?.user;
  if (user?.role !== "ADMIN") fail("An authenticated administrator is required.");
  if (!isValidAdminAuditActorId(user.id)) {
    fail("The authenticated administrator ID is invalid.");
  }
  return user.id;
}

export function isValidAdminAuditActorId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function isValidAdminAuditResourceId(value) {
  return typeof value === "string" && value.length >= 1 && value.length <= 128 &&
    value.trim() === value &&
    ![...value].some((character) => {
      const code = character.codePointAt(0);
      return code < 0x20 || code === 0x7f;
    });
}

export function isAdminAuditAction(value) {
  return typeof value === "string" && Object.hasOwn(RESOURCE_BY_ACTION, value);
}

export function isAdminAuditResourceType(value) {
  return typeof value === "string" && ADMIN_AUDIT_RESOURCE_TYPES.includes(value);
}

export function getAdminAuditResourceType(action) {
  return isAdminAuditAction(action) ? RESOURCE_BY_ACTION[action] : null;
}

function getCorrelationId(request) {
  const id = getServerCorrelationId(request);
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    fail("A server-generated request correlation ID is required.");
  }
  return id;
}

function validateMetadata(action, value) {
  const metadata = value === undefined ? {} : value;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    fail("Audit metadata must be a plain object.");
  }
  const prototype = Object.getPrototypeOf(metadata);
  if (prototype !== Object.prototype && prototype !== null) {
    fail("Audit metadata must be a plain object.");
  }

  const rules = METADATA_RULES[action];
  const entries = Object.entries(metadata);
  if (entries.length > MAX_METADATA_KEYS) fail("Audit metadata has too many fields.");
  for (const requiredKey of REQUIRED_METADATA_KEYS[action]) {
    if (!Object.hasOwn(metadata, requiredKey)) {
      fail(`Audit metadata is missing required field '${requiredKey}'.`);
    }
  }
  const result = {};
  for (const [key, entryValue] of entries) {
    const validator = rules[key];
    if (!validator || !validator(entryValue)) {
      fail(`Audit metadata field '${key}' is unsupported or invalid for this action.`);
    }
    if (key === "changedFields") {
      result[key] = [...entryValue];
    } else {
      result[key] = entryValue;
    }
  }
  // Size-check the allowlisted projection rather than arbitrary historical
  // JSON. Each projected value is a bounded scalar or field-name array.
  let serialized;
  try {
    serialized = JSON.stringify(result);
  } catch {
    fail("Audit metadata is not serializable.");
  }
  if (Buffer.byteLength(serialized, "utf8") > MAX_METADATA_BYTES) {
    fail("Audit metadata exceeds the size limit.");
  }
  for (const [previousKey, nextKey] of [
    ["previousStatus", "newStatus"],
    ["previousPriority", "newPriority"],
    ["previousFeatured", "newFeatured"],
  ]) {
    if (Object.hasOwn(result, previousKey) !== Object.hasOwn(result, nextKey)) {
      fail("Audit transitions must include both previous and new values.");
    }
  }
  if (Object.hasOwn(rules, "changedFields")) {
    const changedFields = new Set(result.changedFields);
    const hasStatusTransition = Object.hasOwn(result, "previousStatus");
    if (changedFields.has("status") !== hasStatusTransition) {
      fail("Status metadata must match the allowlisted changed fields.");
    }
    if (action === "story.update") {
      const hasFeaturedTransition = Object.hasOwn(result, "previousFeatured");
      if (changedFields.has("featured") !== hasFeaturedTransition) {
        fail("Featured metadata must match the allowlisted changed fields.");
      }
      const noteChanged = result.adminNoteChanged === true;
      if (changedFields.has("adminNote") !== noteChanged) {
        fail("Admin note metadata must match the allowlisted changed fields.");
      }
    }
  }
  const equalStatusAllowedActions = new Set([
    "agency.verification.approve",
    "agency.verification.reject",
    "enquiry.status.change",
    "scam_report.status.change",
    "country.status.change",
    "country.deactivate",
    "university.archive",
    "course.archive",
    "visa.archive",
    "scholarship.archive",
  ]);
  if (result.previousStatus !== undefined && result.previousStatus === result.newStatus && !equalStatusAllowedActions.has(action)) {
    fail("An audit status transition must change the status.");
  }
  if (result.previousPriority !== undefined && result.previousPriority === result.newPriority && action !== "scam_report.priority.change") {
    fail("An audit priority transition must change the priority.");
  }
  if (result.previousFeatured !== undefined && result.previousFeatured === result.newFeatured) {
    fail("An audit featured transition must change the value.");
  }
  return result;
}

export function projectAdminAuditMetadata(action, metadata) {
  try {
    return { metadata: validateMetadata(action, metadata), metadataWithheld: false };
  } catch {
    return { metadata: null, metadataWithheld: true };
  }
}

function validateEventInput(input, outcome) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("An audit event object is required.");
  }
  const allowedKeys = new Set(["action", "resourceType", "resourceId", "metadata"]);
  for (const key of Object.keys(input)) {
    if (!allowedKeys.has(key)) fail(`Audit event field '${key}' is unsupported.`);
  }

  const { action, resourceType, resourceId, metadata } = input;
  if (typeof action !== "string" || !Object.hasOwn(RESOURCE_BY_ACTION, action)) {
    fail("The audit action is unsupported.");
  }
  if (RESOURCE_BY_ACTION[action] !== resourceType) {
    fail("The audit action and resource type do not match.");
  }
  if (!isValidAdminAuditResourceId(resourceId)) {
    fail("A valid audit resource identifier is required.");
  }
  if (!["SUCCEEDED", "FAILED", "DENIED"].includes(outcome)) {
    fail("The audit outcome is unsupported.");
  }

  return { action, resourceType, resourceId, outcome, metadata: validateMetadata(action, metadata) };
}

async function insertEvent(transaction, request, input, outcome) {
  if (!ACTIVE_TRANSACTION_CLIENTS.has(transaction)) {
    fail("Audit events can only be written through the active transaction client.");
  }
  if (typeof transaction.auditEvent?.create !== "function") {
    fail("The active transaction does not support audit event creation.");
  }
  const actorUserId = getAuthenticatedAdmin(request);
  const correlationId = getCorrelationId(request);
  const event = validateEventInput(input, outcome);
  return transaction.auditEvent.create({
    data: {
      ...event,
      actorUserId,
      correlationId,
    },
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
}

async function runSerializableTransaction(prismaClient, callback) {
  if (typeof prismaClient?.$transaction !== "function") {
    fail("A Prisma client with interactive transactions is required.");
  }
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prismaClient.$transaction(async (transaction) => {
        if (!transaction || typeof transaction !== "object") {
          fail("Prisma did not provide a transaction client.");
        }
        ACTIVE_TRANSACTION_CLIENTS.add(transaction);
        try {
          return await callback(transaction);
        } finally {
          ACTIVE_TRANSACTION_CLIENTS.delete(transaction);
        }
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error?.code !== "P2034" || attempt >= MAX_SERIALIZATION_RETRIES) throw error;
    }
  }
}

export function withAdminAuditTransaction(prismaClient, request, mutation) {
  getAuthenticatedAdmin(request);
  getCorrelationId(request);
  if (typeof mutation !== "function") fail("An audited transaction callback is required.");

  return runSerializableTransaction(prismaClient, async (transaction) => {
    let successfulEvents = 0;
    const audit = Object.freeze({
      record: async (input) => {
        const event = await insertEvent(transaction, request, input, "SUCCEEDED");
        successfulEvents += 1;
        return event;
      },
    });
    const result = await mutation(transaction, audit);
    if (successfulEvents === 0) {
      fail("A successful audited mutation must create an audit event in its transaction.");
    }
    return result;
  });
}

export function recordAdminAuditAttempt(prismaClient, request, input) {
  getAuthenticatedAdmin(request);
  getCorrelationId(request);
  if (!input || !["FAILED", "DENIED"].includes(input.outcome)) {
    fail("Only FAILED or DENIED attempt outcomes may be recorded outside a mutation transaction.");
  }
  const { outcome, ...event } = input;

  // This path records only an attempt and deliberately does not recursively log
  // its own failures. Callers may send such failures to the normal server logger.
  return runSerializableTransaction(prismaClient, (transaction) =>
    insertEvent(transaction, request, event, outcome));
}
