import { randomUUID } from "node:crypto";

export const SERVER_CORRELATION_ID = Symbol("futurepath.serverCorrelationId");

export function requestCorrelationMiddleware(req, res, next) {
  const correlationId = randomUUID();
  req[SERVER_CORRELATION_ID] = correlationId;
  res.setHeader("X-Correlation-ID", correlationId);
  next();
}

export function getServerCorrelationId(req) {
  return req?.[SERVER_CORRELATION_ID] ?? null;
}
