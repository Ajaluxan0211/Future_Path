
import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { registrationRateLimit } from "../middleware/rateLimit.js";
import adminAgencyDocumentRoutes from "./agencyVerificationDocument.routes.js";
import {
  AGENCY_DOCUMENT_MIME_EXTENSIONS,
  MAX_AGENCY_DOCUMENT_SIZE,
  deleteNewAgencyUploads,
  validateAgencyDocumentContent,
  validateDeclaredAgencyDocument,
} from "../services/agencyDocumentSecurity.js";
import {
  canEditAgencyProfile,
  containsControlCharacters,
  normalizeActiveAgencyCountries,
  normalizeActiveAgencyCountry,
  normalizeAgencyPhone,
  normalizeAgencyServices,
  normalizeAgencyWebsite,
  trimmedString,
  validateAgencyProfilePatch,
} from "../services/agencyProfileValidation.js";
import { validateAgencyDecisionPayload } from "../services/agencyVerificationValidation.js";

const router = Router();

// New uploads always use the backend-owned directory. The project-root
// location is read-only fallback storage for references created by older
// launches that started the server from the repository root.
const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const uploadDir = path.join(backendDirectory, "uploads", "agency-documents");

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    fs.mkdir(uploadDir, { recursive: true }, (error) => callback(error, uploadDir));
  },
  filename: (_req, file, callback) => {
    const declaredFile = validateDeclaredAgencyDocument(file);
    callback(declaredFile.error || null, `${crypto.randomUUID()}${declaredFile.extension || ""}`);
  },
});

const allowedMimeTypes = new Set(Object.keys(AGENCY_DOCUMENT_MIME_EXTENSIONS));

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_AGENCY_DOCUMENT_SIZE,
    files: 4,
    fields: 24,
    parts: 32,
  },
  fileFilter: (_req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      return callback(
        new Error("Only PDF, JPG, PNG, and WebP files are allowed.")
      );
    }
    const validation = validateDeclaredAgencyDocument(file);
    if (validation.error) return callback(new Error(validation.error));
    callback(null, true);
  },
});

const agencyDocuments = upload.fields([
  { name: "businessRegistration", maxCount: 1 },
  { name: "migrationLicense", maxCount: 1 },
  { name: "governmentCertificate", maxCount: 1 },
  { name: "officePhoto", maxCount: 1 },
]);

function deleteUploadedFiles(files = {}) {
  return deleteNewAgencyUploads(files, uploadDir);
}

function fileUrl(file) {
  return file
    ? `/uploads/agency-documents/${path.basename(file.filename)}`
    : null;
}

function safeAgency(agency) {
  return {
    id: agency.id,
    name: agency.name,
    description: agency.description,
    website: agency.website,
    phone: agency.phone,
    address: agency.address,
    country: agency.country,
    verificationStatus: agency.verificationStatus,
    submittedAt: agency.submittedAt,
    ownerName: agency.ownerName,
    services: agency.services,
    operatingCountries: agency.operatingCountries,
    businessRegistrationUrl: agency.businessRegistrationUrl,
    migrationLicenseUrl: agency.migrationLicenseUrl,
    governmentCertificateUrl: agency.governmentCertificateUrl,
    officePhotoUrl: agency.officePhotoUrl,
    rejectionReason: agency.rejectionReason,
    reviewNotes: agency.rejectionReason,
    email: agency.user?.email ?? "",
    user: agency.user
      ? {
          id: agency.user.id,
          name: agency.user.name,
          email: agency.user.email,
        }
      : null,
  };
}

const AGENCY_PROFILE_SELECT = {
  name: true,
  description: true,
  website: true,
  phone: true,
  address: true,
  country: true,
  services: true,
  operatingCountries: true,
  verificationStatus: true,
  rejectionReason: true,
  submittedAt: true,
  user: { select: { email: true } },
};

function safeAgencyProfile(agency) {
  return {
    name: agency.name,
    description: agency.description,
    website: agency.website,
    phone: agency.phone,
    address: agency.address,
    country: agency.country,
    services: agency.services,
    operatingCountries: agency.operatingCountries,
    verificationStatus: agency.verificationStatus,
    rejectionReason:
      agency.verificationStatus === "REJECTED"
        ? agency.rejectionReason
        : null,
    submittedAt: agency.submittedAt,
    accountEmail: agency.user?.email ?? null,
  };
}

