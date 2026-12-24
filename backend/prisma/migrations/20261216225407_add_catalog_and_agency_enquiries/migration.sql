-- CreateEnum
CREATE TYPE "CatalogStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "VisaRequirementKind" AS ENUM ('REQUIREMENT', 'DOCUMENT');

-- CreateEnum
CREATE TYPE "VisaProcessingUnit" AS ENUM ('DAY', 'WEEK', 'MONTH');

-- CreateEnum
CREATE TYPE "DurationUnit" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "TuitionPeriod" AS ENUM ('TOTAL', 'YEAR', 'SEMESTER');

-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'RESPONDED', 'CLOSED', 'SPAM');

-- CreateTable
CREATE TABLE "Visa" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(160) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "summary" TEXT,
    "feeAmount" DECIMAL(12,2),
    "feeCurrency" CHAR(3),
    "processingMin" INTEGER,
    "processingMax" INTEGER,
    "processingUnit" "VisaProcessingUnit",
    "workRights" TEXT,
    "postStudyWork" TEXT,
    "status" "CatalogStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "countryId" TEXT NOT NULL,

    CONSTRAINT "Visa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisaRequirement" (
    "id" TEXT NOT NULL,
    "kind" "VisaRequirementKind" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "details" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "visaId" TEXT NOT NULL,

    CONSTRAINT "VisaRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisaStep" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "visaId" TEXT NOT NULL,

    CONSTRAINT "VisaStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Course" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "subject" VARCHAR(100) NOT NULL,
    "tuitionAmount" DECIMAL(12,2),
    "tuitionCurrency" CHAR(3),
    "tuitionPeriod" "TuitionPeriod",
    "durationMin" DECIMAL(6,2),
    "durationMax" DECIMAL(6,2),
    "durationUnit" "DurationUnit",
    "entryRequirements" TEXT,
    "englishRequirement" VARCHAR(160),
    "intake" VARCHAR(240),
    "status" "CatalogStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "countryId" TEXT NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseUniversity" (
    "courseId" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseUniversity_pkey" PRIMARY KEY ("courseId","universityId")
);

-- CreateTable
CREATE TABLE "University" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(240) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "ranking" INTEGER,
    "rankingSource" VARCHAR(120),
    "rankingYear" INTEGER,
    "tuitionMin" DECIMAL(12,2),
    "tuitionMax" DECIMAL(12,2),
    "tuitionCurrency" CHAR(3),
    "ieltsOverallMin" DECIMAL(3,1),
    "englishRequirement" VARCHAR(200),
    "fieldsOfStudy" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "description" TEXT,
    "website" VARCHAR(2048),
    "status" "CatalogStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "countryId" TEXT NOT NULL,

    CONSTRAINT "University_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scholarship" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(240) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "provider" VARCHAR(240),
    "fundingType" VARCHAR(100),
    "fundingAmount" DECIMAL(12,2),
    "fundingCurrency" CHAR(3),
    "eligibility" TEXT,
    "applicationInformation" TEXT,
    "applicationUrl" VARCHAR(2048),
    "deadline" DATE,
    "isGlobal" BOOLEAN NOT NULL DEFAULT false,
    "status" "CatalogStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scholarship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScholarshipCountry" (
    "scholarshipId" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScholarshipCountry_pkey" PRIMARY KEY ("scholarshipId","countryId")
);

-- CreateTable
CREATE TABLE "ScholarshipUniversity" (
    "scholarshipId" TEXT NOT NULL,
    "universityId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScholarshipUniversity_pkey" PRIMARY KEY ("scholarshipId","universityId")
);

-- CreateTable
CREATE TABLE "AgencyEnquiry" (
    "id" TEXT NOT NULL,
    "contactName" VARCHAR(160) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(40),
    "subject" VARCHAR(200),
    "message" VARCHAR(4000) NOT NULL,
    "status" "EnquiryStatus" NOT NULL DEFAULT 'NEW',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT,

    CONSTRAINT "AgencyEnquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Visa_countryId_status_category_idx" ON "Visa"("countryId", "status", "category");

-- CreateIndex
CREATE INDEX "Visa_status_updatedAt_idx" ON "Visa"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Visa_countryId_slug_key" ON "Visa"("countryId", "slug");

-- CreateIndex
CREATE INDEX "VisaRequirement_visaId_sortOrder_idx" ON "VisaRequirement"("visaId", "sortOrder");

-- CreateIndex
CREATE INDEX "VisaStep_visaId_sortOrder_idx" ON "VisaStep"("visaId", "sortOrder");

-- CreateIndex
CREATE INDEX "Course_countryId_status_category_idx" ON "Course"("countryId", "status", "category");

-- CreateIndex
CREATE INDEX "Course_status_subject_idx" ON "Course"("status", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "Course_countryId_slug_key" ON "Course"("countryId", "slug");

-- CreateIndex
CREATE INDEX "CourseUniversity_universityId_courseId_idx" ON "CourseUniversity"("universityId", "courseId");

-- CreateIndex
CREATE INDEX "University_countryId_status_idx" ON "University"("countryId", "status");

-- CreateIndex
CREATE INDEX "University_status_ranking_idx" ON "University"("status", "ranking");

-- CreateIndex
CREATE INDEX "University_fieldsOfStudy_idx" ON "University" USING GIN ("fieldsOfStudy");

-- CreateIndex
CREATE UNIQUE INDEX "University_countryId_slug_key" ON "University"("countryId", "slug");

-- CreateIndex
CREATE INDEX "Scholarship_status_deadline_idx" ON "Scholarship"("status", "deadline");

-- CreateIndex
CREATE INDEX "Scholarship_status_createdAt_idx" ON "Scholarship"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Scholarship_slug_key" ON "Scholarship"("slug");

-- CreateIndex
CREATE INDEX "ScholarshipCountry_countryId_scholarshipId_idx" ON "ScholarshipCountry"("countryId", "scholarshipId");

-- CreateIndex
CREATE INDEX "ScholarshipUniversity_universityId_scholarshipId_idx" ON "ScholarshipUniversity"("universityId", "scholarshipId");

-- CreateIndex
CREATE INDEX "AgencyEnquiry_agencyId_status_submittedAt_idx" ON "AgencyEnquiry"("agencyId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "AgencyEnquiry_userId_submittedAt_idx" ON "AgencyEnquiry"("userId", "submittedAt");

-- AddForeignKey
ALTER TABLE "Visa" ADD CONSTRAINT "Visa_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisaRequirement" ADD CONSTRAINT "VisaRequirement_visaId_fkey" FOREIGN KEY ("visaId") REFERENCES "Visa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisaStep" ADD CONSTRAINT "VisaStep_visaId_fkey" FOREIGN KEY ("visaId") REFERENCES "Visa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseUniversity" ADD CONSTRAINT "CourseUniversity_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseUniversity" ADD CONSTRAINT "CourseUniversity_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "University" ADD CONSTRAINT "University_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScholarshipCountry" ADD CONSTRAINT "ScholarshipCountry_scholarshipId_fkey" FOREIGN KEY ("scholarshipId") REFERENCES "Scholarship"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScholarshipCountry" ADD CONSTRAINT "ScholarshipCountry_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScholarshipUniversity" ADD CONSTRAINT "ScholarshipUniversity_scholarshipId_fkey" FOREIGN KEY ("scholarshipId") REFERENCES "Scholarship"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScholarshipUniversity" ADD CONSTRAINT "ScholarshipUniversity_universityId_fkey" FOREIGN KEY ("universityId") REFERENCES "University"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyEnquiry" ADD CONSTRAINT "AgencyEnquiry_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyEnquiry" ADD CONSTRAINT "AgencyEnquiry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
