import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";
import { changedFieldNames, persistedValuesEqual } from "../services/adminMutationMetadata.js";
import {
  paginationResponse,
  parseCatalogStatus,
  parseCurrency,
  parseOptionalNumber,
  parsePagination,
  parseString,
  sendPrismaError,
  validateSlug,
} from "../lib/catalog.js";

const publicRoutes = express.Router();
const adminRoutes = express.Router();
const NOT_FOUND = "ADMIN_AUDIT_MUTATION_NOT_FOUND";

function controlError(code, message = code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function sameVisaChildren(existing = [], incoming = [], type) {
  const fields = type === "requirements"
    ? ["title", "kind", "details", "isRequired", "sortOrder"]
    : ["title", "description", "sortOrder"];
  const normalize = (items) => items
    .map((item) => Object.fromEntries(fields.map((field) => [field, item[field]])))
    .sort((left, right) => left.sortOrder - right.sortOrder || JSON.stringify(left).localeCompare(JSON.stringify(right)));
  return persistedValuesEqual(normalize(existing), normalize(incoming));
}
const include = {
  country: { select: { id: true, name: true, code: true } },
  requirements: { orderBy: { sortOrder: "asc" } },
  steps: { orderBy: { sortOrder: "asc" } },
};
const adminInclude = {
  country: { select: { id: true, name: true, code: true, flag: true, status: true } },
  requirements: { orderBy: { sortOrder: "asc" } },
  steps: { orderBy: { sortOrder: "asc" } },
};

function publicWhere(query) {
  const where = { status: "PUBLISHED", country: { status: "ACTIVE" } };
  if (query.countryId) where.countryId = String(query.countryId);
  if (query.category) where.category = { equals: String(query.category), mode: "insensitive" };
  if (query.q) {
    const q = String(query.q).trim().slice(0, 120);
    where.OR = ["name", "category", "summary", "workRights", "postStudyWork"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } }));
  }
  return where;
}

