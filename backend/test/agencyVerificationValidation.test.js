import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_AGENCY_REJECTION_REASON_LENGTH,
  validateAgencyDecisionPayload,
} from "../src/services/agencyVerificationValidation.js";

test("agency decision validation accepts only explicit admin decisions", () => {
  assert.deepEqual(validateAgencyDecisionPayload({ status: "APPROVED", rejectionReason: "" }), {
    status: "APPROVED",
    rejectionReason: null,
  });
  assert.deepEqual(validateAgencyDecisionPayload({ status: " rejected ", rejectionReason: "Documents could not be confirmed." }), {
    status: "REJECTED",
    rejectionReason: "Documents could not be confirmed.",
  });
});

test("verification decisions reject unsupported statuses, fields, and malformed reasons", () => {
  for (const payload of [
    null,
    { status: ["APPROVED"] },
    { status: "PENDING" },
    { status: "REJECTED", rejectionReason: "  " },
    { status: "REJECTED", rejectionReason: "x".repeat(MAX_AGENCY_REJECTION_REASON_LENGTH + 1) },
    { status: "REJECTED", rejectionReason: "Reason\nwith control character" },
    { status: "APPROVED", rejectionReason: "not applicable" },
    { status: "APPROVED", reviewedBy: "client-controlled" },
  ]) {
    assert.equal(typeof validateAgencyDecisionPayload(payload).error, "string");
  }
});
