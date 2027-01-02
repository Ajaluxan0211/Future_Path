
import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";
import { changedFieldNames } from "../services/adminMutationMetadata.js";

const router = express.Router();
const NOT_FOUND = "ADMIN_AUDIT_MUTATION_NOT_FOUND";

function controlError(code, message = code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function serializationConflict(res) {
  return res.status(409).json({ success: false, message: "The record changed during this request. Please retry." });
}

const VALID_STATUSES = ["ACTIVE", "INACTIVE", "PENDING"];

const REQUIRED_STRING_FIELDS = ["name", "code", "region"];

const STRING_FIELDS = [
  "name",
  "code",
  "flag",
  "region",
  "image",
  "description",
  "tuitionCurrency",
  "seoTitle",
  "seoDescription",

  // Comparison fields
  "visaFee",
  "processingTime",
  "postStudyWork",
  "costOfLiving",
  "prPathway",
];

const OPTIONAL_STRING_FIELDS = [
  "image",
  "description",
  "seoTitle",
  "seoDescription",
  "visaFee",
  "processingTime",
  "postStudyWork",
  "costOfLiving",
  "prPathway",
];

const NUMBER_FIELDS = [
  "tuitionMin",
  "tuitionMax",
  "approval",
  "universities",
  "scholarships",
];

const ARRAY_FIELDS = [
  "tags",
  "visas",
  "popularCourses",
];

// ==========================================
// VALIDATION
// ==========================================

function validateCountry(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Invalid country data.";
  }

  if (!partial) {
    for (const field of REQUIRED_STRING_FIELDS) {
      if (
        typeof body[field] !== "string" ||
        !body[field].trim()
      ) {
        return `${field} is required.`;
      }
    }
  }

  for (const field of STRING_FIELDS) {
    if (body[field] === undefined) continue;

    const isOptional = OPTIONAL_STRING_FIELDS.includes(field);

    if (typeof body[field] !== "string") {
      return `${field} must be a string.`;
    }

    if (!isOptional && !body[field].trim()) {
      return `${field} cannot be empty.`;
    }
  }

  if (body.code && body.code.trim().length > 3) {
    return "Country code must not exceed 3 characters.";
  }

  for (const field of NUMBER_FIELDS) {
    if (body[field] !== undefined) {
      const value = Number(body[field]);

      if (!Number.isInteger(value) || value < 0) {
        return `${field} must be a non-negative whole number.`;
      }
    }
  }

  if (
    body.approval !== undefined &&
    Number(body.approval) > 100
  ) {
    return "Approval must be between 0 and 100.";
  }

  if (
    body.tuitionMin !== undefined &&
    body.tuitionMax !== undefined &&
    Number(body.tuitionMin) > Number(body.tuitionMax)
  ) {
    return "Minimum tuition cannot exceed maximum tuition.";
  }

  if (
    body.status !== undefined &&
    !VALID_STATUSES.includes(body.status)
  ) {
    return "Invalid country status.";
  }

  for (const field of ARRAY_FIELDS) {
    if (body[field] !== undefined) {
      if (
        !Array.isArray(body[field]) ||
        !body[field].every(
          (item) => typeof item === "string"
        )
      ) {
        return `${field} must be an array of strings.`;
      }
    }
  }

  return null;
}

// ==========================================
// BUILD DATABASE DATA
// ==========================================

