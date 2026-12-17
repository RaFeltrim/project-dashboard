-- CreateEnum
CREATE TYPE "SettlementMethod" AS ENUM ('PIX', 'BOLETO', 'OFFSET', 'REFUND_CREDIT');

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fromStakeholderId" TEXT NOT NULL,
    "toStakeholderId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "SettlementMethod" NOT NULL DEFAULT 'PIX',
    "settledAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Settlement_userId_settledAt_idx" ON "Settlement"("userId", "settledAt");

-- CreateIndex
CREATE INDEX "Settlement_fromStakeholderId_settledAt_idx" ON "Settlement"("fromStakeholderId", "settledAt");

-- CreateIndex
CREATE INDEX "Settlement_toStakeholderId_settledAt_idx" ON "Settlement"("toStakeholderId", "settledAt");

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_fromStakeholderId_fkey" FOREIGN KEY ("fromStakeholderId") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_toStakeholderId_fkey" FOREIGN KEY ("toStakeholderId") REFERENCES "Stakeholder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
