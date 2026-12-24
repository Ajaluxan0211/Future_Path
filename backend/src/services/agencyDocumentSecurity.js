import path from "node:path";
import { unlinkSync } from "node:fs";
import { inflateSync } from "node:zlib";

export const MAX_AGENCY_DOCUMENT_SIZE = 10 * 1024 * 1024;
const MAX_PNG_DECOMPRESSED_SIZE = 20 * 1024 * 1024;

export const AGENCY_DOCUMENT_MIME_EXTENSIONS = Object.freeze({
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
});

const MIME_CANONICAL_EXTENSION = Object.freeze({
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
});

const EXTENSION_MIME_TYPES = Object.freeze({
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
});

const GENERATED_FILENAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:pdf|jpe?g|png|webp)$/i;
const DOCUMENT_URL = /^\/uploads\/agency-documents\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:pdf|jpe?g|png|webp))$/i;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return crc >>> 0;
});

function crc32(buffer, start, end) {
  let crc = 0xffffffff;
  for (let index = start; index < end; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function expectedPngImageDataSize(width, height, bitDepth, colorType, interlace) {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) return null;
  const bitsPerPixel = channels * bitDepth;
  const rowSize = (passWidth) => 1 + Math.ceil((passWidth * bitsPerPixel) / 8);

  if (interlace === 0) return rowSize(width) * height;

  const xStarts = [0, 4, 0, 2, 0, 1, 0];
  const yStarts = [0, 0, 4, 0, 2, 0, 1];
  const xSteps = [8, 8, 4, 4, 2, 2, 1];
  const ySteps = [8, 8, 8, 4, 4, 2, 2];
  let total = 0;
  for (let pass = 0; pass < xStarts.length; pass += 1) {
    const passWidth = width <= xStarts[pass]
      ? 0
      : Math.ceil((width - xStarts[pass]) / xSteps[pass]);
    const passHeight = height <= yStarts[pass]
      ? 0
      : Math.ceil((height - yStarts[pass]) / ySteps[pass]);
    if (passWidth && passHeight) total += rowSize(passWidth) * passHeight;
  }
  return total;
}

function hasPdfStructure(buffer) {
  if (buffer.length < 16 || !/^%PDF-\d\.\d/.test(buffer.subarray(0, 8).toString("ascii"))) {
    return false;
  }
  return buffer.subarray(Math.max(0, buffer.length - 1024)).includes(Buffer.from("%%EOF", "ascii"));
}

function isStartOfFrameMarker(marker) {
  return [
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ].includes(marker);
}

function hasJpegStructure(buffer) {
  if (
    buffer.length < 16 ||
    buffer[0] !== 0xff ||
    buffer[1] !== 0xd8 ||
    buffer[buffer.length - 2] !== 0xff ||
    buffer[buffer.length - 1] !== 0xd9
  ) {
    return false;
  }

  let offset = 2;
  let hasFrame = false;
  let hasScan = false;

  while (offset < buffer.length - 2) {
    if (buffer[offset] !== 0xff) return false;
    while (buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) return false;

    const marker = buffer[offset];
    offset += 1;
    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9) return false;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buffer.length) return false;

    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return false;

    if (isStartOfFrameMarker(marker)) {
      if (segmentLength < 8) return false;
      const dataOffset = offset + 2;
      const height = buffer.readUInt16BE(dataOffset + 1);
      const width = buffer.readUInt16BE(dataOffset + 3);
      if (!width || !height) return false;
      hasFrame = true;
    }

    if (marker === 0xda) {
      if (segmentLength < 6 || offset + segmentLength >= buffer.length - 2) return false;
      hasScan = true;
      break;
    }

    offset += segmentLength;
  }

  return hasFrame && hasScan;
}