function buildCountryData(body) {
  const data = {};

  for (const field of STRING_FIELDS) {
    if (body[field] !== undefined) {
      const value = body[field].trim();

      data[field] =
        OPTIONAL_STRING_FIELDS.includes(field) && value === ""
          ? null
          : value;
    }
  }

  for (const field of NUMBER_FIELDS) {
    if (body[field] !== undefined) {
      data[field] = Number(body[field]);
    }
  }

  for (const field of ARRAY_FIELDS) {
    if (body[field] !== undefined) {
      data[field] = body[field]
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }

  if (body.status !== undefined) {
    data.status = body.status;
  }

  return data;
}

export function createCountryMutationHandlers({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  const missing = () => controlError(NOT_FOUND);

  return {
    create: async (req, res) => {
      const validationError = validateCountry(req.body);
      if (validationError) return res.status(400).json({ success: false, message: validationError });
      try {
        const country = await auditTransaction(db, req, async (transaction, audit) => {
          const created = await transaction.country.create({ data: buildCountryData(req.body) });
          await audit.record({
            action: "country.create",
            resourceType: "COUNTRY",
            resourceId: created.id,
            metadata: { status: created.status },
          });
          return created;
        });
        return res.status(201).json({ success: true, message: "Country added successfully.", country });
      } catch (error) {
        console.error("Add country error:", error);
        if (error?.code === "P2002") return res.status(409).json({ success: false, message: "A country with this name or code already exists." });
        if (error?.code === "P2034") return serializationConflict(res);
        return res.status(500).json({ success: false, message: "Failed to add country." });
      }
    },
    update: async (req, res) => {
      const validationError = validateCountry(req.body, true);
      if (validationError) return res.status(400).json({ success: false, message: validationError });
      const data = buildCountryData(req.body);
      if (Object.keys(data).length === 0) return res.status(400).json({ success: false, message: "No country changes were provided." });
      try {
        const country = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.country.findUnique({ where: { id: req.params.id } });
          if (!existing) throw missing();
          const updated = await transaction.country.update({ where: { id: req.params.id }, data });
          const changedFields = changedFieldNames(existing, data);
          const metadata = { changedFields };
          if (changedFields.includes("status")) {
            metadata.previousStatus = existing.status;
            metadata.newStatus = updated.status;
          }
          await audit.record({ action: "country.update", resourceType: "COUNTRY", resourceId: existing.id, metadata });
          return updated;
        });
        return res.status(200).json({ success: true, message: "Country updated successfully.", country });
      } catch (error) {
        console.error("Update country error:", error);
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Country not found." });
        if (error?.code === "P2002") return res.status(409).json({ success: false, message: "Country name or code already exists." });
        if (error?.code === "P2034") return serializationConflict(res);
        return res.status(500).json({ success: false, message: "Failed to update country." });
      }
    },
    status: async (req, res) => {
      const { status } = req.body ?? {};
      if (!VALID_STATUSES.includes(status)) return res.status(400).json({ success: false, message: "Invalid country status." });
      try {
        const country = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.country.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
          if (!existing) throw missing();
          const updated = await transaction.country.update({ where: { id: req.params.id }, data: { status } });
          await audit.record({
            action: "country.status.change",
            resourceType: "COUNTRY",
            resourceId: existing.id,
            metadata: { previousStatus: existing.status, newStatus: updated.status },
          });
          return updated;
        });
        return res.status(200).json({ success: true, message: `Country status changed to ${status}.`, country });
      } catch (error) {
        console.error("Change country status error:", error);
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Country not found." });
        if (error?.code === "P2034") return serializationConflict(res);
        return res.status(500).json({ success: false, message: "Failed to change country status." });
      }
    },
    deactivate: async (req, res) => {
      try {
        const country = await auditTransaction(db, req, async (transaction, audit) => {
          const existing = await transaction.country.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
          if (!existing) throw missing();
          const updated = await transaction.country.update({ where: { id: req.params.id }, data: { status: "INACTIVE" } });
          await audit.record({
            action: "country.deactivate",
            resourceType: "COUNTRY",
            resourceId: existing.id,
            metadata: { previousStatus: existing.status, newStatus: updated.status },
          });
          return updated;
        });
        return res.status(200).json({ success: true, message: "Country deactivated successfully.", country });
      } catch (error) {
        console.error("Deactivate country error:", error);
        if (error?.code === NOT_FOUND || error?.code === "P2025") return res.status(404).json({ success: false, message: "Country not found." });
        if (error?.code === "P2034") return serializationConflict(res);
        return res.status(500).json({ success: false, message: "Failed to deactivate country." });
      }
    },
  };
}

// ==========================================
// PUBLIC: GET ACTIVE COUNTRIES
// GET /api/countries
// ==========================================

router.get("/", async (_req, res) => {
  try {
    const countries = await prisma.country.findMany({
      where: {
        status: "ACTIVE",
      },
      orderBy: {
        name: "asc",
      },
    });

    return res.status(200).json({
      success: true,
      count: countries.length,
      countries,
    });
  } catch (error) {
    console.error("Fetch public countries error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load countries.",
    });
  }
});

// ==========================================
// PUBLIC: GET COUNTRIES FOR COMPARISON
// GET /api/countries/comparison
// Counts describe published FuturePath catalog records, not national totals.
// This endpoint intentionally accepts no selection or other query parameters.
// ==========================================

const COMPARISON_COUNTRY_FIELDS = Object.freeze({
  id: true,
  name: true,
  code: true,
  flag: true,
  region: true,
  image: true,
});

function groupedCountsByCountry(rows, countryIds) {
  const counts = new Map(countryIds.map((id) => [id, 0]));
  for (const row of rows) {
    const value = row?._count?._all;
    if (!counts.has(row?.countryId) || !Number.isSafeInteger(value) || value < 0) {
      throw new Error("Comparison count query returned an invalid row.");
    }
    counts.set(row.countryId, value);
  }
  return counts;
}

