-- CreateEnum
CREATE TYPE "CountryStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'PENDING');

-- CreateTable
CREATE TABLE "Country" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "flag" TEXT NOT NULL DEFAULT '🌍',
    "region" TEXT NOT NULL,
    "image" TEXT,
    "description" TEXT,
    "tuitionMin" INTEGER NOT NULL DEFAULT 0,
    "tuitionMax" INTEGER NOT NULL DEFAULT 0,
    "tuitionCurrency" TEXT NOT NULL DEFAULT 'USD',
    "approval" INTEGER NOT NULL DEFAULT 0,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "visas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "universities" INTEGER NOT NULL DEFAULT 0,
    "scholarships" INTEGER NOT NULL DEFAULT 0,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "status" "CountryStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Country_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Country_name_key" ON "Country"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Country_code_key" ON "Country"("code");

-- CreateIndex
CREATE INDEX "Country_status_region_idx" ON "Country"("status", "region");
