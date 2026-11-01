-- CreateEnum
CREATE TYPE "ScamReportStatus" AS ENUM ('NEW', 'INVESTIGATING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "ScamReportPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateTable
CREATE TABLE "ScamReport" (
    "id" TEXT NOT NULL,
    "agencyName" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" VARCHAR(5000) NOT NULL,
    "reporterName" TEXT,
    "reporterEmail" TEXT,
    "status" "ScamReportStatus" NOT NULL DEFAULT 'NEW',
    "priority" "ScamReportPriority" NOT NULL DEFAULT 'MEDIUM',
    "adminNote" VARCHAR(5000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "ScamReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScamReport_status_createdAt_idx" ON "ScamReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ScamReport_agencyName_idx" ON "ScamReport"("agencyName");