export function createCountryComparisonHandler({ db = prisma } = {}) {
  return async (req, res) => {
    if (Object.keys(req.query ?? {}).length > 0) {
      return res.status(400).json({
        success: false,
        message: "Country comparison does not accept query parameters.",
      });
    }

    try {
      const countries = await db.country.findMany({
        where: { status: "ACTIVE" },
        select: COMPARISON_COUNTRY_FIELDS,
        orderBy: { name: "asc" },
      });
      const countryIds = countries.map(({ id }) => id);
      if (countryIds.length === 0) {
        return res.status(200).json({ success: true, count: 0, countries: [] });
      }

      const [universityRows, courseRows, visaRows, directScholarshipLinks, universityScholarshipLinks, globalScholarships] = await Promise.all([
        db.university.groupBy({
          by: ["countryId"],
          where: { countryId: { in: countryIds }, status: "PUBLISHED" },
          _count: { _all: true },
        }),
        db.course.groupBy({
          by: ["countryId"],
          where: { countryId: { in: countryIds }, status: "PUBLISHED" },
          _count: { _all: true },
        }),
        db.visa.groupBy({
          by: ["countryId"],
          where: { countryId: { in: countryIds }, status: "PUBLISHED" },
          _count: { _all: true },
        }),
        db.scholarshipCountry.findMany({
          where: {
            countryId: { in: countryIds },
            country: { status: "ACTIVE" },
            scholarship: { status: "PUBLISHED" },
          },
          select: { countryId: true, scholarshipId: true },
        }),
        db.scholarshipUniversity.findMany({
          where: {
            scholarship: { status: "PUBLISHED" },
            university: {
              countryId: { in: countryIds },
              status: "PUBLISHED",
              country: { status: "ACTIVE" },
            },
          },
          select: { scholarshipId: true, university: { select: { countryId: true } } },
        }),
        db.scholarship.findMany({
          where: { status: "PUBLISHED", isGlobal: true },
          select: { id: true },
        }),
      ]);

      const scholarshipIdsByCountry = new Map(countryIds.map((id) => [id, new Set()]));
      for (const link of directScholarshipLinks) {
        const scholarshipIds = scholarshipIdsByCountry.get(link.countryId);
        if (!scholarshipIds || typeof link.scholarshipId !== "string") {
          throw new Error("Direct scholarship count query returned an invalid row.");
        }
        scholarshipIds.add(link.scholarshipId);
      }
      for (const link of universityScholarshipLinks) {
        const countryId = link?.university?.countryId;
        const scholarshipIds = scholarshipIdsByCountry.get(countryId);
        if (!scholarshipIds || typeof link.scholarshipId !== "string") {
          throw new Error("University scholarship count query returned an invalid row.");
        }
        scholarshipIds.add(link.scholarshipId);
      }
      for (const scholarship of globalScholarships) {
        if (typeof scholarship?.id !== "string") {
          throw new Error("Global scholarship count query returned an invalid row.");
        }
        for (const scholarshipIds of scholarshipIdsByCountry.values()) {
          scholarshipIds.add(scholarship.id);
        }
      }

      const universities = groupedCountsByCountry(universityRows, countryIds);
      const courses = groupedCountsByCountry(courseRows, countryIds);
      const visaGuides = groupedCountsByCountry(visaRows, countryIds);
      const countriesWithCounts = countries.map((country) => ({
        ...country,
        catalogCounts: {
          universities: universities.get(country.id),
          courses: courses.get(country.id),
          scholarships: scholarshipIdsByCountry.get(country.id).size,
          visaGuides: visaGuides.get(country.id),
        },
      }));

      return res.status(200).json({
        success: true,
        count: countriesWithCounts.length,
        countries: countriesWithCounts,
      });
    } catch (error) {
      console.error("Fetch comparison countries error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to load comparison countries.",
      });
    }
  };
}

router.get("/comparison", createCountryComparisonHandler());

// ==========================================
// ADMIN: GET ALL COUNTRIES
// GET /api/countries/admin/all
// ==========================================

router.get(
  "/admin/all",
  requireAuth,
  requireAdmin,
  async (_req, res) => {
    try {
      const countries = await prisma.country.findMany({
        orderBy: {
          name: "asc",
        },
      });

      const counts = {
        total: countries.length,
        active: countries.filter(
          (country) => country.status === "ACTIVE"
        ).length,
        inactive: countries.filter(
          (country) => country.status === "INACTIVE"
        ).length,
        pending: countries.filter(
          (country) => country.status === "PENDING"
        ).length,
      };

      return res.status(200).json({
        success: true,
        countries,
        counts,
      });
    } catch (error) {
      console.error("Admin fetch countries error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to load admin countries.",
      });
    }
  }
);

// ==========================================
// ADMIN: ADD COUNTRY
// POST /api/countries
// ==========================================

const countryMutationHandlers = createCountryMutationHandlers();
router.post("/", requireAuth, requireAdmin, countryMutationHandlers.create);

// ==========================================
// ADMIN: UPDATE COUNTRY
// PATCH /api/countries/:id
// ==========================================

router.patch("/:id", requireAuth, requireAdmin, countryMutationHandlers.update);

// ==========================================
// ADMIN: CHANGE COUNTRY STATUS
// PATCH /api/countries/:id/status
// ==========================================

router.patch("/:id/status", requireAuth, requireAdmin, countryMutationHandlers.status);

// ==========================================
// ADMIN: DEACTIVATE COUNTRY
// DELETE /api/countries/:id
// ==========================================

router.delete("/:id", requireAuth, requireAdmin, countryMutationHandlers.deactivate);

export default router;
