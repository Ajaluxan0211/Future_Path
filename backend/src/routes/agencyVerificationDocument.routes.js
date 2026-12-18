import { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import {
  MAX_AGENCY_DOCUMENT_SIZE,
  resolveAgencyDocumentPaths,
  validateAgencyDocumentContent,
} from "../services/agencyDocumentSecurity.js";

const DOCUMENT_FIELDS = Object.freeze({
  businessRegistration: "businessRegistrationUrl",
  businessRegistrationDocument: "businessRegistrationUrl",
  migrationLicense: "migrationLicenseUrl",
  migrationLicenseDocument: "migrationLicenseUrl",
  governmentCertificate: "governmentCertificateUrl",
  governmentRegistrationDocument: "governmentCertificateUrl",
  officePhoto: "officePhotoUrl",
});

const routeDirectory = path.dirname(fileURLToPath(import.meta.url));
const backendDirectory = path.resolve(routeDirectory, "../..");
const projectDirectory = path.resolve(backendDirectory, "..");
const DEFAULT_DOCUMENT_DIRECTORIES = [
  path.join(backendDirectory, "uploads", "agency-documents"),
  path.join(projectDirectory, "uploads", "agency-documents"),
];

export function createAgencyVerificationDocumentRouter({
  db = prisma,
  authenticate = requireAuth,
  authorizeAdmin = requireAdmin,
  documentDirectories = DEFAULT_DOCUMENT_DIRECTORIES,
} = {}) {
  const router = Router({ mergeParams: true });
  router.use(authenticate, authorizeAdmin);

  router.get("/:type", async (req, res) => {
    const field = DOCUMENT_FIELDS[req.params.type];
    if (!field) {
      return res.status(400).json({ success: false, message: "Invalid document type." });
    }

    try {
      const agency = await db.agency.findUnique({
        where: { id: req.params.id },
        select: { [field]: true },
      });
      if (!agency) {
        return res.status(404).json({ success: false, message: "Agency application not found." });
      }
      if (!agency[field]) {
        return res.status(404).json({ success: false, message: "This document has not been uploaded." });
      }

      const candidates = resolveAgencyDocumentPaths(agency[field], documentDirectories);
      let document = null;
      for (const candidate of candidates) {
        try {
          const info = await fs.stat(candidate.filePath);
          if (!info.isFile() || info.size < 1 || info.size > MAX_AGENCY_DOCUMENT_SIZE) continue;
          const buffer = await fs.readFile(candidate.filePath);
          const validation = validateAgencyDocumentContent({
            mimetype: candidate.mimeType,
            originalname: candidate.filename,
            size: info.size,
          }, buffer);
          if (validation.error) continue;
          document = { ...candidate, mimeType: validation.mimeType };
          break;
        } catch {
          // Try the known private legacy directory, if present.
        }
      }

      if (!document) {
        return res.status(404).json({
          success: false,
          message: "The verification document is unavailable.",
        });
      }

      res.setHeader("Content-Type", document.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Content-Disposition", `inline; filename="${document.filename}"`);

      return res.sendFile(document.filePath, {
        cacheControl: false,
        etag: false,
        lastModified: false,
      }, (error) => {
        if (error && !res.headersSent) {
          res.status(404).json({
            success: false,
            message: "The verification document is unavailable.",
          });
        }
      });
    } catch {
      return res.status(500).json({
        success: false,
        message: "Could not retrieve the verification document.",
      });
    }
  });

  return router;
}

export default createAgencyVerificationDocumentRouter();
