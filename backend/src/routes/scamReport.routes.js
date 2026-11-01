import { Router } from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();

// --------------------------------------------------
// PUBLIC: Submit a scam report
// POST /api/scam-reports
// --------------------------------------------------

router.post("/", async (req, res) => {
  try {
    const {
      agencyName,
      location,
      category,
      description,
      reporterName,
      reporterEmail,
    } = req.body ?? {};

    // Validate required fields
    const cleanAgencyName = String(agencyName ?? "").trim();
    const cleanLocation = String(location ?? "").trim();
    const cleanCategory = String(category ?? "").trim();
    const cleanDescription = String(description ?? "").trim();

    if (
      !cleanAgencyName ||
      !cleanLocation ||
      !cleanCategory ||
      !cleanDescription
    ) {
      return res.status(400).json({
        success: false,
        message: "Agency name, location, category and description are required.",
      });
    }

    if (cleanAgencyName.length > 150 || cleanLocation.length > 150) {
      return res.status(400).json({
        success: false,
        message: "Agency name or location is too long.",
      });
    }

    if (cleanDescription.length < 10 || cleanDescription.length > 5000) {
      return res.status(400).json({
        success: false,
        message: "Description must contain between 10 and 5000 characters.",
      });
    }

   const validCategories = [
  "Fake visa promise",
  "Fraudulent payment request",
  "Fake documents",
  "Unlicensed agency",
  "Misleading information",
  "Poor service",
  "Other",
];

    if (!validCategories.includes(cleanCategory)) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid complaint category.",
      });
    }

    const cleanReporterName = String(reporterName ?? "").trim();
    const cleanReporterEmail = String(reporterEmail ?? "")
      .trim()
      .toLowerCase();

    if (cleanReporterName.length > 150 || cleanReporterEmail.length > 254) {
      return res.status(400).json({
        success: false,
        message: "Reporter contact information is too long.",
      });
    }

    if (
      cleanReporterEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanReporterEmail)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address.",
      });
    }

    // Save report to PostgreSQL
    const report = await prisma.scamReport.create({
      data: {
        agencyName: cleanAgencyName,
        location: cleanLocation,
        category: cleanCategory,
        description: cleanDescription,

        reporterName: cleanReporterName || null,
        reporterEmail: cleanReporterEmail || null,

        // Never accept status or priority from public users.
        status: "NEW",
        priority: "MEDIUM",
      },
    });

    return res.status(201).json({
      success: true,
      message: "Your scam report has been submitted successfully.",
      report: {
        id: report.id,
        agencyName: report.agencyName,
        status: report.status,
        createdAt: report.createdAt,
      },
    });
  } catch (error) {
    console.error("Submit scam report error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit your report. Please try again.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Get all scam reports and dashboard statistics
// GET /api/scam-reports/admin
// --------------------------------------------------

router.get("/admin", requireAuth, requireAdmin, async (req, res) => {
  try {
    const reports = await prisma.scamReport.findMany({
      orderBy: {
        createdAt: "desc",
      },
    });

    const [total, newCount, investigating, resolved, highPriority] =
      await Promise.all([
        prisma.scamReport.count(),
        prisma.scamReport.count({
          where: { status: "NEW" },
        }),
        prisma.scamReport.count({
          where: { status: "INVESTIGATING" },
        }),
        prisma.scamReport.count({
          where: { status: "RESOLVED" },
        }),
        prisma.scamReport.count({
          where: {
            priority: "HIGH",
            status: { not: "RESOLVED" },
          },
        }),
      ]);

    return res.json({
      success: true,
      reports,
      stats: {
        total,
        new: newCount,
        investigating,
        resolved,
        highPriority,
      },
    });
  } catch (error) {
    console.error("Fetch scam reports error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load scam reports.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Update report status
// PATCH /api/scam-reports/:id/status
// --------------------------------------------------

router.patch("/:id/status", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body ?? {};

    const validStatuses = [
      "NEW",
      "INVESTIGATING",
      "RESOLVED",
    ];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid report status.",
      });
    }

    const existingReport = await prisma.scamReport.findUnique({
      where: { id },
    });

    if (!existingReport) {
      return res.status(404).json({
        success: false,
        message: "Scam report not found.",
      });
    }

    const report = await prisma.scamReport.update({
      where: { id },
      data: {
        status,
        reviewedAt: new Date(),
      },
    });

    return res.json({
      success: true,
      message: "Report status updated successfully.",
      report,
    });
  } catch (error) {
    console.error("Update scam report status error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update report status.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Update investigation note
// PATCH /api/scam-reports/:id/note
// --------------------------------------------------

router.patch("/:id/note", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const note = String(req.body?.adminNote ?? "").trim();

    if (note.length > 5000) {
      return res.status(400).json({
        success: false,
        message: "Admin note cannot exceed 5000 characters.",
      });
    }

    const existingReport = await prisma.scamReport.findUnique({
      where: { id },
    });

    if (!existingReport) {
      return res.status(404).json({
        success: false,
        message: "Scam report not found.",
      });
    }

    const report = await prisma.scamReport.update({
      where: { id },
      data: {
        adminNote: note || null,
        reviewedAt: new Date(),
      },
    });

    return res.json({
      success: true,
      message: "Investigation note saved successfully.",
      report,
    });
  } catch (error) {
    console.error("Update scam report note error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to save investigation note.",
    });
  }
});

// --------------------------------------------------
// ADMIN: Update report priority
// PATCH /api/scam-reports/:id/priority
// --------------------------------------------------

router.patch("/:id/priority", requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { priority } = req.body ?? {};

    const validPriorities = ["LOW", "MEDIUM", "HIGH"];

    if (!validPriorities.includes(priority)) {
      return res.status(400).json({
        success: false,
        message: "Invalid report priority.",
      });
    }

    const existingReport = await prisma.scamReport.findUnique({
      where: { id },
    });

    if (!existingReport) {
      return res.status(404).json({
        success: false,
        message: "Scam report not found.",
      });
    }

    const report = await prisma.scamReport.update({
      where: { id },
      data: {
        priority,
        reviewedAt: new Date(),
      },
    });

    return res.json({
      success: true,
      message: "Report priority updated successfully.",
      report,
    });
  } catch (error) {
    console.error("Update scam report priority error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update report priority.",
    });
  }
});

export default router;