CREATE TYPE "AuditOutcome" AS ENUM ('SUCCEEDED', 'FAILED', 'DENIED');

CREATE TABLE "AuditEvent" (
  "id" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" VARCHAR(100) NOT NULL,
  "resourceType" VARCHAR(50) NOT NULL,
  "resourceId" VARCHAR(128),
  "outcome" "AuditOutcome" NOT NULL,
  "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "correlationId" VARCHAR(128),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditEvent_createdAt_id_idx"
  ON "AuditEvent" ("createdAt" DESC, "id" DESC);

CREATE INDEX "AuditEvent_actor_createdAt_id_idx"
  ON "AuditEvent" ("actorUserId", "createdAt" DESC, "id" DESC);

CREATE INDEX "AuditEvent_resource_createdAt_id_idx"
  ON "AuditEvent" ("resourceType", "resourceId", "createdAt" DESC, "id" DESC);

CREATE INDEX "AuditEvent_action_createdAt_id_idx"
  ON "AuditEvent" ("action", "createdAt" DESC, "id" DESC);

CREATE INDEX "AuditEvent_correlationId_idx"
  ON "AuditEvent" ("correlationId");
