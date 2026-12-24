import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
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

async function validateCountryAndUniversities(countryId, universityIds) {
  const country = await prisma.country.findUnique({ where: { id: countryId }, select: { id: true } });
  if (!country) return "countryId does not match an existing country.";
  if (!universityIds?.length) return null;
  const universities = await prisma.university.findMany({ where: { id: { in: universityIds }, countryId }, select: { id: true } });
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

adminRoutes.post("/", async (req, res) => {
  const { data, universityIds, error } = validateCourse(req.body ?? {});
  if (error) return res.status(400).json({ success: false, message: error });
  if (req.body?.status !== undefined && String(req.body.status).toUpperCase() !== "DRAFT") return res.status(400).json({ success: false, message: "New course records must start in DRAFT status." });
  try {
    const relationError = await validateCountryAndUniversities(data.countryId, universityIds);
    if (relationError) return res.status(400).json({ success: false, message: relationError });
    const course = await prisma.course.create({
      data: { ...data, universities: { create: (universityIds ?? []).map((universityId) => ({ university: { connect: { id: universityId } } })) } },
      include: adminCatalogFields,
    });
    return res.status(201).json({ success: true, course });
  } catch (err) { return sendPrismaError(res, err, "Admin course create error:"); }
});

adminRoutes.patch("/:id", async (req, res) => {
  const { data, universityIds, error } = validateCourse(req.body ?? {}, true);
  if (error) return res.status(400).json({ success: false, message: error });
  if (req.body?.status !== undefined) {
    const status = parseCatalogStatus(req.body.status);
    if (status.error) return res.status(400).json({ success: false, message: status.error });
    data.status = status.value;
  }
  try {
    const current = await prisma.course.findUnique({ where: { id: req.params.id }, select: { countryId: true, tuitionAmount: true, tuitionCurrency: true, durationMin: true, durationMax: true, universities: { select: { universityId: true } } } });
    if (!current) return res.status(404).json({ success: false, message: "Course not found." });
    const countryId = data.countryId ?? current.countryId;
    const nextUniversityIds = universityIds ?? current.universities.map((relation) => relation.universityId);
    const relationError = await validateCountryAndUniversities(countryId, nextUniversityIds);
    if (relationError) return res.status(400).json({ success: false, message: relationError });
    const tuitionAmount = data.tuitionAmount !== undefined ? data.tuitionAmount : current.tuitionAmount;
    const tuitionCurrency = data.tuitionCurrency !== undefined ? data.tuitionCurrency : current.tuitionCurrency;
    if ((tuitionAmount != null) !== (tuitionCurrency != null)) return res.status(400).json({ success: false, message: "tuitionAmount and tuitionCurrency must be provided together." });
    const durationMin = data.durationMin !== undefined ? data.durationMin : current.durationMin;
    const durationMax = data.durationMax !== undefined ? data.durationMax : current.durationMax;
    if (durationMin != null && durationMax != null && Number(durationMin) > Number(durationMax)) return res.status(400).json({ success: false, message: "durationMin cannot exceed durationMax." });
    if (universityIds !== undefined) data.universities = { deleteMany: {}, create: universityIds.map((universityId) => ({ university: { connect: { id: universityId } } })) };
    const course = await prisma.course.update({ where: { id: req.params.id }, data, include: adminCatalogFields });
    return res.json({ success: true, course });
  } catch (err) { return sendPrismaError(res, err, "Admin course update error:"); }
});

adminRoutes.delete("/:id", async (req, res) => {
  try {
    const course = await prisma.course.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
    return res.json({ success: true, course });
  } catch (error) { return sendPrismaError(res, error, "Admin course archive error:"); }
});

export { publicRoutes as courseRoutes, adminRoutes as adminCourseRoutes };
