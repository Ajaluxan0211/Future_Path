import { Router } from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";

export function createScamReportSubmissionHandler(db = prisma) {
  return async (req, res) => {
    try {
      const {
        agencyName,
        location,
        category,
        description,
        reporterName,
        reporterEmail,
      } = req.body ?? {};

      const cleanAgencyName = String(agencyName ?? "").trim();
      const cleanLocation = String(location ?? "").trim();
      const cleanCategory = String(category ?? "").trim();
      const cleanDescription = String(description ?? "").trim();

      if (!cleanAgencyName || !cleanLocation || !cleanCategory || !cleanDescription) {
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
      const cleanReporterEmail = String(reporterEmail ?? "").trim().toLowerCase();
      if (cleanReporterName.length > 150 || cleanReporterEmail.length > 254) {
        return res.status(400).json({
          success: false,
          message: "Reporter contact information is too long.",
        });
      }

      if (cleanReporterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanReporterEmail)) {
        return res.status(400).json({
          success: false,
          message: "Please enter a valid email address.",
        });
      }

      const report = await db.scamReport.create({
        data: {
          agencyName: cleanAgencyName,
          location: cleanLocation,
          category: cleanCategory,
          description: cleanDescription,
          reporterName: cleanReporterName || null,
          reporterEmail: cleanReporterEmail || null,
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
  };
}

const router = Router();
router.post("/", createScamReportSubmissionHandler());

const NOT_FOUND = "ADMIN_AUDIT_MUTATION_NOT_FOUND";

function controlError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function createScamAdminMutationHandler({
  db,
  auditTransaction,
  valueName,
  action,
  readValue,
  isValid,
  updateData,
  metadata,
  successMessage,
  validationMessage,
  failureMessage,
}) {
  return async (req, res) => {
    const requestedValue = readValue(req);
    if (!isValid(requestedValue)) {
      return res.status(400).json({ success: false, message: validationMessage });
    }

    try {
      const report = await auditTransaction(db, req, async (transaction, audit) => {
        const existing = await transaction.scamReport.findUnique({ where: { id: req.params.id } });
        if (!existing) throw controlError(NOT_FOUND);
        const previousValue = existing[valueName];

        const updated = await transaction.scamReport.update({
          where: { id: req.params.id },
          data: { ...updateData(requestedValue), reviewedAt: new Date() },
        });
        await audit.record({
          action,
          resourceType: "SCAM_REPORT",
          resourceId: existing.id,
          metadata: metadata(previousValue, updated, requestedValue),
        });
        return updated;
      });
      return res.json({ success: true, message: successMessage, report });
    } catch (error) {
      if (error?.code === NOT_FOUND || error?.code === "P2025") {
        return res.status(404).json({ success: false, message: "Scam report not found." });
      }
      console.error(failureMessage.logMessage, error);
      return res.status(500).json({ success: false, message: failureMessage.clientMessage });
    }
  };
}

export function createScamReportAdminMutationHandlers({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  return {
    status: createScamAdminMutationHandler({
      db,
      auditTransaction,
      valueName: "status",
      action: "scam_report.status.change",
      readValue: (req) => req.body?.status,
      isValid: (value) => ["NEW", "INVESTIGATING", "RESOLVED"].includes(value),
      updateData: (value) => ({ status: value }),
      metadata: (previous, updated) => ({ previousStatus: previous, newStatus: updated.status }),
      successMessage: "Report status updated successfully.",
      validationMessage: "Invalid report status.",
      failureMessage: { logMessage: "Update scam report status error:", clientMessage: "Failed to update report status." },
    }),
    priority: createScamAdminMutationHandler({
      db,
      auditTransaction,
      valueName: "priority",
      action: "scam_report.priority.change",
      readValue: (req) => req.body?.priority,
      isValid: (value) => ["LOW", "MEDIUM", "HIGH"].includes(value),
      updateData: (value) => ({ priority: value }),
      metadata: (previous, updated) => ({ previousPriority: previous, newPriority: updated.priority }),
      successMessage: "Report priority updated successfully.",
      validationMessage: "Invalid report priority.",
      failureMessage: { logMessage: "Update scam report priority error:", clientMessage: "Failed to update report priority." },
    }),
    note: createScamAdminMutationHandler({
      db,
      auditTransaction,
      valueName: "adminNote",
      action: "scam_report.note.change",
      readValue: (req) => String(req.body?.adminNote ?? "").trim(),
      isValid: (value) => value.length <= 5000,
      updateData: (value) => ({ adminNote: value || null }),
      metadata: (previous, _updated, next) => ({ noteChanged: (previous ?? null) !== (next || null) }),
      successMessage: "Investigation note saved successfully.",
      validationMessage: "Admin note cannot exceed 5000 characters.",
      failureMessage: { logMessage: "Update scam report note error:", clientMessage: "Failed to save investigation note." },
    }),
  };
}

const adminMutationHandlers = createScamReportAdminMutationHandlers();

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

router.patch("/:id/status", requireAuth, requireAdmin, adminMutationHandlers.status);

// --------------------------------------------------
// ADMIN: Update investigation note
// PATCH /api/scam-reports/:id/note
// --------------------------------------------------

router.patch("/:id/note", requireAuth, requireAdmin, adminMutationHandlers.note);

// --------------------------------------------------
// ADMIN: Update report priority
// PATCH /api/scam-reports/:id/priority
// --------------------------------------------------

router.patch("/:id/priority", requireAuth, requireAdmin, adminMutationHandlers.priority);

export default router;
