import type { PrismaClient } from "@prisma/client";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { backupFileName, serializeBackup, transactionsToCsv } from "../../lib/ledger/backup";

/**
 * Export/backup dos dados do próprio usuário (issue #6).
 * Ownership: toda query filtra por session.user.id; selects explícitos
 * sem segredos (passwordHash, tokens de integração/sessão fora).
 * A serialização pura (backup.ts) ainda remove chaves proibidas.
 */
async function loadUserData(prisma: PrismaClient, userId: string) {
  const where = { userId };
  const orderBy = { createdAt: "asc" as const };
  const [
    user,
    categories,
    tags,
    categoryGoals,
    stakeholders,
    fundingSources,
    merchantAliases,
    vaults,
    transactions,
    refundLinks,
    invoices,
    importBatches,
    recurringCharges,
    settlements,
  ] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    }),
    prisma.category.findMany({ where, orderBy }),
    prisma.tag.findMany({ where, orderBy }),
    prisma.categoryGoal.findMany({ where, orderBy }),
    prisma.stakeholder.findMany({ where, orderBy }),
    prisma.fundingSource.findMany({ where, orderBy }),
    prisma.merchantAlias.findMany({ where, orderBy }),
    prisma.vault.findMany({ where, orderBy }),
    prisma.transaction.findMany({
      where,
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
      include: {
        tags: { select: { tagId: true } },
        allocations: true,
      },
    }),
    prisma.refundLink.findMany({
      where: { originalTransaction: { userId } },
      orderBy,
    }),
    // Sem rawContent/parsedData: documento bruto da fatura fica fora do backup.
    prisma.invoice.findMany({
      where,
      orderBy,
      select: {
        id: true, userId: true, motor: true, fileName: true, closingDay: true,
        dueDate: true, billingPeriod: true, origin: true, status: true,
        totalAmount: true, userAmount: true, errorMessage: true,
        processedAt: true, importBatchId: true, createdAt: true, updatedAt: true,
      },
    }),
    prisma.importBatch.findMany({ where, orderBy }),
    prisma.recurringCharge.findMany({ where, orderBy }),
    prisma.settlement.findMany({ where, orderBy }),
  ]);

  return {
    user,
    collections: {
      categories,
      tags,
      categoryGoals,
      stakeholders,
      fundingSources,
      merchantAliases,
      vaults,
      transactions,
      refundLinks,
      invoices,
      importBatches,
      recurringCharges,
      settlements,
    },
  };
}

export const backupRouter = createTRPCRouter({
  exportJson: protectedProcedure.query(async ({ ctx }) => {
    const { user, collections } = await loadUserData(ctx.prisma, ctx.session.user.id);
    return {
      fileName: backupFileName("json"),
      contentType: "application/json",
      content: serializeBackup(user, collections),
    };
  }),

  exportTransactionsCsv: protectedProcedure.query(async ({ ctx }) => {
    const transactions = await ctx.prisma.transaction.findMany({
      where: { userId: ctx.session.user.id },
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    });
    return {
      fileName: backupFileName("csv"),
      contentType: "text/csv",
      content: transactionsToCsv(transactions),
    };
  }),
});