publicRoutes.get("/", async (req, res) => {
  const pagination = parsePagination(req.query);
  if (pagination.error) return res.status(400).json({ success: false, message: pagination.error });
  try {
    const where = publicWhere(req.query);
    const [visas, total] = await Promise.all([
      prisma.visa.findMany({ where, include, orderBy: [{ country: { name: "asc" } }, { name: "asc" }], skip: pagination.skip, take: pagination.pageSize }),
      prisma.visa.count({ where }),
    ]);
    return res.json({ success: true, visas, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Public visa list error:"); }
});

publicRoutes.get("/:id", async (req, res) => {
  try {
    const visa = await prisma.visa.findFirst({ where: { id: req.params.id, ...publicWhere({}) }, include });
    if (!visa) return res.status(404).json({ success: false, message: "Visa record not found." });
    return res.json({ success: true, visa });
  } catch (error) { return sendPrismaError(res, error, "Public visa detail error:"); }
});

function parseChildren(body, key, kind) {
  if (body[key] === undefined) return { value: undefined };
  if (!Array.isArray(body[key]) || body[key].length > 100) return { error: `${key} must be an array of up to 100 items.` };
  const items = [];
  for (const [index, item] of body[key].entries()) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { error: `${key}[${index}] must be an object.` };
    const title = parseString(item.title, `${key}[${index}].title`, { required: true, max: 200 });
    if (title.error) return { error: title.error };
    const sortOrder = item.sortOrder === undefined ? index : Number(item.sortOrder);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000) return { error: `${key}[${index}].sortOrder must be a non-negative integer.` };
    if (kind === "requirement") {
      const itemKind = item.kind === undefined ? "REQUIREMENT" : String(item.kind).toUpperCase();
      if (!["REQUIREMENT", "DOCUMENT"].includes(itemKind)) return { error: `${key}[${index}].kind is invalid.` };
      const details = parseString(item.details, `${key}[${index}].details`, { max: 10000 });
      if (details.error) return { error: details.error };
      if (item.isRequired !== undefined && typeof item.isRequired !== "boolean") return { error: `${key}[${index}].isRequired must be a boolean.` };
      items.push({ title: title.value, kind: itemKind, details: details.value, isRequired: item.isRequired ?? true, sortOrder });
    } else {
      const description = parseString(item.description, `${key}[${index}].description`, { required: true, max: 10000 });
      if (description.error) return { error: description.error };
      items.push({ title: title.value, description: description.value, sortOrder });
    }
  }
  return { value: items };
}

function validateVisa(body, partial = false) {
  const data = {};
  const fields = {
    name: { required: !partial, max: 200 },
    category: { required: !partial, max: 60 }, countryId: { required: !partial, max: 100 },
    summary: { max: 20000 }, workRights: { max: 10000 }, postStudyWork: { max: 10000 },
  };
  for (const [field, options] of Object.entries(fields)) {
    const parsed = parseString(body[field], field, options);
    if (parsed.error) return { error: parsed.error };
    if (parsed.value !== undefined) data[field] = parsed.value;
  }
  if (body.slug !== undefined || !partial) {
    const slug = validateSlug(body.slug, "slug", 160);
    if (slug.error) return { error: slug.error };
    data.slug = slug.value;
  }
  const amount = parseOptionalNumber(body.feeAmount, "feeAmount");
  if (amount.error) return { error: amount.error };
  if (body.feeAmount !== undefined) data.feeAmount = amount.value;
  const currency = parseCurrency(body.feeCurrency, "feeCurrency");
  if (currency.error) return { error: currency.error };
  if (body.feeCurrency !== undefined) data.feeCurrency = currency.value;
  if (!partial && ((data.feeAmount != null) !== (data.feeCurrency != null))) return { error: "feeAmount and feeCurrency must be provided together." };

  for (const field of ["processingMin", "processingMax"]) {
    if (body[field] === undefined) continue;
    const parsed = parseOptionalNumber(body[field], field, { min: 1, max: 100000 });
    if (parsed.error || (parsed.value !== null && !Number.isInteger(parsed.value))) return { error: `${field} must be a positive integer.` };
    data[field] = parsed.value;
  }
  if (data.processingMin != null && data.processingMax != null && data.processingMin > data.processingMax) return { error: "processingMin cannot exceed processingMax." };
  if (body.processingUnit !== undefined) {
    if (!["DAY", "WEEK", "MONTH", null].includes(body.processingUnit)) return { error: "processingUnit is invalid." };
    data.processingUnit = body.processingUnit;
  }
  const requirements = parseChildren(body, "requirements", "requirement");
  if (requirements.error) return { error: requirements.error };
  const steps = parseChildren(body, "steps", "step");
  if (steps.error) return { error: steps.error };
  return { data, requirements: requirements.value, steps: steps.value };
}

adminRoutes.use(requireAuth, requireAdmin);
adminRoutes.get("/", async (req, res) => {
  const pagination = parsePagination(req.query);
  if (pagination.error) return res.status(400).json({ success: false, message: pagination.error });
  const where = {};
  if (req.query.status && String(req.query.status).toUpperCase() !== "ALL") {
    const requestedStatus = String(req.query.status).toUpperCase();
    if (requestedStatus === "UNARCHIVED") {
      where.status = { in: ["DRAFT", "PUBLISHED"] };
    } else {
      const status = parseCatalogStatus(requestedStatus);
      if (status.error) return res.status(400).json({ success: false, message: status.error });
      where.status = status.value;
    }
  }
  if (req.query.countryId) where.countryId = String(req.query.countryId);
  if (req.query.category) where.category = { equals: String(req.query.category), mode: "insensitive" };
  const sortBy = String(req.query.sortBy ?? "recent").toLowerCase();
  if (!["recent", "name", "category"].includes(sortBy)) {
    return res.status(400).json({ success: false, message: "sortBy must be recent, name, or category." });
  }
  const orderBy = sortBy === "name"
    ? { name: "asc" }
    : sortBy === "category"
      ? [{ category: "asc" }, { name: "asc" }]
      : { updatedAt: "desc" };
  if (req.query.q) {
    const q = String(req.query.q).trim().slice(0, 120);
    if (q) {
      where.OR = ["name", "category", "summary", "workRights", "postStudyWork"]
        .map((field) => ({ [field]: { contains: q, mode: "insensitive" } }));
    }
  }
  try {
    const [visas, total] = await Promise.all([
      prisma.visa.findMany({ where, include: adminInclude, orderBy, skip: pagination.skip, take: pagination.pageSize }),
      prisma.visa.count({ where }),
    ]);
    return res.json({ success: true, visas, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Admin visa list error:"); }
});

adminRoutes.get("/:id", async (req, res) => {
  try {
    const visa = await prisma.visa.findUnique({ where: { id: req.params.id }, include: adminInclude });
    if (!visa) return res.status(404).json({ success: false, message: "Visa record not found." });
    return res.json({ success: true, visa });
  } catch (error) { return sendPrismaError(res, error, "Admin visa detail error:"); }
});

export function createAdminVisaMutationHandlers({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  return {
    create: async (req, res) => {
      const { data, requirements, steps, error } = validateVisa(req.body ?? {});
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined && String(req.body.status).toUpperCase() !== "DRAFT") return res.status(400).json({ success: false, message: "New visa records must start in DRAFT status." });
      try {
        const visa = await auditTransaction(db, req, async (transaction, audit) => {
          const country = await transaction.country.findUnique({ where: { id: data.countryId }, select: { id: true } });
          if (!country) throw controlError("ADMIN_AUDIT_VALIDATION", "countryId does not match an existing country.");
          const created = await transaction.visa.create({
            data: { ...data, requirements: { create: requirements ?? [] }, steps: { create: steps ?? [] } },
            include: adminInclude,
          });
          await audit.record({ action: "visa.create", resourceType: "VISA", resourceId: created.id, metadata: { status: created.status } });
          return created;
        });
        return res.status(201).json({ success: true, visa });
      } catch (error) {
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin visa create error:");
      }
    },
    update: async (req, res) => {
      const { data, requirements, steps, error } = validateVisa(req.body ?? {}, true);
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined) {
        const status = parseCatalogStatus(req.body.status);
        if (status.error) return res.status(400).json({ success: false, message: status.error });
        data.status = status.value;
      }
      try {
        const visa = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.visa.findUnique({
            where: { id: req.params.id },
            include: { requirements: { orderBy: { sortOrder: "asc" } }, steps: { orderBy: { sortOrder: "asc" } } },
          });
          if (!existing) throw controlError(NOT_FOUND);
          if (data.countryId && !(await transaction.country.findUnique({ where: { id: data.countryId }, select: { id: true } }))) {
            throw controlError("ADMIN_AUDIT_VALIDATION", "countryId does not match an existing country.");
          }
          const feeAmount = data.feeAmount !== undefined ? data.feeAmount : existing.feeAmount;
          const feeCurrency = data.feeCurrency !== undefined ? data.feeCurrency : existing.feeCurrency;
          if ((feeAmount != null) !== (feeCurrency != null)) throw controlError("ADMIN_AUDIT_VALIDATION", "feeAmount and feeCurrency must be provided together.");
          const processingMin = data.processingMin !== undefined ? data.processingMin : existing.processingMin;
          const processingMax = data.processingMax !== undefined ? data.processingMax : existing.processingMax;
          if (processingMin != null && processingMax != null && Number(processingMin) > Number(processingMax)) throw controlError("ADMIN_AUDIT_VALIDATION", "processingMin cannot exceed processingMax.");

          const changedFields = changedFieldNames(existing, data);
          if (requirements !== undefined && !sameVisaChildren(existing.requirements, requirements, "requirements")) changedFields.push("requirements");
          if (steps !== undefined && !sameVisaChildren(existing.steps, steps, "steps")) changedFields.push("steps");
          if (requirements !== undefined) data.requirements = { deleteMany: {}, create: requirements };
          if (steps !== undefined) data.steps = { deleteMany: {}, create: steps };
          const updated = await transaction.visa.update({ where: { id: req.params.id }, data, include: adminInclude });
          const metadata = { changedFields };
          if (changedFields.includes("status")) {
            metadata.previousStatus = existing.status;
            metadata.newStatus = updated.status;
          }
          await audit.record({ action: "visa.update", resourceType: "VISA", resourceId: existing.id, metadata });
          return updated;
        });
        return res.json({ success: true, visa });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Visa record not found." });
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin visa update error:");
      }
    },
    archive: async (req, res) => {
      try {
        const visa = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.visa.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
          if (!existing) throw controlError(NOT_FOUND);
          const updated = await transaction.visa.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
          await audit.record({ action: "visa.archive", resourceType: "VISA", resourceId: existing.id, metadata: { previousStatus: existing.status, newStatus: updated.status } });
          return updated;
        });
        return res.json({ success: true, visa });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Visa record not found." });
        return sendPrismaError(res, error, "Admin visa archive error:");
      }
    },
  };
}

const visaMutationHandlers = createAdminVisaMutationHandlers();
adminRoutes.post("/", visaMutationHandlers.create);
adminRoutes.patch("/:id", visaMutationHandlers.update);
adminRoutes.delete("/:id", visaMutationHandlers.archive);

export { publicRoutes as visaRoutes, adminRoutes as adminVisaRoutes };
