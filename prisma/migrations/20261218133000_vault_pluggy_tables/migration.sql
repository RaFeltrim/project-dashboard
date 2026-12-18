-- Vault/Pluggy models existed in schema.prisma without any migration,
-- so production DB had no such tables: dashboard.getConsolidatedData
-- (pluggyItem + transaction.vaultId) and vault.getAll errored, leaving
-- Home stuck on skeleton and Caixinhas empty.

CREATE TABLE "Vault" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "targetAmount" DECIMAL(12,2),
    "balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "yieldRate" DECIMAL(5,4),
    "color" TEXT,
    "icon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Vault_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PluggyItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pluggyItemId" TEXT NOT NULL,
    "connectorId" INTEGER,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PluggyItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PluggyAccount" (
    "id" TEXT NOT NULL,
    "pluggyItemId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subtype" TEXT,
    "balance" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PluggyAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PluggyInvestment" (
    "id" TEXT NOT NULL,
    "pluggyItemId" TEXT NOT NULL,
    "investmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT,
    "balance" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'BRL',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PluggyInvestment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Transaction" ADD COLUMN "vaultId" TEXT;

CREATE UNIQUE INDEX "Vault_userId_name_key" ON "Vault"("userId", "name");
CREATE UNIQUE INDEX "PluggyItem_pluggyItemId_key" ON "PluggyItem"("pluggyItemId");
CREATE UNIQUE INDEX "PluggyAccount_accountId_key" ON "PluggyAccount"("accountId");
CREATE UNIQUE INDEX "PluggyInvestment_investmentId_key" ON "PluggyInvestment"("investmentId");

ALTER TABLE "Vault" ADD CONSTRAINT "Vault_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PluggyItem" ADD CONSTRAINT "PluggyItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PluggyAccount" ADD CONSTRAINT "PluggyAccount_pluggyItemId_fkey" FOREIGN KEY ("pluggyItemId") REFERENCES "PluggyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PluggyInvestment" ADD CONSTRAINT "PluggyInvestment_pluggyItemId_fkey" FOREIGN KEY ("pluggyItemId") REFERENCES "PluggyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_vaultId_fkey" FOREIGN KEY ("vaultId") REFERENCES "Vault"("id") ON DELETE SET NULL ON UPDATE CASCADE;
