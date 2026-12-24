export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 100;

export function parsePagination(query) {
  const page = Number(query.page ?? 1);
  const pageSize = Number(query.pageSize ?? PAGE_SIZE_DEFAULT);

  if (!Number.isInteger(page) || page < 1) {
    return { error: "page must be a positive integer." };
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > PAGE_SIZE_MAX) {
    return { error: `pageSize must be between 1 and ${PAGE_SIZE_MAX}.` };
  }

  return { page, pageSize, skip: (page - 1) * pageSize };
}

export function parseOptionalNumber(value, name, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === "") return { value: null };
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return { error: `${name} must be a number between ${min} and ${max}.` };
  }
  return { value: parsed };
}

export function parseString(value, name, { required = false, max = 4000, min = 1 } = {}) {
  if (value === undefined) {
    return required ? { error: `${name} is required.` } : { value: undefined };
  }
  if (value === null) return required ? { error: `${name} is required.` } : { value: null };
  if (typeof value !== "string") return { error: `${name} must be text.` };
  const trimmed = value.trim();
  if (!trimmed && required) return { error: `${name} is required.` };
  if (!trimmed) return { value: null };
  if (trimmed.length < min || trimmed.length > max) {
    return { error: `${name} must be between ${min} and ${max} characters.` };
  }
  return { value: trimmed || (required ? "" : null) };
}

export function validateSlug(value, name, max) {
  const parsed = parseString(value, name, { required: true, max });
  if (parsed.error) return parsed;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(parsed.value)) {
    return { error: `${name} must contain lowercase letters, numbers, and single hyphens only.` };
  }
  return parsed;
}

export function parseCurrency(value, name = "currency") {
  if (value === undefined || value === null || value === "") return { value: null };
  if (typeof value !== "string" || !/^[A-Za-z]{3}$/.test(value.trim())) {
    return { error: `${name} must be a three-letter currency code.` };
  }
  return { value: value.trim().toUpperCase() };
}

export function parseIdArray(value, name, max = 100) {
  if (value === undefined) return { value: undefined };
  if (!Array.isArray(value) || value.length > max || value.some((id) => typeof id !== "string" || !id.trim())) {
    return { error: `${name} must be an array of up to ${max} valid IDs.` };
  }
  return { value: [...new Set(value.map((id) => id.trim()))] };
}

export function parseCatalogStatus(value) {
  const status = String(value ?? "").toUpperCase();
  return ["DRAFT", "PUBLISHED", "ARCHIVED"].includes(status)
    ? { value: status }
    : { error: "status must be DRAFT, PUBLISHED, or ARCHIVED." };
}

export function sendPrismaError(res, error, fallback) {
  if (error?.code === "P2025") {
    return res.status(404).json({ success: false, message: "Record not found." });
  }
  if (error?.code === "P2002") {
    return res.status(409).json({ success: false, message: "A record with these unique values already exists." });
  }
  if (error?.code === "P2034") {
    return res.status(409).json({ success: false, message: "The record changed during this request. Please retry." });
  }
  if (error?.code === "P2003" || error?.code === "P2014") {
    return res.status(400).json({ success: false, message: "One or more related records are invalid." });
  }
  console.error(fallback, error);
  return res.status(500).json({ success: false, message: "The request could not be completed." });
}

export function paginationResponse(page, pageSize, total) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

export function publicCountryWhere() {
  return { status: "ACTIVE" };
}

export function validateUrl(value, name) {
  if (value === undefined || value === null || value === "") return { value: value ?? null };
  if (typeof value !== "string" || value.length > 2048) return { error: `${name} must be a valid HTTP or HTTPS URL.` };
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid protocol");
    return { value: url.toString() };
  } catch {
    return { error: `${name} must be a valid HTTP or HTTPS URL.` };
  }
}
