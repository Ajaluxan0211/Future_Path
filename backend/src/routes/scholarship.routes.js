import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";
import { changedFieldNames, sameIdSet } from "../services/adminMutationMetadata.js";
import {
  paginationResponse,
  parseCatalogStatus,
  parseCurrency,
  parseIdArray,
  parseOptionalNumber,
  parsePagination,
  parseString,
  sendPrismaError,
  validateUrl,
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
const publicInclude = {
  countries: { where: { country: { status: "ACTIVE" } }, include: { country: { select: { id: true, name: true, code: true } } } },
  universities: { where: { university: { status: "PUBLISHED", country: { status: "ACTIVE" } } }, include: { university: { select: { id: true, name: true, slug: true, country: { select: { id: true, name: true, code: true } } } } } },
};
const adminInclude = {
  countries: { include: { country: { select: { id: true, name: true, code: true, status: true } } } },
  universities: { include: { university: { select: { id: true, name: true, slug: true, countryId: true, status: true, country: { select: { id: true, name: true, status: true } } } } } },
};

function publicWhere(query) {
  const where = {
    status: "PUBLISHED",
    OR: [
      { isGlobal: true },
      { countries: { some: { country: { status: "ACTIVE" } } } },
      { universities: { some: { university: { status: "PUBLISHED", country: { status: "ACTIVE" } } } } },
    ],
  };
  const conditions = [];
  if (query.countryId) {
    const countryId = String(query.countryId);
    conditions.push({ OR: [
      { isGlobal: true },
      { countries: { some: { countryId, country: { status: "ACTIVE" } } } },
      { universities: { some: { university: { countryId, status: "PUBLISHED", country: { status: "ACTIVE" } } } } },
    ] });
  }
  if (query.universityId) conditions.push({ universities: { some: { universityId: String(query.universityId), university: { status: "PUBLISHED", country: { status: "ACTIVE" } } } } });
  if (query.q) {
    const q = String(query.q).trim().slice(0, 120);
    conditions.push({ OR: ["name", "provider", "eligibility", "applicationInformation"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } })) });
  }
  if (query.fundingType) conditions.push({ fundingType: { equals: String(query.fundingType).slice(0, 100), mode: "insensitive" } });
  if (conditions.length) where.AND = conditions;
  return where;
}

