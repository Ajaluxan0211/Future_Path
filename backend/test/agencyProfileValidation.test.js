import test from "node:test";
import assert from "node:assert/strict";
import {
  canEditAgencyProfile,
  normalizeAgencyPhone,
  normalizeAgencyServices,
  normalizeAgencyWebsite,
  validateAgencyProfilePatch,
} from "../src/services/agencyProfileValidation.js";

const activeCountries = [
  { name: "Canada" },
  { name: "New Zealand" },
];

test("valid profile changes are trimmed and country values use active canonical names", () => {
  const result = validateAgencyProfilePatch({
    description: "  Profile description  ",
    website: " https://agency.example.test/path ",
    phone: " +1 (416) 555-0100 ",
    services: ["Student Visa", "Visitor Visa"],
    operatingCountries: ["canada", "NEW ZEALAND"],
  }, activeCountries);

  assert.equal(result.error, undefined);
  assert.deepEqual(result.data, {
    description: "Profile description",
    website: "https://agency.example.test/path",
    phone: "+1 (416) 555-0100",
    services: ["Student Visa", "Visitor Visa"],
    operatingCountries: ["Canada", "New Zealand"],
  });
});

test("empty, malformed, protected and unexpected profile payloads are rejected", () => {
  assert.match(validateAgencyProfilePatch({}).error, /at least one/i);
  assert.match(validateAgencyProfilePatch([]).error, /JSON object/i);
  assert.match(validateAgencyProfilePatch({ id: "other-agency" }).error, /protected/i);
  assert.match(validateAgencyProfilePatch({ verificationStatus: "APPROVED" }).error, /protected/i);
  assert.match(validateAgencyProfilePatch({ name: "Changed name" }).error, /protected/i);
  assert.match(validateAgencyProfilePatch({ description: 12 }).error, /string/i);
  assert.match(validateAgencyProfilePatch({ description: "x".repeat(5001) }).error, /5,000/i);
});

test("website accepts only credential-free HTTP and HTTPS URLs", () => {
  assert.equal(normalizeAgencyWebsite("").value, null);
  assert.equal(normalizeAgencyWebsite("https://agency.example.test").error, undefined);
  assert.equal(normalizeAgencyWebsite("ftp://agency.example.test").error !== undefined, true);
  assert.equal(normalizeAgencyWebsite("https://user:secret@agency.example.test").error !== undefined, true);
  assert.equal(normalizeAgencyWebsite("not a URL").error !== undefined, true);
});

test("phone and service arrays enforce supported values and reject duplicates", () => {
  assert.equal(normalizeAgencyPhone("+94 11 555 0100").error, undefined);
  assert.equal(normalizeAgencyPhone("call me").error !== undefined, true);
  assert.equal(normalizeAgencyServices(["Student Visa", "Work Visa"]).error, undefined);
  assert.equal(normalizeAgencyServices(["Student Visa", "Student Visa"]).error !== undefined, true);
  assert.equal(normalizeAgencyServices(["Unlisted service"]).error !== undefined, true);
  assert.equal(normalizeAgencyServices([]).error !== undefined, true);
});

test("operating countries must be unique and currently active", () => {
  assert.match(
    validateAgencyProfilePatch({ operatingCountries: ["Canada", " canada "] }, activeCountries).error,
    /duplicate/i,
  );
  assert.match(
    validateAgencyProfilePatch({ operatingCountries: ["Australia"] }, activeCountries).error,
    /active country/i,
  );
  assert.match(
    validateAgencyProfilePatch({ operatingCountries: "Canada" }, activeCountries).error,
    /active operating countries/i,
  );
});

test("only approved agencies satisfy the profile editing policy", () => {
  assert.equal(canEditAgencyProfile("APPROVED"), true);
  assert.equal(canEditAgencyProfile("PENDING"), false);
  assert.equal(canEditAgencyProfile("REJECTED"), false);
  assert.equal(canEditAgencyProfile("UNKNOWN"), false);
});