// ---------------------------------------------------------
// POST /api/agency/register
// Create an agency account and submit its documents together.
// ---------------------------------------------------------
router.post(
  "/register",
  registrationRateLimit,
  (req, res, next) => {
    agencyDocuments(req, res, (error) => {
      if (error) {
        deleteUploadedFiles(req.files);
          const message = error.code === "LIMIT_FILE_SIZE"
            ? "Each verification document must be 10 MB or smaller."
            : error.code === "LIMIT_FILE_COUNT"
              ? "Upload no more than four verification documents."
              : error.code === "LIMIT_UNEXPECTED_FILE"
                ? "Upload only one file for each supported verification document."
                : "Verification documents must be valid PDF, JPG, PNG, or WebP files with matching file extensions.";
        return res.status(400).json({
          success: false,
            message,
        });
      }
      next();
    });
  },
  async (req, res) => {
    const files = req.files || {};
    let transactionSucceeded = false;

    try {
      for (const file of Object.values(files).flat()) {
        let buffer;
        try {
          buffer = await fs.promises.readFile(file.path);
        } catch {
          deleteUploadedFiles(files);
          return res.status(400).json({
            success: false,
            message: "A verification document could not be validated.",
          });
        }

        const validation = validateAgencyDocumentContent(file, buffer);
        if (validation.error) {
          deleteUploadedFiles(files);
          return res.status(400).json({ success: false, message: validation.error });
        }
      }

      const requiredFiles = [
        "businessRegistration",
        "migrationLicense",
        "governmentCertificate",
      ];

      const missing = requiredFiles.find((key) => !files[key]?.[0]);

      if (missing) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: `Upload the required document: ${missing}.`,
        });
      }

      const body = req.body || {};

      if (["role", "status", "verificationStatus", "userId", "id"].some((field) =>
        Object.prototype.hasOwnProperty.call(body, field)
      )) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "Account role and application status are assigned by FuturePath.",
        });
      }

      const companyName = trimmedString(body.companyName);
      const ownerName = trimmedString(body.ownerName);
      const email = trimmedString(body.email).toLowerCase();
      const password = typeof body.password === "string" ? body.password : "";
      const phone = trimmedString(body.phone);
      const address = trimmedString(body.address);
      const city = trimmedString(body.city);
      const website = trimmedString(body.website);
      const country = trimmedString(body.country);

      let services;
      let operatingCountries;

      try {
        services = JSON.parse(body.services || "[]");
        operatingCountries = JSON.parse(body.operatingCountries || "[]");
      } catch {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "Services or operating countries contain invalid data.",
        });
      }

      if (
        !companyName ||
        !ownerName ||
        !email ||
        !password ||
        !phone ||
        !address ||
        !city ||
        !country
      ) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "Complete all required agency and account fields.",
        });
      }

      const textFields = [companyName, ownerName, phone, address, city, country, website];
      if (textFields.some(containsControlCharacters)) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "Remove invalid control characters from the agency details.",
        });
      }

      if (
        companyName.length > 160 ||
        ownerName.length > 120 ||
        email.length > 254 ||
        phone.length > 40 ||
        address.length > 500 ||
        city.length > 100 ||
        country.length > 120 ||
        website.length > 2048
      ) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "One or more agency details exceed the allowed length.",
        });
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "Enter a valid business email address.",
        });
      }

      const phoneValidation = normalizeAgencyPhone(phone);
      if (phoneValidation.error) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: phoneValidation.error,
        });
      }

      const websiteValidation = normalizeAgencyWebsite(website);
      if (websiteValidation.error) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: websiteValidation.error,
        });
      }

      if (password.length < 8) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: "Password must contain at least 8 characters.",
        });
      }

      const serviceValidation = normalizeAgencyServices(services);
      if (serviceValidation.error) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: serviceValidation.error,
        });
      }

      const activeCountries = await prisma.country.findMany({
        where: { status: "ACTIVE" },
        select: { name: true },
      });
      const headquartersCountry = normalizeActiveAgencyCountry(country, activeCountries);
      const operatingCountryValidation = normalizeActiveAgencyCountries(
        operatingCountries,
        activeCountries
      );
      if (headquartersCountry.error || operatingCountryValidation.error) {
        deleteUploadedFiles(files);
        return res.status(400).json({
          success: false,
          message: headquartersCountry.error || operatingCountryValidation.error,
        });
      }
      services = serviceValidation.value;
      operatingCountries = operatingCountryValidation.value;

      if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is missing in backend/.env");
      }

      const existing = await prisma.user.findUnique({
        where: { email },
      });

      if (existing) {
        deleteUploadedFiles(files);
        return res.status(409).json({
          success: false,
          message:
            "This email already has an account. Log in or use another email.",
        });
      }

      const hashedPassword = await bcrypt.hash(password, 12);

      const user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            name: ownerName,
            email,
            password: hashedPassword,
            role: "AGENCY",
          },
        });

        await tx.agency.create({
          data: {
            name: companyName,
            ownerName,
            description: `Services: ${services.join(", ")}`,
            website: websiteValidation.value,
            phone: phoneValidation.value,
            address: `${address}, ${city}`,
            country: headquartersCountry.value,
            services,
            operatingCountries,
            businessRegistrationUrl: fileUrl(
              files.businessRegistration[0]
            ),
            migrationLicenseUrl: fileUrl(files.migrationLicense[0]),
            governmentCertificateUrl: fileUrl(
              files.governmentCertificate[0]
            ),
            officePhotoUrl: fileUrl(files.officePhoto?.[0]),
            verificationStatus: "PENDING",
            userId: createdUser.id,
          },
        });

        return createdUser;
      });

      transactionSucceeded = true;

      const token = jwt.sign(
        { userId: user.id },
        process.env.JWT_SECRET,
        { expiresIn: "1d", algorithm: "HS256" }
      );

      res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 24 * 60 * 60 * 1000,
        path: "/",
      });

      return res.status(201).json({
        success: true,
        message:
          "Agency application submitted successfully. Your status is pending verification.",
        agency: {
          name: companyName,
          verificationStatus: "PENDING",
        },
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
    } catch (error) {
      console.error("Agency registration error:", error);

      if (!transactionSucceeded) {
        deleteUploadedFiles(files);
      }

      if (error.code === "P2002") {
        return res.status(409).json({
          success: false,
          message:
            "An account or agency with this information already exists.",
        });
      }

      return res.status(500).json({
        success: false,
        message: "Could not submit agency application.",
      });
    }
  }
);

