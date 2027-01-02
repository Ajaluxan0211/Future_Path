import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { agencyEnquiryRateLimit } from "../middleware/rateLimit.js";
import { paginationResponse, parsePagination, parseString, sendPrismaError } from "../lib/catalog.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";

const publicRoutes = express.Router();
const adminRoutes = express.Router();
const NOT_FOUND = "ADMIN_AUDIT_MUTATION_NOT_FOUND";

function controlError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function createAdminEnquiryStatusHandler({ db = prisma, auditTransaction = withAdminAuditTransaction } = {}) {
  return async (req, res) => {
    const status = String(req.body?.status ?? "").toUpperCase();
    if (!["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED", "SPAM"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid enquiry status." });
    }

    try {
      const enquiry = await auditTransaction(db, req, async (transaction, audit) => {
        const existing = await transaction.agencyEnquiry.findUnique({ where: { id: req.params.id } });
        if (!existing) throw controlError(NOT_FOUND);
        const updated = await transaction.agencyEnquiry.update({
          where: { id: req.params.id },
          data: { status },
        });
        await audit.record({
          action: "enquiry.status.change",
          resourceType: "AGENCY_ENQUIRY",
          resourceId: existing.id,
          metadata: { previousStatus: existing.status, newStatus: updated.status },
        });
        return updated;
      });
      return res.json({ success: true, enquiry });
    } catch (error) {
      if (error?.code === NOT_FOUND || error?.code === "P2025") {
        return res.status(404).json({ success: false, message: "Enquiry not found." });
      }
      return sendPrismaError(res, error, "Admin enquiry status update error:");
    }
  };
}

function optionalAuth(req, res, next) {
  const hasBearer = req.headers.authorization?.startsWith("Bearer ");
  if (!req.cookies?.token && !hasBearer) return next();
  return requireAuth(req, res, next);
}

publicRoutes.post("/:agencyId/enquiries", agencyEnquiryRateLimit, optionalAuth, async (req, res) => {
  const body = req.body ?? {};
  const contactName = parseString(body.contactName, "contactName", { required: true, max: 160 });
  const email = parseString(body.email, "email", { required: true, max: 254 });
  const phone = parseString(body.phone, "phone", { max: 40 });
  const subject = parseString(body.subject, "subject", { max: 200 });
  const message = parseString(body.message, "message", { required: true, max: 4000, min: 10 });
  for (const result of [contactName, email, phone, subject, message]) {
    if (result.error) return res.status(400).json({ success: false, message: result.error });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) return res.status(400).json({ success: false, message: "email must be a valid email address." });
  if (req.user && req.user.role !== "USER") {
    return res.status(403).json({ success: false, message: "Only student accounts can submit an authenticated enquiry." });
  }

  try {
    const enquiry = await prisma.$transaction(async (transaction) => {
      const agency = await transaction.agency.findFirst({ where: { id: req.params.agencyId, verificationStatus: "APPROVED" }, select: { id: true } });
      if (!agency) return null;
      return transaction.agencyEnquiry.create({
        data: {
          agencyId: agency.id,
          userId: req.user?.id ?? null,
          contactName: contactName.value,
          email: email.value.toLowerCase(),
          phone: phone.value,
          subject: subject.value,
          message: message.value,
        },
        select: { id: true, status: true, submittedAt: true },
      });
    }, { isolationLevel: "Serializable" });
    if (!enquiry) return res.status(404).json({ success: false, message: "Approved agency not found." });
    return res.status(201).json({ success: true, enquiry });
  } catch (error) {
    return sendPrismaError(res, error, "Agency enquiry create error:");
  }
});

adminRoutes.use(requireAuth, requireAdmin);
adminRoutes.get("/", async (req, res) => {
  const pagination = parsePagination(req.query);
  if (pagination.error) return res.status(400).json({ success: false, message: pagination.error });
  const where = {};
  const status = req.query.status === undefined ? "ALL" : String(req.query.status).toUpperCase();
  if (status !== "ALL") {
    if (!["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED", "SPAM"].includes(status)) return res.status(400).json({ success: false, message: "Invalid enquiry status." });
    where.status = status;
  }
  if (req.query.agencyId) where.agencyId = String(req.query.agencyId);
  if (req.query.userId) where.userId = String(req.query.userId);
  if (req.query.q) {
    const q = String(req.query.q).trim().slice(0, 120);
    where.OR = ["contactName", "email", "subject", "message"].map((field) => ({ [field]: { contains: q, mode: "insensitive" } }));
  }
  try {
    const statuses = ["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED", "SPAM"];
    const [enquiries, total, groupedCounts] = await Promise.all([
      prisma.agencyEnquiry.findMany({
        where,
        include: { agency: { select: { id: true, name: true } }, user: { select: { id: true, name: true, email: true } } },
        orderBy: { submittedAt: "desc" },
        skip: pagination.skip,
        take: pagination.pageSize,
      }),
      prisma.agencyEnquiry.count({ where }),
      prisma.agencyEnquiry.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    const counts = Object.fromEntries(statuses.map((value) => [value, 0]));
    for (const row of groupedCounts) counts[row.status] = row._count._all;
    return res.json({ success: true, enquiries, counts, pagination: paginationResponse(pagination.page, pagination.pageSize, total) });
  } catch (error) {
    return sendPrismaError(res, error, "Admin enquiry list error:");
  }
});

adminRoutes.get("/:id", async (req, res) => {
  try {
    const enquiry = await prisma.agencyEnquiry.findUnique({
      where: { id: req.params.id },
      include: { agency: { select: { id: true, name: true } }, user: { select: { id: true, name: true, email: true } } },
    });
    if (!enquiry) return res.status(404).json({ success: false, message: "Enquiry not found." });
    return res.json({ success: true, enquiry });
  } catch (error) {
    return sendPrismaError(res, error, "Admin enquiry detail error:");
  }
});

adminRoutes.patch("/:id/status", createAdminEnquiryStatusHandler());

export { publicRoutes as agencyEnquiryRoutes, adminRoutes as adminAgencyEnquiryRoutes };
