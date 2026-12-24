
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import process from "node:process";

import prisma from "./lib/prisma.js";
import { requireAuth, requireAdmin } from "./middleware/auth.js";
import { createCsrfProtection } from "./middleware/csrf.js";
import authRoutes from "./routes/auth.routes.js";
import agencyRoutes from "./routes/agency.routes.js";
import reviewRoutes from './routes/review.routes.js'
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
import studentRoutes from "./routes/student.routes.js";

const app = express();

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
// Admin: fetch registered users
// GET /api/admin/users
// Requires an authenticated administrator.
// --------------------------------------------------
app.get(
  "/api/admin/users",
  requireAuth,
  requireAdmin,
  async (_req, res) => {
    try {
      const users = await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      const formattedUsers = users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,

        role:
          user.role === "ADMIN"
            ? "Admin"
            : user.role === "AGENCY"
              ? "Agency"
              : "Student",

        createdAt: user.createdAt,

        joined: user.createdAt.toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        }),

        lastActive: "Not available",
        status: "Active",
        verified: false,

        initials: user.name
          .split(" ")
          .filter(Boolean)
          .map((part) => part[0])
          .join("")
          .slice(0, 2)
          .toUpperCase(),

        color:
          user.role === "ADMIN"
            ? "bg-indigo-100 text-indigo-800"
            : user.role === "AGENCY"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-blue-100 text-blue-800",

        searches: 0,
        agencies: 0,
        scamFlags: 0,
        events: [],
      }));

      return res.json({
        success: true,
        users: formattedUsers,
      });
    } catch (error) {
      console.error("Fetch admin users error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to load users.",
      });
    }
  }
);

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
