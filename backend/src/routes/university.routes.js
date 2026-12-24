import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";
import { changedFieldNames } from "../services/adminMutationMetadata.js";
import {
  paginationResponse,
  parseCatalogStatus,
  parseCurrency,
  parseOptionalNumber,
  parsePagination,
  parseString,
  sendPrismaError,
  validateUrl,
  validateSlug,
} from "../lib/catalog.js";

const publicRoutes = express.Router();
const adminRoutes = express.Router();
const include = { country: { select: { id: true, name: true, code: true } } };
const adminInclude = {
  country: { select: { id: true, name: true, code: true, flag: true, status: true } },
};
const NOT_FOUND = "ADMIN_AUDIT_MUTATION_NOT_FOUND";

function controlError(code, message = code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function updateAuditMetadata(action, existing, updated, changedFields) {
  const metadata = { changedFields };
  if (changedFields.includes("status")) {
    metadata.previousStatus = existing.status;
    metadata.newStatus = updated.status;
  }
  return { action, resourceType: "UNIVERSITY", resourceId: existing.id, metadata };
}

function publicWhere(query) {
  const where = { status: "PUBLISHED", country: { status: "ACTIVE" } };
  if (query.countryId) where.countryId = String(query.countryId);
  if (query.field) where.fieldsOfStudy = { has: String(query.field).slice(0, 100) };
  if (query.minRanking !== undefined || query.maxRanking !== undefined) {
    where.ranking = {};
    if (query.minRanking !== undefined) where.ranking.gte = Number(query.minRanking);
    if (query.maxRanking !== undefined) where.ranking.lte = Number(query.maxRanking);
  }
  if (query.q) {
    const q = String(query.q).trim().slice(0, 120);
    where.OR = ["name", "description", "englishRequirement"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } }));
  }
  return where;
}

