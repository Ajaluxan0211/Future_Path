import { Router } from "express";
import prisma from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import {
  paginationResponse,
  parsePagination,
  sendPrismaError,
} from "../lib/catalog.js";

const AGENCY_ENQUIRY_SELECT = {
  id: true,
  contactName: true,
  email: true,
  phone: true,
  subject: true,
  message: true,
  status: true,
  submittedAt: true,
  updatedAt: true,
};

const VISIBLE_STATUSES = new Set([
  "NEW",
  "IN_PROGRESS",
  "RESPONDED",
  "CLOSED",
]);

const STATUS_TRANSITIONS = {
  IN_PROGRESS: "NEW",
  RESPONDED: "IN_PROGRESS",
  CLOSED: "RESPONDED",
};

const ALLOWED_QUERY_FIELDS = new Set(["page", "pageSize", "status"]);

function createRoleGuard() {
  return (req, res, next) => {
    if (req.user?.role !== "AGENCY") {
      return res.status(403).json({
        success: false,
        message: "Agency account access required.",
      });
    }
    next();
  };
}

function parseListQuery(query) {
  const unsupportedField = Object.keys(query).find(
    (field) => !ALLOWED_QUERY_FIELDS.has(field),
  );
  if (unsupportedField) {
    return { error: "Unsupported enquiry filter." };
  }

  const pagination = parsePagination(query);
  if (pagination.error) return pagination;

  const requestedStatus = query.status === undefined
    ? "ALL"
    : String(query.status).toUpperCase();

  if (requestedStatus !== "ALL" && !VISIBLE_STATUSES.has(requestedStatus)) {
    return { error: "Invalid enquiry status filter." };
  }

  return { ...pagination, status: requestedStatus };
}

function parseStatusPatch(body) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(body, "status")
  ) {
    return { error: "Only the status field may be updated." };
  }

  if (typeof body.status !== "string" || !Object.hasOwn(STATUS_TRANSITIONS, body.status)) {
    return { error: "Unsupported enquiry status transition." };
  }

  return { status: body.status, fromStatus: STATUS_TRANSITIONS[body.status] };
}

async function findApprovedAgency(db, userId) {
  const agency = await db.agency.findUnique({
    where: { userId },
    select: { id: true, verificationStatus: true },
  });

  return agency?.verificationStatus === "APPROVED" ? agency : null;
}

function notApprovedResponse(res) {
  return res.status(403).json({
    success: false,
    message: "An approved agency account is required to access enquiries.",
  });
}

export function createAgencyPrivateEnquiryRouter({
  db = prisma,
  authenticate = requireAuth,
} = {}) {
  const router = Router();

  router.use(authenticate, createRoleGuard());

  router.get("/", async (req, res) => {
    const parsedQuery = parseListQuery(req.query);
    if (parsedQuery.error) {
      return res.status(400).json({ success: false, message: parsedQuery.error });
    }

    try {
      const agency = await findApprovedAgency(db, req.user.id);
      if (!agency) return notApprovedResponse(res);

      const where = {
        agencyId: agency.id,
        ...(parsedQuery.status === "ALL"
          ? { status: { not: "SPAM" } }
          : { status: parsedQuery.status }),
      };

      const [enquiries, total] = await Promise.all([
        db.agencyEnquiry.findMany({
          where,
          select: AGENCY_ENQUIRY_SELECT,
          orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          skip: parsedQuery.skip,
          take: parsedQuery.pageSize,
        }),
        db.agencyEnquiry.count({ where }),
      ]);

      return res.json({
        success: true,
        enquiries,
        pagination: paginationResponse(
          parsedQuery.page,
          parsedQuery.pageSize,
          total,
        ),
      });
    } catch (error) {
      return sendPrismaError(res, error, "Agency enquiry list error:");
    }
  });

  router.get("/:id", async (req, res) => {
    try {
      const agency = await findApprovedAgency(db, req.user.id);
      if (!agency) return notApprovedResponse(res);

      const enquiry = await db.agencyEnquiry.findFirst({
        where: {
          id: req.params.id,
          agencyId: agency.id,
          status: { not: "SPAM" },
        },
        select: AGENCY_ENQUIRY_SELECT,
      });

      if (!enquiry) {
        return res.status(404).json({ success: false, message: "Enquiry not found." });
      }

      return res.json({ success: true, enquiry });
    } catch (error) {
      return sendPrismaError(res, error, "Agency enquiry detail error:");
    }
  });

  router.patch("/:id/status", async (req, res) => {
    const parsedPatch = parseStatusPatch(req.body);
    if (parsedPatch.error) {
      return res.status(400).json({ success: false, message: parsedPatch.error });
    }

    try {
      // Serializable isolation complements the conditional UPDATE below. The
      // ownership, current approval and prior status predicates are all
      // rechecked within the same transaction that performs the transition.
      const outcome = await db.$transaction(async (transaction) => {
        const agency = await findApprovedAgency(transaction, req.user.id);
        if (!agency) return { status: 403 };

        const visibleEnquiry = await transaction.agencyEnquiry.findFirst({
          where: {
            id: req.params.id,
            agencyId: agency.id,
            status: { not: "SPAM" },
          },
          select: { id: true, status: true },
        });

        if (!visibleEnquiry) return { status: 404 };
        if (visibleEnquiry.status !== parsedPatch.fromStatus) return { status: 409 };

        const update = await transaction.agencyEnquiry.updateMany({
          where: {
            id: req.params.id,
            agencyId: agency.id,
            status: parsedPatch.fromStatus,
            agency: {
              is: {
                userId: req.user.id,
                verificationStatus: "APPROVED",
              },
            },
          },
          data: { status: parsedPatch.status },
        });

        if (update.count !== 1) {
          const currentAgency = await transaction.agency.findUnique({
            where: { userId: req.user.id },
            select: { id: true, verificationStatus: true },
          });
          if (currentAgency?.verificationStatus !== "APPROVED") return { status: 403 };

          const currentEnquiry = await transaction.agencyEnquiry.findFirst({
            where: {
              id: req.params.id,
              agencyId: agency.id,
              status: { not: "SPAM" },
            },
            select: { id: true },
          });
          return { status: currentEnquiry ? 409 : 404 };
        }

        const enquiry = await transaction.agencyEnquiry.findFirst({
          where: {
            id: req.params.id,
            agencyId: agency.id,
            status: parsedPatch.status,
          },
          select: AGENCY_ENQUIRY_SELECT,
        });

        return enquiry ? { status: 200, enquiry } : { status: 409 };
      }, { isolationLevel: "Serializable" });

      if (outcome.status === 403) return notApprovedResponse(res);
      if (outcome.status === 404) {
        return res.status(404).json({ success: false, message: "Enquiry not found." });
      }
      if (outcome.status === 409) {
        return res.status(409).json({
          success: false,
          message: "The enquiry status changed. Refresh the enquiry and try again.",
        });
      }
      return res.json({ success: true, enquiry: outcome.enquiry });
    } catch (error) {
      return sendPrismaError(res, error, "Agency enquiry status update error:");
    }
  });

  return router;
}

export default createAgencyPrivateEnquiryRouter();