// ---------------------------------------------------------
// GET /api/agency/public
// Only approved agencies are publicly visible.
// ---------------------------------------------------------
router.get("/public", async (_req, res) => {
  try {
    const agencies = await prisma.agency.findMany({
      where: { verificationStatus: "APPROVED" },
      select: {
        id: true,
        name: true,
        description: true,
        website: true,
        phone: true,
        address: true,
        country: true,
        services: true,
        operatingCountries: true,
        verificationStatus: true,
      },
      orderBy: { submittedAt: "desc" },
    });

    return res.json({ success: true, agencies });
  } catch (error) {
    console.error("Public agencies error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load agencies.",
    });
  }
});

// ---------------------------------------------------------
// GET /api/agency/mine
// Current logged-in agency checks its application status.
// ---------------------------------------------------------
router.get("/mine", requireAuth, async (req, res) => {
  if (req.user.role !== "AGENCY") {
    return res.status(403).json({
      success: false,
      message: "Agency account access required.",
    });
  }

  try {
    const agency = await prisma.agency.findUnique({
      where: { userId: req.user.id },
      select: {
        id: true,
        name: true,
        verificationStatus: true,
        rejectionReason: true,
        submittedAt: true,
      },
    });

    if (!agency) {
      return res.status(404).json({
        success: false,
        message: "No agency application found.",
      });
    }

    return res.json({ success: true, agency });
  } catch (error) {
    console.error("Agency status error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load application status.",
    });
  }
});

// ---------------------------------------------------------
// GET /api/agency/profile
// Current agency reads its own editable and protected profile fields.
// ---------------------------------------------------------
router.get("/profile", requireAuth, async (req, res) => {
  if (req.user.role !== "AGENCY") {
    return res.status(403).json({
      success: false,
      message: "Agency account access required.",
    });
  }

  try {
    const agency = await prisma.agency.findUnique({
      where: { userId: req.user.id },
      select: AGENCY_PROFILE_SELECT,
    });

    if (!agency) {
      return res.status(404).json({
        success: false,
        message: "No agency profile is linked to this account.",
      });
    }

    return res.json({ success: true, profile: safeAgencyProfile(agency) });
  } catch (error) {
    console.error("Agency profile read error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load the agency profile.",
    });
  }
});

