import { constants } from "node:fs";
import { open, lstat, realpath } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { Router } from "express";
import { fileURLToPath } from "node:url";
import prisma from "../lib/prisma.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { withAdminAuditTransaction } from "../services/adminAudit.js";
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

function isWithinDirectory(directory, target) {
  const relative = path.relative(directory, target);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function sameFileVersion(left, right) {
  return left.isFile() && right.isFile() &&
    left.dev === right.dev && left.ino === right.ino &&
    left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs;
}

async function readValidatedDocument(candidate) {
  let handle;
  try {
    const rootPath = path.dirname(candidate.filePath);
    const [realRoot, realFile, pathBefore] = await Promise.all([
      realpath(rootPath),
      realpath(candidate.filePath),
      lstat(candidate.filePath),
    ]);
    if (
      pathBefore.isSymbolicLink() || !pathBefore.isFile() ||
      !isWithinDirectory(realRoot, realFile) ||
      pathBefore.size < 1 || pathBefore.size > MAX_AGENCY_DOCUMENT_SIZE
    ) return null;

    const noFollow = constants.O_NOFOLLOW || 0;
    handle = await open(candidate.filePath, constants.O_RDONLY | noFollow);
    const openedBefore = await handle.stat();
    if (!sameFileVersion(pathBefore, openedBefore)) return null;

    const buffer = Buffer.alloc(openedBefore.size);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (bytesRead === 0) return null;
      offset += bytesRead;
    }

    const openedAfter = await handle.stat();
    const pathAfter = await lstat(candidate.filePath);
    if (!sameFileVersion(openedBefore, openedAfter) || !sameFileVersion(openedAfter, pathAfter)) return null;

    const validation = validateAgencyDocumentContent({
      mimetype: candidate.mimeType,
      originalname: candidate.filename,
      size: openedAfter.size,
    }, buffer);
    if (validation.error) return null;
    return { buffer, filename: candidate.filename, mimeType: validation.mimeType };
  } catch {
    return null;
  } finally {
    if (handle) await handle.close().catch(() => {});
  }
}

function getResponseBody(req, document) {
  const size = document.buffer.length;
  const requestedRange = req.headers["if-range"] ? null : req.range?.(size, { combine: true });
  if (requestedRange === -1) {
    return { status: 416, headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes */${size}`, "Content-Length": "0" }, body: null };
  }

  if (!Array.isArray(requestedRange)) {
    return {
      status: 200,
      headers: { "Accept-Ranges": "bytes", "Content-Type": document.mimeType, "Content-Length": String(size) },
      body: document.buffer,
    };
  }

  const ranges = requestedRange.filter((range) =>
    Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end) &&
    range.start >= 0 && range.start <= range.end && range.end < size);
  if (!ranges.length) {
    return { status: 416, headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes */${size}`, "Content-Length": "0" }, body: null };
  }

  if (ranges.length === 1) {
    const [range] = ranges;
    const body = document.buffer.subarray(range.start, range.end + 1);
    return {
      status: 206,
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Type": document.mimeType,
        "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
        "Content-Length": String(body.length),
      },
      body,
    };
  }

  const boundary = `futurepath-${randomBytes(12).toString("hex")}`;
  const parts = [];
  for (const range of ranges) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Type: ${document.mimeType}\r\nContent-Range: bytes ${range.start}-${range.end}/${size}\r\n\r\n`, "ascii"));
    parts.push(document.buffer.subarray(range.start, range.end + 1));
    parts.push(Buffer.from("\r\n", "ascii"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, "ascii"));
  const body = Buffer.concat(parts);
  return {
    status: 206,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Type": `multipart/byteranges; boundary=${boundary}`,
      "Content-Length": String(body.length),
    },
    body,
  };
}

function setPrivateDocumentHeaders(res, document) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Disposition", `inline; filename="${document.filename}"`);
}

export function createAgencyVerificationDocumentRouter({
  db = prisma,
  authenticate = requireAuth,
  authorizeAdmin = requireAdmin,
  auditTransaction = withAdminAuditTransaction,
  documentDirectories = DEFAULT_DOCUMENT_DIRECTORIES,
} = {}) {
  const router = Router({ mergeParams: true });
  router.use(authenticate, authorizeAdmin);

  router.get("/:type", async (req, res) => {
    const field = DOCUMENT_FIELDS[req.params.type];
    if (!field) {
      return res.status(400).json({ success: false, message: "Invalid document type." });
    }
    if (typeof req.params.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid agency identifier." });
    }

    try {
      const agency = await db.agency.findUnique({
        where: { id: req.params.id },
        select: { id: true, [field]: true },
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
        document = await readValidatedDocument(candidate);
        if (document) break;
      }
      if (!document) {
        return res.status(404).json({ success: false, message: "The verification document is unavailable." });
      }

      const response = getResponseBody(req, document);
      // An unsatisfiable Range releases no document content, matching the
      // existing failed-request policy; it does not create a success event.
      if (response.body === null) {
        res.statusCode = response.status;
        setPrivateDocumentHeaders(res, document);
        for (const [name, value] of Object.entries(response.headers)) res.setHeader(name, value);
        return res.end();
      }

      await auditTransaction(db, req, async (_transaction, audit) => {
        await audit.record({
          action: "agency.document.read",
          resourceType: "AGENCY_DOCUMENT",
          resourceId: agency.id,
          metadata: { documentType: req.params.type },
        });
      });

      res.statusCode = response.status;
      setPrivateDocumentHeaders(res, document);
      for (const [name, value] of Object.entries(response.headers)) res.setHeader(name, value);
      if (req.method === "HEAD") return res.end();
      return res.end(response.body);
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
