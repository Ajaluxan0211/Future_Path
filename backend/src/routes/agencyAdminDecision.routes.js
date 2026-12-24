import { Router } from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { validateAgencyDecisionPayload } from "../services/agencyVerificationValidation.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";

const NOT_FOUND = "ADMIN_AUDIT_MUTATION_NOT_FOUND";

function controlError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function createAgencyAdminDecisionRouter({
  db = prisma,
  authenticate = requireAuth,
  authorizeAdmin = requireAdmin,
  auditTransaction = withAdminAuditTransaction,
} = {}) {
  const router = Router();

  router.patch("/:id/decision", authenticate, authorizeAdmin, async (req, res) => {
    const decision = validateAgencyDecisionPayload(req.body);
    if (decision.error) {
      return res.status(400).json({ success: false, message: decision.error });
    }

    try {
      const agency = await auditTransaction(db, req, async (transaction, audit) => {
        const existing = await transaction.agency.findUnique({
          where: { id: req.params.id },
          select: {
            id: true,
            name: true,
            verificationStatus: true,
            rejectionReason: true,
          },
        });
        if (!existing) throw controlError(NOT_FOUND);

        const nextReason = decision.rejectionReason;
        const updated = await transaction.agency.update({
          where: { id: req.params.id },
          data: {
            verificationStatus: decision.status,
            rejectionReason: nextReason,
            reviewedAt: new Date(),
            reviewedBy: req.user.id,
          },
          select: {
            id: true,
            name: true,
            verificationStatus: true,
            rejectionReason: true,
          },
        });
        await audit.record({
          action: decision.status === "APPROVED" ? "agency.verification.approve" : "agency.verification.reject",
          resourceType: "AGENCY",
          resourceId: existing.id,
          metadata: {
            previousStatus: existing.verificationStatus,
            newStatus: updated.verificationStatus,
          },
        });
        return updated;
      });

      return res.json({
        success: true,
        message: `Agency ${decision.status.toLowerCase()} successfully.`,
        agency,
      });
    } catch (error) {
      if (error?.code === NOT_FOUND) {
        return res.status(404).json({ success: false, message: "Agency application not found." });
      }
      console.error("Agency decision error:", error);
      return res.status(500).json({ success: false, message: "Could not update agency decision." });
    }
  });

  return router;
}