publicRoutes.get("/", async (req, res) => {
  const pagination = parsePagination(req.query);
  if (pagination.error) return res.status(400).json({ success: false, message: pagination.error });
  try {
    const where = publicWhere(req.query);
    const [scholarships, total] = await Promise.all([
      prisma.scholarship.findMany({ where, include: publicInclude, orderBy: [{ deadline: "asc" }, { name: "asc" }], skip: pagination.skip, take: pagination.pageSize }),
      prisma.scholarship.count({ where }),
    ]);
    return res.json({ success: true, scholarships, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Public scholarship list error:"); }
});

publicRoutes.get("/:id", async (req, res) => {
  try {
    const scholarship = await prisma.scholarship.findFirst({ where: { id: req.params.id, ...publicWhere({}) }, include: publicInclude });
    if (!scholarship) return res.status(404).json({ success: false, message: "Scholarship not found." });
    return res.json({ success: true, scholarship });
  } catch (error) { return sendPrismaError(res, error, "Public scholarship detail error:"); }
});

function validateScholarship(body, partial = false) {
  const data = {};
  const stringFields = {
    name: { required: !partial, max: 240 },
    provider: { max: 240 }, fundingType: { max: 100 }, eligibility: { max: 20000 },
    applicationInformation: { max: 20000 },
  };
  for (const [field, options] of Object.entries(stringFields)) {
    const result = parseString(body[field], field, options);
    if (result.error) return { error: result.error };
    if (result.value !== undefined) data[field] = result.value;
  }
  if (body.slug !== undefined || !partial) {
    const slug = validateSlug(body.slug, "slug", 180);
    if (slug.error) return { error: slug.error };
    data.slug = slug.value;
  }
  if (body.fundingAmount !== undefined) {
    const amount = parseOptionalNumber(body.fundingAmount, "fundingAmount");
    if (amount.error) return { error: amount.error };
    data.fundingAmount = amount.value;
  }
  const currency = parseCurrency(body.fundingCurrency, "fundingCurrency");
  if (currency.error) return { error: currency.error };
  if (body.fundingCurrency !== undefined) data.fundingCurrency = currency.value;
  if (!partial && ((data.fundingAmount != null) !== (data.fundingCurrency != null))) return { error: "fundingAmount and fundingCurrency must be provided together." };
  const url = validateUrl(body.applicationUrl, "applicationUrl");
  if (url.error) return { error: url.error };
  if (body.applicationUrl !== undefined) data.applicationUrl = url.value;
  if (body.deadline !== undefined) {
    if (body.deadline === null || body.deadline === "") data.deadline = null;
    else {
      if (typeof body.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.deadline)) return { error: "deadline must use YYYY-MM-DD format." };
      const date = new Date(`${body.deadline}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== body.deadline) return { error: "deadline must be a valid calendar date." };
      data.deadline = date;
    }
  }
  if (body.isGlobal !== undefined) {
    if (typeof body.isGlobal !== "boolean") return { error: "isGlobal must be a boolean." };
    data.isGlobal = body.isGlobal;
  }
  const countryIds = parseIdArray(body.countryIds, "countryIds");
  if (countryIds.error) return { error: countryIds.error };
  const universityIds = parseIdArray(body.universityIds, "universityIds");
  if (universityIds.error) return { error: universityIds.error };
  return { data, countryIds: countryIds.value, universityIds: universityIds.value };
}

async function validateRelations(database, countryIds, universityIds, isGlobal) {
  if (!isGlobal && !countryIds?.length && !universityIds?.length) return "A non-global scholarship must be associated with at least one country or university.";
  if (countryIds?.length) {
    const countries = await database.country.findMany({ where: { id: { in: countryIds } }, select: { id: true } });
    if (countries.length !== countryIds.length) return "One or more countryIds do not match existing countries.";
  }
  if (universityIds?.length) {
    const universities = await database.university.findMany({ where: { id: { in: universityIds } }, select: { id: true, countryId: true } });
    if (universities.length !== universityIds.length) return "One or more universityIds do not match existing universities.";
  }
  return null;
}

function relationCreate(countryIds = [], universityIds = []) {
  return {
    countries: { create: countryIds.map((countryId) => ({ country: { connect: { id: countryId } } })) },
    universities: { create: universityIds.map((universityId) => ({ university: { connect: { id: universityId } } })) },
  };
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
  const conditions = [];
  if (req.query.countryId) {
    const countryId = String(req.query.countryId);
    conditions.push({
      OR: [
        { isGlobal: true },
        { countries: { some: { countryId } } },
        { universities: { some: { university: { countryId } } } },
      ],
    });
  }
  if (req.query.universityId) {
    conditions.push({ universities: { some: { universityId: String(req.query.universityId) } } });
  }
  if (req.query.fundingType) {
    conditions.push({ fundingType: { equals: String(req.query.fundingType).trim().slice(0, 100), mode: "insensitive" } });
  }
  if (req.query.q) {
    const q = String(req.query.q).trim().slice(0, 120);
    if (q) {
      conditions.push({
        OR: ["name", "provider", "fundingType", "eligibility", "applicationInformation"]
          .map((field) => ({ [field]: { contains: q, mode: "insensitive" } })),
      });
    }
  }
  if (conditions.length) where.AND = conditions;
  const sortBy = String(req.query.sortBy ?? "recent").toLowerCase();
  if (!["recent", "name", "deadline", "fundingamount"].includes(sortBy)) {
    return res.status(400).json({ success: false, message: "sortBy must be recent, name, deadline, or fundingAmount." });
  }
  const orderBy = sortBy === "name"
    ? { name: "asc" }
    : sortBy === "deadline"
      ? [{ deadline: { sort: "asc", nulls: "last" } }, { name: "asc" }]
      : sortBy === "fundingamount"
        ? [{ fundingAmount: { sort: "desc", nulls: "last" } }, { name: "asc" }]
        : { updatedAt: "desc" };
  try {
    const [scholarships, total] = await Promise.all([
      prisma.scholarship.findMany({ where, include: adminInclude, orderBy, skip: pagination.skip, take: pagination.pageSize }),
      prisma.scholarship.count({ where }),
    ]);
    return res.json({ success: true, scholarships, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Admin scholarship list error:"); }
});

adminRoutes.get("/:id", async (req, res) => {
  try {
    const scholarship = await prisma.scholarship.findUnique({ where: { id: req.params.id }, include: adminInclude });
    if (!scholarship) return res.status(404).json({ success: false, message: "Scholarship not found." });
    return res.json({ success: true, scholarship });
  } catch (error) { return sendPrismaError(res, error, "Admin scholarship detail error:"); }
});

export function createAdminScholarshipMutationHandlers({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  return {
    create: async (req, res) => {
      const { data, countryIds, universityIds, error } = validateScholarship(req.body ?? {});
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined && String(req.body.status).toUpperCase() !== "DRAFT") return res.status(400).json({ success: false, message: "New scholarship records must start in DRAFT status." });
      try {
        const scholarship = await auditTransaction(db, req, async (transaction, audit) => {
          const relationError = await validateRelations(transaction, countryIds, universityIds, data.isGlobal ?? false);
          if (relationError) throw controlError("ADMIN_AUDIT_VALIDATION", relationError);
          const created = await transaction.scholarship.create({
            data: { ...data, ...relationCreate(countryIds, universityIds) },
            include: adminInclude,
          });
          await audit.record({ action: "scholarship.create", resourceType: "SCHOLARSHIP", resourceId: created.id, metadata: { status: created.status } });
          return created;
        });
        return res.status(201).json({ success: true, scholarship });
      } catch (error) {
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin scholarship create error:");
      }
    },
    update: async (req, res) => {
      const { data, countryIds, universityIds, error } = validateScholarship(req.body ?? {}, true);
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined) {
        const status = parseCatalogStatus(req.body.status);
        if (status.error) return res.status(400).json({ success: false, message: status.error });
        data.status = status.value;
      }
      try {
        const scholarship = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.scholarship.findUnique({
            where: { id: req.params.id },
            include: { countries: { select: { countryId: true } }, universities: { select: { universityId: true } } },
          });
          if (!existing) throw controlError(NOT_FOUND);
          const nextCountryIds = countryIds ?? existing.countries.map((relation) => relation.countryId);
          const nextUniversityIds = universityIds ?? existing.universities.map((relation) => relation.universityId);
          const relationError = await validateRelations(transaction, nextCountryIds, nextUniversityIds, data.isGlobal ?? existing.isGlobal);
          if (relationError) throw controlError("ADMIN_AUDIT_VALIDATION", relationError);
          const fundingAmount = data.fundingAmount !== undefined ? data.fundingAmount : existing.fundingAmount;
          const fundingCurrency = data.fundingCurrency !== undefined ? data.fundingCurrency : existing.fundingCurrency;
          if ((fundingAmount != null) !== (fundingCurrency != null)) throw controlError("ADMIN_AUDIT_VALIDATION", "fundingAmount and fundingCurrency must be provided together.");

          const changedFields = changedFieldNames(existing, data);
          const previousCountryIds = existing.countries.map((relation) => relation.countryId);
          const previousUniversityIds = existing.universities.map((relation) => relation.universityId);
          if (countryIds !== undefined && !sameIdSet(previousCountryIds, countryIds)) changedFields.push("countries");
          if (universityIds !== undefined && !sameIdSet(previousUniversityIds, universityIds)) changedFields.push("universities");
          if (countryIds !== undefined) data.countries = { deleteMany: {}, create: relationCreate(countryIds, []).countries.create };
          if (universityIds !== undefined) data.universities = { deleteMany: {}, create: relationCreate([], universityIds).universities.create };
          const updated = await transaction.scholarship.update({ where: { id: req.params.id }, data, include: adminInclude });
          const metadata = { changedFields };
          if (changedFields.includes("status")) {
            metadata.previousStatus = existing.status;
            metadata.newStatus = updated.status;
          }
          await audit.record({ action: "scholarship.update", resourceType: "SCHOLARSHIP", resourceId: existing.id, metadata });
          return updated;
        });
        return res.json({ success: true, scholarship });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Scholarship not found." });
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin scholarship update error:");
      }
    },
    archive: async (req, res) => {
      try {
        const scholarship = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.scholarship.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
          if (!existing) throw controlError(NOT_FOUND);
          const updated = await transaction.scholarship.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
          await audit.record({ action: "scholarship.archive", resourceType: "SCHOLARSHIP", resourceId: existing.id, metadata: { previousStatus: existing.status, newStatus: updated.status } });
          return updated;
        });
        return res.json({ success: true, scholarship });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Scholarship not found." });
        return sendPrismaError(res, error, "Admin scholarship archive error:");
      }
    },
  };
}

const scholarshipMutationHandlers = createAdminScholarshipMutationHandlers();
adminRoutes.post("/", scholarshipMutationHandlers.create);
adminRoutes.patch("/:id", scholarshipMutationHandlers.update);
adminRoutes.delete("/:id", scholarshipMutationHandlers.archive);

export { publicRoutes as scholarshipRoutes, adminRoutes as adminScholarshipRoutes };
