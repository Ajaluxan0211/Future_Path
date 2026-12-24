
import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = express.Router();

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
// ==========================================

router.get("/comparison", async (_req, res) => {
  try {
    const countries = await prisma.country.findMany({
      where: {
        status: "ACTIVE",
      },
      select: {
        id: true,
        name: true,
        code: true,
        flag: true,
        region: true,
        image: true,
        tuitionMin: true,
        tuitionMax: true,
        tuitionCurrency: true,
        visaFee: true,
        processingTime: true,
        postStudyWork: true,
        costOfLiving: true,
        prPathway: true,
        popularCourses: true,
        approval: true,
        universities: true,
        scholarships: true,
        visas: true,
        tags: true,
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
    console.error("Fetch comparison countries error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load comparison countries.",
    });
  }
});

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

router.post(
  "/",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const validationError = validateCountry(req.body);

      if (validationError) {
        return res.status(400).json({
          success: false,
          message: validationError,
        });
      }

      const country = await prisma.country.create({
        data: buildCountryData(req.body),
      });

      return res.status(201).json({
        success: true,
        message: "Country added successfully.",
        country,
      });
    } catch (error) {
      console.error("Add country error:", error);

      if (error.code === "P2002") {
        return res.status(409).json({
          success: false,
          message: "A country with this name or code already exists.",
        });
      }

      return res.status(500).json({
        success: false,
        message: "Failed to add country.",
      });
    }
  }
);

// ==========================================
// ADMIN: UPDATE COUNTRY
// PATCH /api/countries/:id
// ==========================================

router.patch(
  "/:id",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const validationError = validateCountry(req.body, true);

      if (validationError) {
        return res.status(400).json({
          success: false,
          message: validationError,
        });
      }

      const data = buildCountryData(req.body);

      if (Object.keys(data).length === 0) {
        return res.status(400).json({
          success: false,
          message: "No country changes were provided.",
        });
      }

      const country = await prisma.country.update({
        where: {
          id: req.params.id,
        },
        data,
      });

      return res.status(200).json({
        success: true,
        message: "Country updated successfully.",
        country,
      });
    } catch (error) {
      console.error("Update country error:", error);

      if (error.code === "P2025") {
        return res.status(404).json({
          success: false,
          message: "Country not found.",
        });
      }

      if (error.code === "P2002") {
        return res.status(409).json({
          success: false,
          message: "Country name or code already exists.",
        });
      }

      return res.status(500).json({
        success: false,
        message: "Failed to update country.",
      });
    }
  }
);

// ==========================================
// ADMIN: CHANGE COUNTRY STATUS
// PATCH /api/countries/:id/status
// ==========================================

router.patch(
  "/:id/status",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const { status } = req.body ?? {};

      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid country status.",
        });
      }

      const country = await prisma.country.update({
        where: {
          id: req.params.id,
        },
        data: {
          status,
        },
      });

      return res.status(200).json({
        success: true,
        message: `Country status changed to ${status}.`,
        country,
      });
    } catch (error) {
      console.error("Change country status error:", error);

      if (error.code === "P2025") {
        return res.status(404).json({
          success: false,
          message: "Country not found.",
        });
      }

      return res.status(500).json({
        success: false,
        message: "Failed to change country status.",
      });
    }
  }
);

// ==========================================
// ADMIN: DEACTIVATE COUNTRY
// DELETE /api/countries/:id
// ==========================================

router.delete(
  "/:id",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    try {
      const country = await prisma.country.update({
        where: {
          id: req.params.id,
        },
        data: {
          status: "INACTIVE",
        },
      });

      return res.status(200).json({
        success: true,
        message: "Country deactivated successfully.",
        country,
      });
    } catch (error) {
      console.error("Deactivate country error:", error);

      if (error.code === "P2025") {
        return res.status(404).json({
          success: false,
          message: "Country not found.",
        });
      }

      return res.status(500).json({
        success: false,
        message: "Failed to deactivate country.",
      });
    }
  }
);

export default router;
