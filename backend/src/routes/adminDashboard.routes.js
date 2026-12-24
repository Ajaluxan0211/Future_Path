import express from "express";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = express.Router();
const ALLOWED_PERIODS = new Set(["7", "30", "90"]);
const AGENCY_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

function publicScholarshipWhere() {
  return {
    status: "PUBLISHED",
    OR: [
      { isGlobal: true },
      { countries: { some: { country: { status: "ACTIVE" } } } },
      {
        universities: {
          some: {
            university: {
              status: "PUBLISHED",
              country: { status: "ACTIVE" },
            },
          },
        },
      },
    ],
  };
}

function utcDay(date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

router.get("/summary", requireAuth, requireAdmin, async (req, res) => {
  const periodValue = req.query.period === undefined ? "30" : String(req.query.period);

  if (!ALLOWED_PERIODS.has(periodValue)) {
    return res.status(400).json({
      success: false,
      message: "Period must be 7, 30, or 90 days.",
    });
  }
  const period = Number(periodValue);

  const today = utcDay(new Date());
  const periodEnd = new Date(today);
  periodEnd.setUTCDate(periodEnd.getUTCDate() + 1);
  const periodStart = new Date(today);
  periodStart.setUTCDate(periodStart.getUTCDate() - period + 1);
  const scholarshipDeadlineEnd = new Date(today);
  scholarshipDeadlineEnd.setUTCDate(scholarshipDeadlineEnd.getUTCDate() + 30);

  try {
    const [
      totalAccounts,
      verifiedAgencies,
      pendingAgencyApplications,
      openScamReports,
      publishedUniversities,
      publicScholarships,
      scholarshipsClosingWithin30Days,
      registrationRows,
      agencyStatusRows,
      recentAgencyApplications,
      recentScamReports,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.agency.count({ where: { verificationStatus: "APPROVED" } }),
      prisma.agency.count({ where: { verificationStatus: "PENDING" } }),
      prisma.scamReport.count({
        where: { status: { in: ["NEW", "INVESTIGATING"] } },
      }),
      prisma.university.count({
        where: { status: "PUBLISHED", country: { status: "ACTIVE" } },
      }),
      prisma.scholarship.count({ where: publicScholarshipWhere() }),
      prisma.scholarship.count({
        where: {
          ...publicScholarshipWhere(),
          deadline: { gte: today, lte: scholarshipDeadlineEnd },
        },
      }),
      // Prisma's groupBy groups DateTime values by their full timestamp. Use a
      // parameterized date bucket query so registrations are grouped by day.
      prisma.$queryRaw`
        SELECT TO_CHAR(DATE("createdAt"), 'YYYY-MM-DD') AS "date",
               COUNT(*)::int AS "count"
        FROM "User"
        WHERE "createdAt" >= ${periodStart} AND "createdAt" < ${periodEnd}
        GROUP BY DATE("createdAt")
        ORDER BY DATE("createdAt") ASC
      `,
      prisma.agency.groupBy({
        by: ["verificationStatus"],
        _count: { _all: true },
      }),
      prisma.agency.findMany({
        select: {
          id: true,
          name: true,
          verificationStatus: true,
          submittedAt: true,
        },
        orderBy: { submittedAt: "desc" },
        take: 5,
      }),
      prisma.scamReport.findMany({
        select: {
          id: true,
          agencyName: true,
          category: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

    const registrationsByDate = new Map(
      registrationRows.map((row) => [row.date, Number(row.count)])
    );
    const registrations = Array.from({ length: period }, (_value, index) => {
      const date = new Date(periodStart);
      date.setUTCDate(date.getUTCDate() + index);
      const dateLabel = date.toISOString().slice(0, 10);
      return { date: dateLabel, count: registrationsByDate.get(dateLabel) ?? 0 };
    });

    const statusCounts = Object.fromEntries(
      AGENCY_STATUSES.map((status) => [status, 0])
    );
    for (const row of agencyStatusRows) {
      if (Object.hasOwn(statusCounts, row.verificationStatus)) {
        statusCounts[row.verificationStatus] = row._count._all;
      }
    }

    res.set("Cache-Control", "no-store");
    return res.json({
      success: true,
      generatedAt: new Date().toISOString(),
      periodDays: period,
      metrics: {
        totalAccounts,
        verifiedAgencies,
        pendingAgencyApplications,
        openScamReports,
        publishedUniversities,
        publicScholarships,
        scholarshipsClosingWithin30Days,
      },
      registrations,
      agencyApplicationsByStatus: AGENCY_STATUSES.map((status) => ({
        status,
        count: statusCounts[status],
      })),
      recentAgencyApplications,
      recentScamReports,
    });
  } catch {
    return res.status(500).json({
      success: false,
      message: "Unable to load dashboard data.",
    });
  }
});

export default router;
