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
const catalogFields = {
  country: { select: { id: true, name: true, code: true } },
  universities: {
    where: { university: { status: "PUBLISHED", country: { status: "ACTIVE" } } },
    select: { university: { select: { id: true, name: true, slug: true, countryId: true } } },
  },
};
const adminCatalogFields = {
  country: { select: { id: true, name: true, code: true, flag: true, status: true } },
  universities: {
    select: { university: { select: { id: true, name: true, slug: true, countryId: true, status: true } } },
  },
};

function publicWhere(query) {
  const where = { status: "PUBLISHED", country: { status: "ACTIVE" } };
  if (query.countryId) where.countryId = String(query.countryId);
  if (query.category) where.category = { equals: String(query.category), mode: "insensitive" };
  if (query.subject) where.subject = { equals: String(query.subject), mode: "insensitive" };
  if (query.universityId) {
    where.universities = {
      some: {
        universityId: String(query.universityId),
        university: { status: "PUBLISHED", country: { status: "ACTIVE" } },
      },
    };
  }
  if (query.q) {
    const q = String(query.q).trim().slice(0, 120);
    where.OR = ["title", "category", "subject", "entryRequirements", "englishRequirement"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } }));
  }
  return where;
}

publicRoutes.get("/", async (req, res) => {
  const pagination = parsePagination(req.query);
  if (pagination.error) return res.status(400).json({ success: false, message: pagination.error });
  try {
    const where = publicWhere(req.query);
    const [courses, total] = await Promise.all([
      prisma.course.findMany({ where, include: catalogFields, orderBy: { title: "asc" }, skip: pagination.skip, take: pagination.pageSize }),
      prisma.course.count({ where }),
    ]);
    return res.json({ success: true, courses, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) {
    return sendPrismaError(res, error, "Public course list error:");
  }
});

publicRoutes.get("/:id", async (req, res) => {
  try {
    const course = await prisma.course.findFirst({ where: { id: req.params.id, ...publicWhere({}) }, include: catalogFields });
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });
    return res.json({ success: true, course });
  } catch (error) {
    return sendPrismaError(res, error, "Public course detail error:");
  }
});

function validateCourse(body, partial = false) {
  const data = {};
  const stringFields = {
    title: { required: !partial, max: 240 },
    category: { required: !partial, max: 80 }, subject: { required: !partial, max: 100 },
    countryId: { required: !partial, max: 100 }, entryRequirements: { max: 20000 },
    englishRequirement: { max: 160 }, intake: { max: 240 },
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
  for (const field of ["tuitionAmount", "durationMin", "durationMax"]) {
    const result = parseOptionalNumber(body[field], field);
    if (result.error) return { error: result.error };
    if (body[field] !== undefined) data[field] = result.value;
  }
  if (data.durationMin != null && data.durationMax != null && data.durationMin > data.durationMax) return { error: "durationMin cannot exceed durationMax." };
  const currency = parseCurrency(body.tuitionCurrency, "tuitionCurrency");
  if (currency.error) return { error: currency.error };
  if (body.tuitionCurrency !== undefined) data.tuitionCurrency = currency.value;
  if (!partial && ((data.tuitionAmount != null) !== (data.tuitionCurrency != null))) {
    return { error: "tuitionAmount and tuitionCurrency must be provided together." };
  }
  if (body.tuitionPeriod !== undefined) {
    if (!["TOTAL", "YEAR", "SEMESTER", null].includes(body.tuitionPeriod)) return { error: "tuitionPeriod is invalid." };
    data.tuitionPeriod = body.tuitionPeriod;
  }
  if (body.durationUnit !== undefined) {
    if (!["DAY", "WEEK", "MONTH", "YEAR", null].includes(body.durationUnit)) return { error: "durationUnit is invalid." };
    data.durationUnit = body.durationUnit;
  }
  const universities = parseIdArray(body.universityIds, "universityIds");
  if (universities.error) return { error: universities.error };
  return { data, universityIds: universities.value };
}

async function validateCountryAndUniversities(database, countryId, universityIds) {
  const country = await database.country.findUnique({ where: { id: countryId }, select: { id: true } });
  if (!country) return "countryId does not match an existing country.";
  if (!universityIds?.length) return null;
  const universities = await database.university.findMany({ where: { id: { in: universityIds }, countryId }, select: { id: true } });
  return universities.length === universityIds.length ? null : "All universityIds must refer to universities in the course country.";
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
  if (req.query.subject) where.subject = { equals: String(req.query.subject), mode: "insensitive" };
  if (req.query.q) {
    const q = String(req.query.q).trim().slice(0, 120);
    where.OR = [
      ...["title", "category", "subject"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } })),
      { universities: { some: { university: { name: { contains: q, mode: "insensitive" } } } } },
    ];
  }
  try {
    const [courses, total] = await Promise.all([
      prisma.course.findMany({ where, include: adminCatalogFields, orderBy: { updatedAt: "desc" }, skip: pagination.skip, take: pagination.pageSize }),
      prisma.course.count({ where }),
    ]);
    return res.json({ success: true, courses, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) { return sendPrismaError(res, error, "Admin course list error:"); }
});