publicRoutes.get("/", async (req, res) => {
  const pagination = parsePagination(req.query);
  if (pagination.error) return res.status(400).json({ success: false, message: pagination.error });
  for (const filter of ["minRanking", "maxRanking"]) {
    if (req.query[filter] !== undefined && (!Number.isInteger(Number(req.query[filter])) || Number(req.query[filter]) < 1)) {
      return res.status(400).json({ success: false, message: `${filter} must be a positive integer.` });
    }
  }
  if (req.query.minRanking !== undefined && req.query.maxRanking !== undefined && Number(req.query.minRanking) > Number(req.query.maxRanking)) {
    return res.status(400).json({ success: false, message: "minRanking cannot exceed maxRanking." });
  }
  const sortBy = String(req.query.sortBy ?? "ranking").toLowerCase();
  if (!["ranking", "name", "recent"].includes(sortBy)) {
    return res.status(400).json({ success: false, message: "sortBy must be ranking, name, or recent." });
  }
  const orderBy = sortBy === "name"
    ? [{ name: "asc" }, { id: "asc" }]
    : sortBy === "recent"
      ? [{ updatedAt: "desc" }, { name: "asc" }, { id: "asc" }]
      : [{ ranking: { sort: "asc", nulls: "last" } }, { name: "asc" }, { id: "asc" }];
  try {
    const where = publicWhere(req.query);
    const [universities, total] = await Promise.all([
      prisma.university.findMany({ where, include, orderBy, skip: pagination.skip, take: pagination.pageSize }),
      prisma.university.count({ where }),
    ]);
    return res.json({ success: true, universities, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Public university list error:"); }
});

publicRoutes.get("/:id", async (req, res) => {
  try {
    const university = await prisma.university.findFirst({ where: { id: req.params.id, ...publicWhere({}) }, include });
    if (!university) return res.status(404).json({ success: false, message: "University not found." });
    return res.json({ success: true, university });
  } catch (error) { return sendPrismaError(res, error, "Public university detail error:"); }
});

function validateUniversity(body, partial = false) {
  const data = {};
  const fields = {
    name: { required: !partial, max: 240 },
    countryId: { required: !partial, max: 100 }, rankingSource: { max: 120 },
    englishRequirement: { max: 200 }, description: { max: 20000 },
  };
  for (const [field, options] of Object.entries(fields)) {
    const result = parseString(body[field], field, options);
    if (result.error) return { error: result.error };
    if (result.value !== undefined) data[field] = result.value;
  }
  if (body.slug !== undefined || !partial) {
    const slug = validateSlug(body.slug, "slug", 180);
    if (slug.error) return { error: slug.error };
    data.slug = slug.value;
  }
  for (const field of ["ranking", "rankingYear"]) {
    if (body[field] === undefined) continue;
    if (body[field] === null) { data[field] = null; continue; }
    const result = parseOptionalNumber(body[field], field, { min: 1, max: field === "rankingYear" ? 2200 : 1000000 });
    if (result.error || !Number.isInteger(result.value)) return { error: `${field} must be a positive integer.` };
    data[field] = result.value;
  }
  for (const field of ["tuitionMin", "tuitionMax", "ieltsOverallMin"]) {
    if (body[field] === undefined) continue;
    const result = parseOptionalNumber(body[field], field, { min: 0, max: field === "ieltsOverallMin" ? 9 : undefined });
    if (result.error) return { error: result.error };
    data[field] = result.value;
  }
  if (data.tuitionMin != null && data.tuitionMax != null && data.tuitionMin > data.tuitionMax) return { error: "tuitionMin cannot exceed tuitionMax." };
  if (data.ieltsOverallMin != null && data.ieltsOverallMin > 9) return { error: "ieltsOverallMin cannot exceed 9." };
  const currency = parseCurrency(body.tuitionCurrency, "tuitionCurrency");
  if (currency.error) return { error: currency.error };
  if (body.tuitionCurrency !== undefined) data.tuitionCurrency = currency.value;
  const hasTuition = data.tuitionMin != null || data.tuitionMax != null;
  if (!partial && hasTuition && !data.tuitionCurrency) return { error: "tuitionCurrency is required when tuition values are provided." };
  if (body.fieldsOfStudy !== undefined) {
    if (!Array.isArray(body.fieldsOfStudy) || body.fieldsOfStudy.length > 100 || body.fieldsOfStudy.some((v) => typeof v !== "string" || !v.trim() || v.length > 100)) {
      return { error: "fieldsOfStudy must be an array of up to 100 non-empty strings (100 characters maximum)." };
    }
    data.fieldsOfStudy = [...new Set(body.fieldsOfStudy.map((value) => value.trim()))];
  }
  const website = validateUrl(body.website, "website");
  if (website.error) return { error: website.error };
  if (body.website !== undefined) data.website = website.value;
  return { data };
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
      const parsed = parseCatalogStatus(requestedStatus);
      if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
      where.status = parsed.value;
    }
  }
  if (req.query.countryId) where.countryId = String(req.query.countryId);
  if (req.query.field) where.fieldsOfStudy = { has: String(req.query.field).slice(0, 100) };
  const rankingFilters = {};
  for (const filter of ["minRanking", "maxRanking"]) {
    if (req.query[filter] === undefined) continue;
    const value = Number(req.query[filter]);
    if (!Number.isInteger(value) || value < 1 || value > 1000000) {
      return res.status(400).json({ success: false, message: filter + " must be a positive integer." });
    }
    rankingFilters[filter === "minRanking" ? "gte" : "lte"] = value;
  }
  if (rankingFilters.gte !== undefined && rankingFilters.lte !== undefined && rankingFilters.gte > rankingFilters.lte) {
    return res.status(400).json({ success: false, message: "minRanking cannot exceed maxRanking." });
  }
  if (Object.keys(rankingFilters).length) where.ranking = rankingFilters;
  const sortBy = String(req.query.sortBy ?? "ranking").toLowerCase();
  if (!["ranking", "name", "recent"].includes(sortBy)) {
    return res.status(400).json({ success: false, message: "sortBy must be ranking, name, or recent." });
  }
  const orderBy = sortBy === "name"
    ? { name: "asc" }
    : sortBy === "recent"
      ? { updatedAt: "desc" }
      : [{ ranking: { sort: "asc", nulls: "last" } }, { name: "asc" }];
  if (req.query.q) {
    const q = String(req.query.q).trim().slice(0, 120);
    if (q) {
      where.OR = ["name", "description", "englishRequirement", "rankingSource", "website"]
        .map((field) => ({ [field]: { contains: q, mode: "insensitive" } }));
    }
  }
  try {
    const [universities, total] = await Promise.all([
      prisma.university.findMany({ where, include: adminInclude, orderBy, skip: pagination.skip, take: pagination.pageSize }),
      prisma.university.count({ where }),
    ]);
    return res.json({ success: true, universities, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Admin university list error:"); }
});

adminRoutes.get("/:id", async (req, res) => {
  try {
    const university = await prisma.university.findUnique({ where: { id: req.params.id }, include: adminInclude });
    if (!university) return res.status(404).json({ success: false, message: "University not found." });
    return res.json({ success: true, university });
  } catch (error) { return sendPrismaError(res, error, "Admin university detail error:"); }
});

export function createAdminUniversityMutationHandlers({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  return {
    create: async (req, res) => {
      const { data, error } = validateUniversity(req.body ?? {});
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined && String(req.body.status).toUpperCase() !== "DRAFT") return res.status(400).json({ success: false, message: "New university records must start in DRAFT status." });
      try {
        const university = await auditTransaction(db, req, async (transaction, audit) => {
          const country = await transaction.country.findUnique({ where: { id: data.countryId }, select: { id: true } });
          if (!country) throw controlError("ADMIN_AUDIT_VALIDATION", "countryId does not match an existing country.");
          const created = await transaction.university.create({ data, include: adminInclude });
          await audit.record({ action: "university.create", resourceType: "UNIVERSITY", resourceId: created.id, metadata: { status: created.status } });
          return created;
        });
        return res.status(201).json({ success: true, university });
      } catch (error) {
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin university create error:");
      }
    },
    update: async (req, res) => {
      const { data, error } = validateUniversity(req.body ?? {}, true);
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined) {
        const status = parseCatalogStatus(req.body.status);
        if (status.error) return res.status(400).json({ success: false, message: status.error });
        data.status = status.value;
      }
      try {
        const university = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.university.findUnique({ where: { id: req.params.id } });
          if (!existing) throw controlError(NOT_FOUND);
          if (data.countryId && !(await transaction.country.findUnique({ where: { id: data.countryId }, select: { id: true } }))) {
            throw controlError("ADMIN_AUDIT_VALIDATION", "countryId does not match an existing country.");
          }
          const tuitionMin = data.tuitionMin !== undefined ? data.tuitionMin : existing.tuitionMin;
          const tuitionMax = data.tuitionMax !== undefined ? data.tuitionMax : existing.tuitionMax;
          const tuitionCurrency = data.tuitionCurrency !== undefined ? data.tuitionCurrency : existing.tuitionCurrency;
          if ((tuitionMin != null || tuitionMax != null) !== (tuitionCurrency != null)) throw controlError("ADMIN_AUDIT_VALIDATION", "tuition values and tuitionCurrency must be provided together.");
          if (tuitionMin != null && tuitionMax != null && Number(tuitionMin) > Number(tuitionMax)) throw controlError("ADMIN_AUDIT_VALIDATION", "tuitionMin cannot exceed tuitionMax.");
          const updated = await transaction.university.update({ where: { id: req.params.id }, data, include: adminInclude });
          const changedFields = changedFieldNames(existing, data);
          await audit.record(updateAuditMetadata("university.update", existing, updated, changedFields));
          return updated;
        });
        return res.json({ success: true, university });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "University not found." });
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin university update error:");
      }
    },
    archive: async (req, res) => {
      try {
        const university = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.university.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
          if (!existing) throw controlError(NOT_FOUND);
          const updated = await transaction.university.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
          await audit.record({ action: "university.archive", resourceType: "UNIVERSITY", resourceId: existing.id, metadata: { previousStatus: existing.status, newStatus: updated.status } });
          return updated;
        });
        return res.json({ success: true, university });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "University not found." });
        return sendPrismaError(res, error, "Admin university archive error:");
      }
    },
  };
}

const universityMutationHandlers = createAdminUniversityMutationHandlers();
adminRoutes.post("/", universityMutationHandlers.create);
adminRoutes.patch("/:id", universityMutationHandlers.update);
adminRoutes.delete("/:id", universityMutationHandlers.archive);

export { publicRoutes as universityRoutes, adminRoutes as adminUniversityRoutes };
