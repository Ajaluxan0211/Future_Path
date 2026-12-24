
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import process from "node:process";

import prisma from "./lib/prisma.js";
import { requireAuth, requireAdmin } from "./middleware/auth.js";
import { createCsrfProtection } from "./middleware/csrf.js";
import { privateResponseCacheProtection } from "./middleware/privateResponseCache.js";
import { requestCorrelationMiddleware } from "./middleware/requestCorrelation.js";
import authRoutes from "./routes/auth.routes.js";
import agencyRoutes from "./routes/agency.routes.js";
import reviewRoutes, { REVIEW_UNAVAILABLE_RESPONSE } from './routes/review.routes.js'
import scamReportRoutes from "./routes/scamReport.routes.js";
import storyRoutes from "./routes/story.routes.js";
import countryRoutes from "./routes/country.routes.js";
import { courseRoutes, adminCourseRoutes } from "./routes/course.routes.js";
import { universityRoutes, adminUniversityRoutes } from "./routes/university.routes.js";
import { visaRoutes, adminVisaRoutes } from "./routes/visa.routes.js";
import { scholarshipRoutes, adminScholarshipRoutes } from "./routes/scholarship.routes.js";
import { agencyEnquiryRoutes, adminAgencyEnquiryRoutes } from "./routes/agencyEnquiry.routes.js";
import agencyPrivateEnquiryRoutes from "./routes/agencyPrivateEnquiry.routes.js";
import adminDashboardRoutes from "./routes/adminDashboard.routes.js";
import adminUserRoutes from "./routes/adminUser.routes.js";
import adminAgencyDirectoryRoutes from "./routes/adminAgencyDirectory.routes.js";
import adminAuditRoutes from "./routes/adminAudit.routes.js";
import studentRoutes from "./routes/student.routes.js";
import {
  passwordRecoveryPreBodyRateLimit,
  scamReportRateLimit,
} from "./middleware/rateLimit.js";
import passwordRecoveryRoutes from "./routes/passwordRecovery.routes.js";

const app = express();
app.use(requestCorrelationMiddleware);
// Apply no-store before CORS, body parsing, rate limits and CSRF checks so all
// private responses, including early rejection responses, are protected.
app.use(privateResponseCacheProtection);

const rawFrontendOrigins = process.env.FRONTEND_URL
  ?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const configuredFrontendOrigins = rawFrontendOrigins?.filter((origin) => origin !== "*");
const allowedFrontendOrigins = configuredFrontendOrigins?.length
  ? configuredFrontendOrigins
  : rawFrontendOrigins?.includes("*")
    ? []
    : ["http://localhost:5173"];

// --------------------------------------------------
// Middleware
// --------------------------------------------------
app.use(
  cors({
    origin: allowedFrontendOrigins,
    credentials: true,
  })
);

// Return the same documented unavailable response before CSRF/body parsing can
// vary the disabled public review endpoint's response by request shape.
app.use((req, res, next) => {
  const isReviewEndpoint = req.path.startsWith("/api/reviews/agencies/");
  if (isReviewEndpoint && ["GET", "POST"].includes(req.method)) {
    return res.status(503).json(REVIEW_UNAVAILABLE_RESPONSE);
  }
  return next();
});

// Count every public scam-report POST before JSON parsing, including malformed
// JSON. The limiter uses the direct socket peer and does not trust proxy headers.
app.use(passwordRecoveryPreBodyRateLimit);
app.use((req, res, next) => {
  const normalizedPath = req.path.replace(/\/+$/, "") || "/";
  if (req.method === "POST" && normalizedPath === "/api/scam-reports") {
    return scamReportRateLimit(req, res, next);
  }
  return next();
});

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(createCsrfProtection(allowedFrontendOrigins));

// --------------------------------------------------
// Home route
// --------------------------------------------------
app.get("/", (_req, res) => {
  res.send("Welcome to the FuturePath Backend API!");
});

// --------------------------------------------------
// Authentication routes
// --------------------------------------------------
app.use("/api/auth", authRoutes);
app.use("/api/auth", passwordRecoveryRoutes);

// --------------------------------------------------
// Agency registration, document upload, review,
// approval/rejection, application status and public list
// --------------------------------------------------
app.use("/api/agency/enquiries", agencyPrivateEnquiryRoutes);
app.use("/api/agency", agencyRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/scam-reports", scamReportRoutes);
app.use("/api/stories", storyRoutes);
app.use("/api/countries", countryRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/universities", universityRoutes);
app.use("/api/visas", visaRoutes);
app.use("/api/scholarships", scholarshipRoutes);
app.use("/api/agencies", agencyEnquiryRoutes);
app.use("/api/student", studentRoutes);

// Catalog and enquiry administration remains protected by the existing auth middleware.
app.use("/api/admin/courses", adminCourseRoutes);
app.use("/api/admin/universities", adminUniversityRoutes);
app.use("/api/admin/visas", adminVisaRoutes);
app.use("/api/admin/scholarships", adminScholarshipRoutes);
app.use("/api/admin/enquiries", adminAgencyEnquiryRoutes);
app.use("/api/admin/dashboard", adminDashboardRoutes);
app.use("/api/admin/users", adminUserRoutes);
app.use("/api/admin/agencies", adminAgencyDirectoryRoutes);
app.use("/api/admin/audit-logs", adminAuditRoutes);

// --------------------------------------------------
// Database connection test
// GET http://localhost:5000/api/db-check
// --------------------------------------------------
app.get("/api/db-check", requireAuth, requireAdmin, async (_req, res) => {
  try {
    const users = await prisma.user.count();
    const agencies = await prisma.agency.count();

    return res.json({
      success: true,
      message: "PostgreSQL connected successfully!",
      data: {
        users,
        agencies,
      },
    });
  } catch (error) {
    console.error("Database connection error:", error);

    return res.status(500).json({
      success: false,
      message: "Database connection failed.",
    });
  }
});

// --------------------------------------------------
// Unknown API routes — keep this at the end
// --------------------------------------------------
app.use("/api", (req, res) => {
  return res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

// --------------------------------------------------
// General error handler
// --------------------------------------------------
app.use((error, _req, res, _next) => {
  void _next;
  console.error("Unhandled backend error:", error);

  if (res.headersSent) {
    return;
  }

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Request body contains invalid JSON.",
    });
  }

  return res.status(500).json({
    success: false,
    message: "An unexpected server error occurred.",
  });
});

export default app;
