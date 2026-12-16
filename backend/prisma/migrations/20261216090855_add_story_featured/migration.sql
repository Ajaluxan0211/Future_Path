-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "featured" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Story_featured_createdAt_idx" ON "Story"("featured", "createdAt");
