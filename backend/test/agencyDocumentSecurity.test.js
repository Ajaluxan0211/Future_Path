import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import {
  deleteNewAgencyUploads,
  inspectAgencyDocumentContent,
  resolveAgencyDocumentPaths,
  validateAgencyDocumentContent,
  validateDeclaredAgencyDocument,
} from "../src/services/agencyDocumentSecurity.js";

function makeCrc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(makeCrc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makePng() {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  const imageData = deflateSync(Buffer.from([0, 255, 0, 0, 255]));
  return Buffer.concat([
    signature,
    pngChunk("IHDR", header),
    pngChunk("IDAT", imageData),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeJpeg() {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x11, 0x22, 0xff, 0xd9,
  ]);
}

function makeWebp() {
  const chunkData = Buffer.from([0x2f, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.write("VP8L", 0, "ascii");
  chunkHeader.writeUInt32LE(chunkData.length, 4);
  const body = Buffer.concat([Buffer.from("WEBP", "ascii"), chunkHeader, chunkData]);
  const header = Buffer.alloc(8);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function makePdf() {
  return Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\nstartxref\n9\n%%EOF\n", "ascii");
}

function uploadFile(buffer, mimetype, originalname) {
  return { buffer, mimetype, originalname, size: buffer.length };
}

test("document signatures and structural indicators recognize the four supported formats", () => {
  const samples = [
    [makePdf(), "application/pdf", ".pdf"],
    [makeJpeg(), "image/jpeg", ".jpg"],
    [makePng(), "image/png", ".png"],
    [makeWebp(), "image/webp", ".webp"],
  ];

  for (const [buffer, mimeType, extension] of samples) {
    assert.deepEqual(inspectAgencyDocumentContent(buffer), { mimeType, extension });
    const filename = `certificate${extension}`;
    assert.deepEqual(validateDeclaredAgencyDocument({ mimetype: mimeType, originalname: filename }), {
      mimeType,
      extension: mimeType === "image/jpeg" ? ".jpg" : extension,
    });
    assert.equal(validateAgencyDocumentContent(uploadFile(buffer, mimeType, filename), buffer).error, undefined);
  }
});

test("empty, truncated, malformed and mismatched uploads are rejected", () => {
  const png = makePng();
  const malformedPng = Buffer.from(png);
  malformedPng[malformedPng.length - 5] ^= 0xff;

  const empty = Buffer.alloc(0);
  assert.match(validateAgencyDocumentContent(uploadFile(empty, "application/pdf", "proof.pdf"), empty).error, /empty|invalid/i);
  assert.match(validateAgencyDocumentContent({ ...uploadFile(makePdf(), "application/pdf", "proof.pdf"), truncated: true }, makePdf()).error, /incomplete/i);
  assert.ok(inspectAgencyDocumentContent(Buffer.from("%PDF-1.4 without an EOF marker", "ascii")) === null);
  assert.equal(inspectAgencyDocumentContent(malformedPng), null);
  assert.match(validateAgencyDocumentContent(uploadFile(png, "application/pdf", "proof.pdf"), png).error, /does not match/i);
  assert.match(validateDeclaredAgencyDocument({ mimetype: "image/jpeg", originalname: "proof.png" }).error, /extension/i);
  assert.match(validateDeclaredAgencyDocument({ mimetype: "image/gif", originalname: "proof.gif" }).error, /supported/i);
});

test("stored document paths require the generated private-document URL format", () => {
  const directory = path.join(tmpdir(), "futurepath-private-document-root");
  const filename = `${randomUUID()}.pdf`;
  assert.equal(resolveAgencyDocumentPaths(`/uploads/agency-documents/${filename}`, [directory]).length, 1);
  for (const value of [
    `../../${filename}`,
    `/uploads/agency-documents/../../${filename}`,
    `https://files.example.test/${filename}`,
    "/uploads/agency-documents/not-a-generated-name.pdf",
  ]) {
    assert.deepEqual(resolveAgencyDocumentPaths(value, [directory]), []);
  }
});

test("failed-upload cleanup removes only this request's generated file inside its private directory", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "futurepath-agency-upload-"));
  const outside = await mkdtemp(path.join(tmpdir(), "futurepath-agency-outside-"));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  const safeFilename = `${randomUUID()}.pdf`;
  const safePath = path.join(root, safeFilename);
  const outsideFilename = `${randomUUID()}.pdf`;
  const outsidePath = path.join(outside, outsideFilename);
  const unrelatedPath = path.join(root, "unrelated.pdf");
  await writeFile(safePath, makePdf());
  await writeFile(outsidePath, makePdf());
  await writeFile(unrelatedPath, makePdf());

  const deleted = deleteNewAgencyUploads({
    businessRegistration: [
      { destination: root, filename: safeFilename, path: safePath },
      { destination: root, filename: outsideFilename, path: outsidePath },
      { destination: root, filename: "unrelated.pdf", path: unrelatedPath },
    ],
  }, root);

  assert.equal(deleted, 1);
  await assert.rejects(readFile(safePath));
  assert.ok((await readFile(outsidePath)).length > 0);
  assert.ok((await readFile(unrelatedPath)).length > 0);
});