function hasPngStructure(buffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 45 || !buffer.subarray(0, 8).equals(signature)) return false;

  let offset = 8;
  let hasHeader = false;
  let hasImageData = false;
  const imageData = [];
  let expectedImageDataSize = null;

  while (offset + 12 <= buffer.length) {
    const chunkLength = buffer.readUInt32BE(offset);
    const chunkEnd = offset + 12 + chunkLength;
    if (chunkEnd > buffer.length) return false;

    const type = buffer.toString("ascii", offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) return false;
    const expectedCrc = buffer.readUInt32BE(offset + 8 + chunkLength);
    if (crc32(buffer, offset + 4, offset + 8 + chunkLength) !== expectedCrc) return false;

    if (!hasHeader) {
      if (type !== "IHDR" || chunkLength !== 13) return false;
      const width = buffer.readUInt32BE(offset + 8);
      const height = buffer.readUInt32BE(offset + 12);
      const bitDepth = buffer[offset + 16];
      const colorType = buffer[offset + 17];
      const compression = buffer[offset + 18];
      const filter = buffer[offset + 19];
      const interlace = buffer[offset + 20];
      const validDepths = {
        0: [1, 2, 4, 8, 16],
        2: [8, 16],
        3: [1, 2, 4, 8],
        4: [8, 16],
        6: [8, 16],
      };
      if (
        width < 1 || height < 1 || width > 100_000 || height > 100_000 ||
        !validDepths[colorType]?.includes(bitDepth) || compression !== 0 ||
        filter !== 0 || ![0, 1].includes(interlace)
      ) {
        return false;
      }
      expectedImageDataSize = expectedPngImageDataSize(width, height, bitDepth, colorType, interlace);
      if (
        !Number.isSafeInteger(expectedImageDataSize) ||
        expectedImageDataSize < 1 ||
        expectedImageDataSize > MAX_PNG_DECOMPRESSED_SIZE
      ) {
        return false;
      }
      hasHeader = true;
    } else if (type === "IHDR") {
      return false;
    }

    if (type === "IDAT") {
      hasImageData = true;
      imageData.push(buffer.subarray(offset + 8, offset + 8 + chunkLength));
    }

    if (type === "IEND") {
      if (chunkLength !== 0 || chunkEnd !== buffer.length || !hasHeader || !hasImageData) return false;
      try {
        // Validate the zlib stream and expected scanline size with bounded
        // output to reject truncation and decompression-bomb inputs.
        const inflated = inflateSync(Buffer.concat(imageData), {
          maxOutputLength: MAX_PNG_DECOMPRESSED_SIZE,
        });
        if (inflated.length !== expectedImageDataSize) return false;
      } catch {
        return false;
      }
      return true;
    }

    offset = chunkEnd;
  }

  return false;
}

function hasWebpStructure(buffer) {
  if (
    buffer.length < 25 ||
    buffer.toString("ascii", 0, 4) !== "RIFF" ||
    buffer.toString("ascii", 8, 12) !== "WEBP" ||
    buffer.readUInt32LE(4) + 8 !== buffer.length
  ) {
    return false;
  }

  let offset = 12;
  let hasImageChunk = false;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset, offset + 4);
    const chunkLength = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkLength;
    const nextChunk = dataEnd + (chunkLength % 2);
    if (dataEnd > buffer.length || nextChunk > buffer.length) return false;

    if (type === "VP8X") {
      if (chunkLength !== 10) return false;
    } else if (type === "VP8L") {
      if (chunkLength < 6 || buffer[dataStart] !== 0x2f) return false;
      hasImageChunk = true;
    } else if (type === "VP8 ") {
      if (
        chunkLength < 11 ||
        buffer[dataStart + 3] !== 0x9d ||
        buffer[dataStart + 4] !== 0x01 ||
        buffer[dataStart + 5] !== 0x2a
      ) {
        return false;
      }
      hasImageChunk = true;
    }

    offset = nextChunk;
  }

  return offset === buffer.length && hasImageChunk;
}

