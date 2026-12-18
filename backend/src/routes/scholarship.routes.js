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
  validateUrl,
  validateSlug,
} from "../lib/catalog.js";

const publicRoutes = express.Router();
const adminRoutes = express.Router();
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

async function validateRelations(countryIds, universityIds, isGlobal) {
  if (!isGlobal && !countryIds?.length && !universityIds?.length) return "A non-global scholarship must be associated with at least one country or university.";
  if (countryIds?.length) {
    const countries = await prisma.country.findMany({ where: { id: { in: countryIds } }, select: { id: true } });
    if (countries.length !== countryIds.length) return "One or more countryIds do not match existing countries.";
  }
  if (universityIds?.length) {
    const universities = await prisma.university.findMany({ where: { id: { in: universityIds } }, select: { id: true, countryId: true } });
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

adminRoutes.post("/", async (req, res) => {
  const { data, countryIds, universityIds, error } = validateScholarship(req.body ?? {});
  if (error) return res.status(400).json({ success: false, message: error });
  if (req.body?.status !== undefined && String(req.body.status).toUpperCase() !== "DRAFT") return res.status(400).json({ success: false, message: "New scholarship records must start in DRAFT status." });
  try {
    const relationError = await validateRelations(countryIds, universityIds, data.isGlobal ?? false);
    if (relationError) return res.status(400).json({ success: false, message: relationError });
    const scholarship = await prisma.scholarship.create({
      data: { ...data, ...relationCreate(countryIds, universityIds) },
      include: adminInclude,
    });
    return res.status(201).json({ success: true, scholarship });
  } catch (err) { return sendPrismaError(res, err, "Admin scholarship create error:"); }
});

adminRoutes.patch("/:id", async (req, res) => {
  const { data, countryIds, universityIds, error } = validateScholarship(req.body ?? {}, true);
  if (error) return res.status(400).json({ success: false, message: error });
  if (req.body?.status !== undefined) {
    const status = parseCatalogStatus(req.body.status);
    if (status.error) return res.status(400).json({ success: false, message: status.error });
    data.status = status.value;
  }
  try {
    const current = await prisma.scholarship.findUnique({ where: { id: req.params.id }, include: { countries: { select: { countryId: true } }, universities: { select: { universityId: true } } } });
    if (!current) return res.status(404).json({ success: false, message: "Scholarship not found." });
    const nextCountryIds = countryIds ?? current.countries.map((relation) => relation.countryId);
    const nextUniversityIds = universityIds ?? current.universities.map((relation) => relation.universityId);
    const relationError = await validateRelations(nextCountryIds, nextUniversityIds, data.isGlobal ?? current.isGlobal);
    if (relationError) return res.status(400).json({ success: false, message: relationError });
    const fundingAmount = data.fundingAmount !== undefined ? data.fundingAmount : current.fundingAmount;
    const fundingCurrency = data.fundingCurrency !== undefined ? data.fundingCurrency : current.fundingCurrency;
    if ((fundingAmount != null) !== (fundingCurrency != null)) return res.status(400).json({ success: false, message: "fundingAmount and fundingCurrency must be provided together." });
    if (countryIds !== undefined) data.countries = { deleteMany: {}, create: relationCreate(countryIds, []).countries.create };
    if (universityIds !== undefined) data.universities = { deleteMany: {}, create: relationCreate([], universityIds).universities.create };
    const scholarship = await prisma.scholarship.update({ where: { id: req.params.id }, data, include: adminInclude });
    return res.json({ success: true, scholarship });
  } catch (err) { return sendPrismaError(res, err, "Admin scholarship update error:"); }
});

adminRoutes.delete("/:id", async (req, res) => {
  try {
    const scholarship = await prisma.scholarship.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
    return res.json({ success: true, scholarship });
  } catch (error) { return sendPrismaError(res, error, "Admin scholarship archive error:"); }
});

export { publicRoutes as scholarshipRoutes, adminRoutes as adminScholarshipRoutes };
