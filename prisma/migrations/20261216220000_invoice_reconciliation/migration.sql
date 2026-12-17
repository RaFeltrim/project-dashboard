-- AlterEnum
ALTER TYPE "InvoiceStatus" ADD VALUE 'RECONCILED';

-- CreateEnum
CREATE TYPE "InvoiceOrigin" AS ENUM ('ORIGINAL', 'RECONSTRUCTED');

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "dueDate" TIMESTAMP(3),
ADD COLUMN "origin" "InvoiceOrigin" NOT NULL DEFAULT 'ORIGINAL';

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "invoiceId" TEXT;

-- CreateIndex
CREATE INDEX "Transaction_invoiceId_idx" ON "Transaction"("invoiceId");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