export function inspectAgencyDocumentContent(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_AGENCY_DOCUMENT_SIZE) {
    return null;
  }

  if (hasPdfStructure(buffer)) return { mimeType: "application/pdf", extension: ".pdf" };
  if (hasJpegStructure(buffer)) return { mimeType: "image/jpeg", extension: ".jpg" };
  if (hasPngStructure(buffer)) return { mimeType: "image/png", extension: ".png" };
  if (hasWebpStructure(buffer)) return { mimeType: "image/webp", extension: ".webp" };
  return null;
}

export function validateDeclaredAgencyDocument(file) {
  if (!file || typeof file.mimetype !== "string" || typeof file.originalname !== "string") {
    return { error: "A supported verification document is required." };
  }

  const allowedExtensions = AGENCY_DOCUMENT_MIME_EXTENSIONS[file.mimetype];
  if (!allowedExtensions) {
    return { error: "Only PDF, JPG, PNG, and WebP documents are supported." };
  }

  const extension = path.extname(file.originalname).toLowerCase();
  if (!allowedExtensions.includes(extension)) {
    return { error: "The document extension does not match its declared file type." };
  }

  return { mimeType: file.mimetype, extension: MIME_CANONICAL_EXTENSION[file.mimetype] };
}

export function validateAgencyDocumentContent(file, buffer) {
  if (file?.truncated === true) return { error: "The document upload was incomplete." };
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { error: "The document file is empty or invalid." };
  }
  if (buffer.length > MAX_AGENCY_DOCUMENT_SIZE) {
    return { error: "The document exceeds the 10 MB size limit." };
  }
  if (Number.isInteger(file?.size) && file.size !== buffer.length) {
    return { error: "The document upload was incomplete." };
  }

  const declared = validateDeclaredAgencyDocument(file);
  if (declared.error) return declared;

  const detected = inspectAgencyDocumentContent(buffer);
  if (!detected) return { error: "The document content is malformed or unsupported." };
  if (detected.mimeType !== file.mimetype) {
    return { error: "The document content does not match its declared file type." };
  }

  const acceptedExtensions = AGENCY_DOCUMENT_MIME_EXTENSIONS[detected.mimeType];
  if (!acceptedExtensions.includes(path.extname(file.originalname).toLowerCase())) {
    return { error: "The document content does not match its filename extension." };
  }

  return { mimeType: detected.mimeType, extension: detected.extension };
}

export function resolveAgencyDocumentPaths(storedUrl, directories) {
  if (typeof storedUrl !== "string") return [];
  const match = DOCUMENT_URL.exec(storedUrl);
  if (!match || !Array.isArray(directories)) return [];

  const filename = match[1];
  if (!GENERATED_FILENAME.test(filename)) return [];

  return directories.flatMap((directory) => {
    if (typeof directory !== "string" || !directory) return [];
    const root = path.resolve(directory);
    const filePath = path.resolve(root, filename);
    const relativePath = path.relative(root, filePath);
    if (!relativePath || relativePath.startsWith(`..${path.sep}`) || relativePath === ".." || path.isAbsolute(relativePath)) {
      return [];
    }
    return [{ filename, filePath, mimeType: EXTENSION_MIME_TYPES[path.extname(filename).toLowerCase()] }];
  });
}

export function deleteNewAgencyUploads(files, uploadDirectory, unlinkFile) {
  const unlink = unlinkFile || ((filePath) => {
    try {
      return unlinkSync(filePath);
    } catch {
      return false;
    }
  });
  const root = path.resolve(uploadDirectory);
  let deleted = 0;

  for (const file of Object.values(files || {}).flat()) {
    if (!file || !GENERATED_FILENAME.test(String(file.filename || ""))) continue;
    if (path.resolve(String(file.destination || "")) !== root) continue;

    const filePath = path.resolve(root, file.filename);
    if (path.dirname(filePath) !== root || !file.path || path.resolve(file.path) !== filePath) continue;
    if (unlink(filePath) !== false) deleted += 1;
  }

  return deleted;
}
