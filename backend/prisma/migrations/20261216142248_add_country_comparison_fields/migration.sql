/*
  Warnings:

  - You are about to drop the column `comparisonEnabled` on the `Country` table. All the data in the column will be lost.
  - You are about to drop the column `recommendation` on the `Country` table. All the data in the column will be lost.
  - You are about to drop the column `workOpportunities` on the `Country` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "Country_comparisonEnabled_idx";

-- AlterTable
ALTER TABLE "Country" DROP COLUMN "comparisonEnabled",
DROP COLUMN "recommendation",
DROP COLUMN "workOpportunities",
ALTER COLUMN "costOfLiving" DROP NOT NULL,
ALTER COLUMN "costOfLiving" DROP DEFAULT,
ALTER COLUMN "postStudyWork" DROP NOT NULL,
ALTER COLUMN "postStudyWork" DROP DEFAULT,
ALTER COLUMN "prPathway" DROP NOT NULL,
ALTER COLUMN "prPathway" DROP DEFAULT,
ALTER COLUMN "processingTime" DROP NOT NULL,
ALTER COLUMN "processingTime" DROP DEFAULT,
ALTER COLUMN "visaFee" DROP NOT NULL,
ALTER COLUMN "visaFee" DROP DEFAULT;
