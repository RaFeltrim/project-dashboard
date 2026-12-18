-- Agente IA financeiro por usuário: limite mensal + teto de chamadas IA.
-- Tabelas novas, sem alterar dados existentes. Feature atrás de flag
-- FINANCE_AI_AGENT_ENABLED (desligada por padrão).

-- CreateTable
CREATE TABLE "MonthlySpendingLimit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "monthlyLimit" DECIMAL(12,2) NOT NULL,
    "alertThresholdPct" INTEGER NOT NULL DEFAULT 80,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlySpendingLimit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiAgentUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAgentUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MonthlySpendingLimit_userId_key" ON "MonthlySpendingLimit"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AiAgentUsage_userId_monthKey_key" ON "AiAgentUsage"("userId", "monthKey");

-- CreateIndex
CREATE INDEX "AiAgentUsage_userId_idx" ON "AiAgentUsage"("userId");

-- AddForeignKey
ALTER TABLE "MonthlySpendingLimit" ADD CONSTRAINT "MonthlySpendingLimit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiAgentUsage" ADD CONSTRAINT "AiAgentUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
