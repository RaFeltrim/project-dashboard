-- Notificações da casa + lembrete por e-mail.
-- paidRecordedById: trilha de quem registrou o pagamento da parte
-- (o próprio membro ou o dono da casa). ReminderEmailLog: idempotência
-- do cron de lembrete (1 e-mail por vencimento por dia).
ALTER TABLE "HouseholdBillShare" ADD COLUMN "paidRecordedById" TEXT;

ALTER TABLE "HouseholdBillShare" ADD CONSTRAINT "HouseholdBillShare_paidRecordedById_fkey"
    FOREIGN KEY ("paidRecordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ReminderEmailLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReminderEmailLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReminderEmailLog_dedupeKey_key" ON "ReminderEmailLog"("dedupeKey");
CREATE INDEX "ReminderEmailLog_userId_sentAt_idx" ON "ReminderEmailLog"("userId", "sentAt");

ALTER TABLE "ReminderEmailLog" ADD CONSTRAINT "ReminderEmailLog_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
