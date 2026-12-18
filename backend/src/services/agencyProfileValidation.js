export const SUPPORTED_AGENCY_SERVICES = Object.freeze([
  "Student Visa",
  "Work Visa",
  "Visitor Visa",
]);

const SUPPORTED_AGENCY_SERVICE_SET = new Set(SUPPORTED_AGENCY_SERVICES);
const MAX_OPERATING_COUNTRIES = 50;

export function trimmedString(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function containsControlCharacters(value) {
  for (const character of value) {
    const codePoint = character.codePointAt(0);
    if (codePoint <= 0x1f || codePoint === 0x7f) return true;
  }
  return false;
}

export function canEditAgencyProfile(status) {
  return status === "APPROVED";
}

export function normalizeAgencyPhone(value) {
  if (typeof value !== "string") {
    return { error: "Enter a valid phone number." };
  }

  const phone = value.trim();
  const digitCount = (phone.match(/\d/g) || []).length;
  if (
    !phone ||
    phone.length > 40 ||
    containsControlCharacters(phone) ||
    !/^\+?[\d\s().-]+$/.test(phone) ||
    digitCount < 7 ||
    digitCount > 20
  ) {
    return { error: "Enter a valid phone number with 7 to 20 digits." };
  }

  return { value: phone };
}

export function normalizeAgencyWebsite(value) {
  if (typeof value !== "string") {
    return { error: "Website must be a string." };
  }

  const website = value.trim();
  if (!website) return { value: null };
  if (website.length > 2048 || containsControlCharacters(website)) {
    return { error: "Website must be 2,048 characters or fewer." };
  }

  try {
    const parsed = new URL(website);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password
    ) {
      return { error: "Enter a website URL beginning with http:// or https://." };
    }
  } catch {
    return { error: "Enter a valid website URL beginning with http:// or https://." };
  }

  return { value: website };
}

export function normalizeAgencyServices(value) {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > SUPPORTED_AGENCY_SERVICES.length ||
    !value.every((item) => typeof item === "string" && item.trim())
  ) {
    return { error: "Select one or more supported agency services." };
  }

  const services = value.map((item) => item.trim());
  if (new Set(services).size !== services.length) {
    return { error: "Remove duplicate agency services." };
  }
  if (services.some((service) => !SUPPORTED_AGENCY_SERVICE_SET.has(service))) {
    return { error: "Select only the listed agency services." };
  }

  return { value: services };
}

export function normalizeActiveAgencyCountry(value, activeCountryRecords) {
  const country = trimmedString(value);
  if (!country || containsControlCharacters(country) || country.length > 120) {
    return { error: "Select a headquarters country from the active country list." };
  }

  const countryNames = new Map(
    activeCountryRecords
      .filter((record) => typeof record?.name === "string")
      .map((record) => [record.name.trim().toLowerCase(), record.name])
  );
  const canonical = countryNames.get(country.toLowerCase());
  return canonical
    ? { value: canonical }
    : { error: "Select a headquarters country from the active country list." };
}

export function normalizeActiveAgencyCountries(value, activeCountryRecords) {
  if (
    !Array.isArray(value) ||
    value.length < 1 ||
    value.length > MAX_OPERATING_COUNTRIES ||
    !value.every((item) => typeof item === "string" && item.trim())
  ) {
    return { error: "Select between 1 and 50 active operating countries." };
  }

  const countryNames = new Map(
    activeCountryRecords
      .filter((record) => typeof record?.name === "string")
      .map((record) => [record.name.trim().toLowerCase(), record.name])
  );
  const requestedNames = value.map((item) => item.trim());
  const normalizedKeys = requestedNames.map((item) => item.toLowerCase());

  if (new Set(normalizedKeys).size !== normalizedKeys.length) {
    return { error: "Remove duplicate operating countries." };
  }

  const countries = normalizedKeys.map((key) => countryNames.get(key));
  if (countries.some((country) => !country)) {
    return { error: "Select operating countries from the active country list." };
  }

  return { value: countries };
}

export function validateAgencyProfilePatch(body, activeCountryRecords = []) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Provide profile changes as a JSON object." };
  }

  const allowedFields = new Set([
    "description",
    "website",
    "phone",
    "services",
    "operatingCountries",
  ]);
  const keys = Object.keys(body);
  if (!keys.length) return { error: "Provide at least one profile change." };
  if (keys.some((key) => !allowedFields.has(key))) {
    return { error: "The request contains unsupported or protected profile fields." };
  }

  const data = {};

  if (Object.hasOwn(body, "description")) {
    if (typeof body.description !== "string") {
      return { error: "Description must be a string." };
    }
    const description = body.description.trim();
    if (description.length > 5000 || containsControlCharacters(description)) {
      return { error: "Description must be 5,000 characters or fewer." };
    }
    data.description = description || null;
  }

  if (Object.hasOwn(body, "website")) {
    const website = normalizeAgencyWebsite(body.website);
    if (website.error) return website;
    data.website = website.value;
  }

  if (Object.hasOwn(body, "phone")) {
    const phone = normalizeAgencyPhone(body.phone);
    if (phone.error) return phone;
    data.phone = phone.value;
  }

  if (Object.hasOwn(body, "services")) {
    const services = normalizeAgencyServices(body.services);
    if (services.error) return services;
    data.services = services.value;
  }

  if (Object.hasOwn(body, "operatingCountries")) {
    const countries = normalizeActiveAgencyCountries(
      body.operatingCountries,
      activeCountryRecords
    );
    if (countries.error) return countries;
    data.operatingCountries = countries.value;
  }

  return { data };
}