adminRoutes.get("/:id", async (req, res) => {
  try {
    const course = await prisma.course.findUnique({ where: { id: req.params.id }, include: adminCatalogFields });
    if (!course) return res.status(404).json({ success: false, message: "Course not found." });
    return res.json({ success: true, course });
  } catch (error) { return sendPrismaError(res, error, "Admin course detail error:"); }
});

export function createAdminCourseMutationHandlers({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  return {
    create: async (req, res) => {
      const { data, universityIds, error } = validateCourse(req.body ?? {});
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined && String(req.body.status).toUpperCase() !== "DRAFT") return res.status(400).json({ success: false, message: "New course records must start in DRAFT status." });
      try {
        const course = await auditTransaction(db, req, async (transaction, audit) => {
          const relationError = await validateCountryAndUniversities(transaction, data.countryId, universityIds);
          if (relationError) throw controlError("ADMIN_AUDIT_VALIDATION", relationError);
          const created = await transaction.course.create({
            data: { ...data, universities: { create: (universityIds ?? []).map((universityId) => ({ university: { connect: { id: universityId } } })) } },
            include: adminCatalogFields,
          });
          await audit.record({ action: "course.create", resourceType: "COURSE", resourceId: created.id, metadata: { status: created.status } });
          return created;
        });
        return res.status(201).json({ success: true, course });
      } catch (error) {
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin course create error:");
      }
    },
    update: async (req, res) => {
      const { data, universityIds, error } = validateCourse(req.body ?? {}, true);
      if (error) return res.status(400).json({ success: false, message: error });
      if (req.body?.status !== undefined) {
        const status = parseCatalogStatus(req.body.status);
        if (status.error) return res.status(400).json({ success: false, message: status.error });
        data.status = status.value;
      }
      try {
        const course = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.course.findUnique({ where: { id: req.params.id }, include: { universities: { select: { universityId: true } } } });
          if (!existing) throw controlError(NOT_FOUND);
          const countryId = data.countryId ?? existing.countryId;
          const nextUniversityIds = universityIds ?? existing.universities.map((relation) => relation.universityId);
          const relationError = await validateCountryAndUniversities(transaction, countryId, nextUniversityIds);
          if (relationError) throw controlError("ADMIN_AUDIT_VALIDATION", relationError);
          const tuitionAmount = data.tuitionAmount !== undefined ? data.tuitionAmount : existing.tuitionAmount;
          const tuitionCurrency = data.tuitionCurrency !== undefined ? data.tuitionCurrency : existing.tuitionCurrency;
          if ((tuitionAmount != null) !== (tuitionCurrency != null)) throw controlError("ADMIN_AUDIT_VALIDATION", "tuitionAmount and tuitionCurrency must be provided together.");
          const durationMin = data.durationMin !== undefined ? data.durationMin : existing.durationMin;
          const durationMax = data.durationMax !== undefined ? data.durationMax : existing.durationMax;
          if (durationMin != null && durationMax != null && Number(durationMin) > Number(durationMax)) throw controlError("ADMIN_AUDIT_VALIDATION", "durationMin cannot exceed durationMax.");

          const scalarData = { ...data };
          const changedFields = changedFieldNames(existing, scalarData);
          const previousUniversityIds = existing.universities.map((relation) => relation.universityId);
          if (universityIds !== undefined && !sameIdSet(previousUniversityIds, universityIds)) changedFields.push("universities");
          if (universityIds !== undefined) data.universities = { deleteMany: {}, create: universityIds.map((universityId) => ({ university: { connect: { id: universityId } } })) };
          const updated = await transaction.course.update({ where: { id: req.params.id }, data, include: adminCatalogFields });
          const metadata = { changedFields };
          if (changedFields.includes("status")) {
            metadata.previousStatus = existing.status;
            metadata.newStatus = updated.status;
          }
          await audit.record({ action: "course.update", resourceType: "COURSE", resourceId: existing.id, metadata });
          return updated;
        });
        return res.json({ success: true, course });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Course not found." });
        if (error?.code === "ADMIN_AUDIT_VALIDATION") return res.status(400).json({ success: false, message: error.message });
        return sendPrismaError(res, error, "Admin course update error:");
      }
    },
    archive: async (req, res) => {
      try {
        const course = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.course.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
          if (!existing) throw controlError(NOT_FOUND);
          const updated = await transaction.course.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
          await audit.record({ action: "course.archive", resourceType: "COURSE", resourceId: existing.id, metadata: { previousStatus: existing.status, newStatus: updated.status } });
          return updated;
        });
        return res.json({ success: true, course });
      } catch (error) {
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Course not found." });
        return sendPrismaError(res, error, "Admin course archive error:");
      }
    },
  };
}

const courseMutationHandlers = createAdminCourseMutationHandlers();
adminRoutes.post("/", courseMutationHandlers.create);
adminRoutes.patch("/:id", courseMutationHandlers.update);
adminRoutes.delete("/:id", courseMutationHandlers.archive);

export { publicRoutes as courseRoutes, adminRoutes as adminCourseRoutes };
