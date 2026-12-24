import { containsControlCharacters } from "./agencyProfileValidation.js";

export const MAX_AGENCY_REJECTION_REASON_LENGTH = 1000;

export function validateAgencyDecisionPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Provide an agency verification decision." };
  }

  const unsupportedField = Object.keys(body).find(
    (field) => !["status", "rejectionReason"].includes(field),
  );
  if (unsupportedField) {
    return { error: "The decision contains unsupported fields." };
  }

  if (typeof body.status !== "string") {
    return { error: "Status must be APPROVED or REJECTED." };
  }

  const status = body.status.trim().toUpperCase();
  if (!["APPROVED", "REJECTED"].includes(status)) {
    return { error: "Status must be APPROVED or REJECTED." };
  }

  if (
    body.rejectionReason !== undefined &&
    typeof body.rejectionReason !== "string"
  ) {
    return { error: "Rejection reason must be text." };
  }

  const rejectionReason = typeof body.rejectionReason === "string"
    ? body.rejectionReason.trim()
    : "";

  if (status === "REJECTED") {
    if (!rejectionReason) {
      return { error: "Provide a reason when rejecting an application." };
    }
    if (
      rejectionReason.length > MAX_AGENCY_REJECTION_REASON_LENGTH ||
      containsControlCharacters(rejectionReason)
    ) {
      return { error: "Rejection reason must be 1,000 characters or fewer and contain valid text." };
    }
  } else if (rejectionReason) {
    return { error: "A rejection reason may only be provided when rejecting an application." };
  }

  return {
    status,
    rejectionReason: status === "REJECTED" ? rejectionReason : null,
  };
}
