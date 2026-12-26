import { Router } from "express";
import prisma from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import {
  paginationResponse,
  parsePagination,
  sendPrismaError,
} from "../lib/catalog.js";

export function createStudentRouter({ db = prisma, authenticate = requireAuth } = {}) {
  const router = Router();

  router.use(authenticate, (req, res, next) => {
    if (req.user.role !== "USER") {
      return res.status(403).json({
        success: false,
        message: "Student account access required.",
      });
    }
    next();
  });

  // GET /api/student/enquiries
  // Enquiry ownership is always derived from the verified session.
  router.get("/enquiries", async (req, res) => {
    const pagination = parsePagination(req.query);
    if (pagination.error) {
      return res.status(400).json({ success: false, message: pagination.error });
    }

    const where = { userId: req.user.id };

    try {
      const [enquiries, total] = await Promise.all([
        db.agencyEnquiry.findMany({
          where,
          select: {
            id: true,
            contactName: true,
            email: true,
            phone: true,
            subject: true,
            message: true,
            status: true,
            submittedAt: true,
            agency: {
              select: {
                id: true,
                name: true,
                country: true,
              },
            },
          },
          orderBy: [
            { submittedAt: "desc" },
            { id: "desc" },
          ],
          skip: pagination.skip,
          take: pagination.pageSize,
        }),
        db.agencyEnquiry.count({ where }),
      ]);

      return res.json({
        success: true,
        enquiries,
        pagination: paginationResponse(pagination.page, pagination.pageSize, total),
      });
    } catch (error) {
      return sendPrismaError(res, error, "Student enquiry history error:");
    }
  });

  return router;
}

export default createStudentRouter();
