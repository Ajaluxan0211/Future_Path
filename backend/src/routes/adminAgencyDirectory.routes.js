import express from "express";
import prisma from "../lib/prisma.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";

const AGENCY_STATUSES = new Set(["PENDING", "APPROVED", "REJECTED"]);
const ALLOWED_QUERY_KEYS = new Set(["q", "status", "page", "pageSize"]);
const MAX_PAGE_SIZE = 100;

function containsControlCharacters(value) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

function parsePositiveInteger(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  if (value === undefined) return { value: fallback };
  if (typeof value !== "string" || !/^\d+$/.test(value)) return { error: true };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    return { error: true };
  }
  return { value: parsed };
}

function parseQuery(query) {
  if (Object.keys(query).some((key) => !ALLOWED_QUERY_KEYS.has(key))) {
    return { error: "Unsupported agency directory filter." };
  }

  const page = parsePositiveInteger(query.page, 1);
  const pageSize = parsePositiveInteger(query.pageSize, 10, MAX_PAGE_SIZE);
  if (page.error || pageSize.error) {
    return { error: "Page and pageSize must be valid positive integers." };
  }

  const rawStatus = query.status ?? "ALL";
  if (typeof rawStatus !== "string") return { error: "Invalid agency status filter." };
  const status = rawStatus.toUpperCase();
  if (status !== "ALL" && !AGENCY_STATUSES.has(status)) {
    return { error: "Invalid agency status filter." };
  }

  let q = "";
  if (query.q !== undefined) {
    if (
      typeof query.q !== "string" ||
      query.q.length > 120 ||
      containsControlCharacters(query.q)
    ) {
      return { error: "Search text must be 120 characters or fewer." };
    }
    q = query.q.trim();
  }

  return { page: page.value, pageSize: pageSize.value, status, q };
}

export function createAdminAgencyDirectoryRouter({
  db = prisma,
  authenticate = requireAuth,
  authorizeAdmin = requireAdmin,
} = {}) {
  const router = express.Router();

  router.get("/", authenticate, authorizeAdmin, async (req, res) => {
    const parsed = parseQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ success: false, message: parsed.error });
    }

    const where = {};
    if (parsed.status !== "ALL") where.verificationStatus = parsed.status;
    if (parsed.q) {
      where.OR = [
        { name: { contains: parsed.q, mode: "insensitive" } },
        { country: { contains: parsed.q, mode: "insensitive" } },
      ];
    }

    try {
      const total = await db.agency.count({ where });
      const totalPages = Math.max(1, Math.ceil(total / parsed.pageSize));
      const page = Math.min(parsed.page, totalPages);
      const agencies = await db.agency.findMany({
        where,
        select: {
          id: true,
          name: true,
          country: true,
          verificationStatus: true,
          submittedAt: true,
        },
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * parsed.pageSize,
        take: parsed.pageSize,
      });

      return res.json({
        success: true,
        agencies,
        pagination: {
          page,
          pageSize: parsed.pageSize,
          total,
          totalPages,
        },
      });
    } catch (error) {
      console.error("Admin agency directory error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not load agency directory.",
      });
    }
  });

  return router;
}

export default createAdminAgencyDirectoryRouter();
