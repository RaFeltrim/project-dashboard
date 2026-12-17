-- CreateEnum
CREATE TYPE "ImportSourceType" AS ENUM ('PDF', 'WHATSAPP_TEXT', 'MANUAL', 'API');

-- CreateEnum
CREATE TYPE "ImportBatchStatus" AS ENUM ('COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceType" "ImportSourceType" NOT NULL,
    "fileName" TEXT,
    "contentSha256" TEXT NOT NULL,
    "billingPeriod" TEXT,
    "motor" "MotorType",
    "status" "ImportBatchStatus" NOT NULL DEFAULT 'COMPLETED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "importBatchId" TEXT;

-- CreateIndex
CREATE INDEX "Invoice_importBatchId_idx" ON "Invoice"("importBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_userId_contentSha256_key" ON "ImportBatch"("userId", "contentSha256");

-- CreateIndex
CREATE INDEX "ImportBatch_userId_createdAt_idx" ON "ImportBatch"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
