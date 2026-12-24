-- AlterTable
ALTER TABLE "Country" ADD COLUMN     "comparisonEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "costOfLiving" TEXT NOT NULL DEFAULT 'Not specified',
ADD COLUMN     "popularCourses" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "postStudyWork" TEXT NOT NULL DEFAULT 'Not specified',
ADD COLUMN     "prPathway" TEXT NOT NULL DEFAULT 'Not specified',
ADD COLUMN     "processingTime" TEXT NOT NULL DEFAULT 'Not specified',
ADD COLUMN     "recommendation" TEXT,
ADD COLUMN     "visaFee" TEXT NOT NULL DEFAULT 'Not specified',
ADD COLUMN     "workOpportunities" TEXT NOT NULL DEFAULT 'Not specified';

-- CreateIndex
CREATE INDEX "Country_comparisonEnabled_idx" ON "Country"("comparisonEnabled");