// ---------------------------------------------------------
// PATCH /api/agency/profile
// Only approved agencies may update explicitly permitted fields.
// Ownership and approval status are both checked by the database update.
// ---------------------------------------------------------
router.patch("/profile", requireAuth, async (req, res) => {
  if (req.user.role !== "AGENCY") {
    return res.status(403).json({
      success: false,
      message: "Agency account access required.",
    });
  }

  try {
    const currentAgency = await prisma.agency.findUnique({
      where: { userId: req.user.id },
      select: { id: true, verificationStatus: true },
    });

    if (!currentAgency) {
      return res.status(404).json({
        success: false,
        message: "No agency profile is linked to this account.",
      });
    }

    if (!canEditAgencyProfile(currentAgency.verificationStatus)) {
      return res.status(403).json({
        success: false,
        message: "Only approved agencies can edit profile details.",
      });
    }

    const activeCountries = Object.hasOwn(req.body || {}, "operatingCountries")
      ? await prisma.country.findMany({
          where: { status: "ACTIVE" },
          select: { name: true },
        })
      : [];
    const validation = validateAgencyProfilePatch(req.body, activeCountries);
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const updateResult = await prisma.agency.updateMany({
      where: {
        id: currentAgency.id,
        userId: req.user.id,
        verificationStatus: "APPROVED",
      },
      data: validation.data,
    });

    if (updateResult.count !== 1) {
      const latestAgency = await prisma.agency.findUnique({
        where: { userId: req.user.id },
        select: { verificationStatus: true },
      });
      if (!latestAgency) {
        return res.status(404).json({
          success: false,
          message: "No agency profile is linked to this account.",
        });
      }
      if (!canEditAgencyProfile(latestAgency.verificationStatus)) {
        return res.status(403).json({
          success: false,
          message: "Only approved agencies can edit profile details.",
        });
      }
      return res.status(409).json({
        success: false,
        message: "The profile changed while saving. Reload and try again.",
      });
    }

    const updatedAgency = await prisma.agency.findUnique({
      where: { userId: req.user.id },
      select: AGENCY_PROFILE_SELECT,
    });

    if (!updatedAgency) {
      return res.status(404).json({
        success: false,
        message: "No agency profile is linked to this account.",
      });
    }

    return res.json({
      success: true,
      message: "Agency profile updated successfully.",
      profile: safeAgencyProfile(updatedAgency),
    });
  } catch (error) {
    console.error("Agency profile update error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not update the agency profile.",
    });
  }
});

// ---------------------------------------------------------
// GET /api/agency/admin/list
// Administrator lists applications.
// Optional query: ?status=PENDING, APPROVED, REJECTED, or ALL
// ---------------------------------------------------------
router.get("/admin/list", requireAuth, requireAdmin, async (req, res) => {
  try {
    const status = String(req.query.status || "ALL").toUpperCase();
    const validStatuses = ["ALL", "PENDING", "APPROVED", "REJECTED"];

    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status filter.",
      });
    }

    const agencies = await prisma.agency.findMany({
      where: status === "ALL" ? {} : { verificationStatus: status },
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { submittedAt: "desc" },
    });

    return res.json({
      success: true,
      agencies: agencies.map(safeAgency),
    });
  } catch (error) {
    console.error("Admin agency list error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load agency applications.",
    });
  }
});

// ---------------------------------------------------------
// GET /api/agency/admin/:id/documents/:type
// Private verification document viewing: administrators only.
// ---------------------------------------------------------
router.use("/admin/:id/documents", adminAgencyDocumentRoutes);

// ---------------------------------------------------------
// PATCH /api/agency/admin/:id/decision
// Approve or reject an agency application.
// ---------------------------------------------------------
router.patch(
  "/admin/:id/decision",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    const decision = validateAgencyDecisionPayload(req.body);
    if (decision.error) {
      return res.status(400).json({
        success: false,
        message: decision.error,
      });
    }

    try {
      const existing = await prisma.agency.findUnique({
        where: { id: req.params.id },
        select: { id: true },
      });

      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Agency application not found.",
        });
      }

      const agency = await prisma.agency.update({
        where: { id: req.params.id },
        data: {
          verificationStatus: decision.status,
          rejectionReason: decision.rejectionReason,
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

      return res.json({
        success: true,
        message: `Agency ${decision.status.toLowerCase()} successfully.`,
        agency,
      });
    } catch (error) {
      console.error("Agency decision error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not update agency decision.",
      });
    }
  }
);

export default router;
