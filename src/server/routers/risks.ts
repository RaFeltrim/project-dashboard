import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { buildRiskQueue } from "../../lib/ledger/risks";
import { goalProgress, spentForCategory } from "../../lib/ledger/goals";
import { computeDueInfo } from "../../lib/ledger/dueDates";
import { upcomingDebits } from "../../lib/ledger/recurring";
import { decimalToCents } from "../../lib/ledger/cumulativeBalance";

/** Fila de riscos priorizada (issue #2). */
export const risksRouter = createTRPCRouter({
  queue: protectedProcedure
    .input(z.object({ month: z.number().int().min(0).max(11), year: z.number().int() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const from = new Date(input.year, input.month, 1);
      const to = new Date(input.year, input.month + 1, 0, 23, 59, 59, 999);
      const [goals, categories, transactions, sources, invoices, stakeholders, allocations, settlements, charges] =
        await Promise.all([
          ctx.prisma.categoryGoal.findMany({ where: { userId, isActive: true }, include: { category: { select: { name: true } } } }),
          ctx.prisma.category.findMany({ where: { userId }, select: { id: true, parentId: true } }),
          ctx.prisma.transaction.findMany({ where: { userId, occurredAt: { gte: from, lte: to } }, select: { categoryId: true, amount: true } }),
          ctx.prisma.fundingSource.findMany({ where: { userId, active: true }, select: { name: true, dueDay: true, closingDay: true } }),
          ctx.prisma.invoice.findMany({
            where: { userId, totalAmount: { not: null } }, orderBy: { createdAt: "desc" }, take: 12,
            select: { billingPeriod: true, fileName: true, status: true, totalAmount: true, transactions: { select: { amount: true } } },
          }),
          ctx.prisma.stakeholder.findMany({ where: { userId, active: true }, select: { id: true, name: true } }),
          ctx.prisma.transactionAllocation.findMany({ where: { transaction: { userId } }, select: { stakeholderId: true, amount: true } }),
          ctx.prisma.settlement.findMany({ where: { userId }, select: { fromStakeholderId: true, toStakeholderId: true, amount: true } }),
          ctx.prisma.recurringCharge.findMany({ where: { userId, active: true } }),
        ]);

      const items = transactions.map((t) => ({ categoryId: t.categoryId, amountCents: Math.abs(decimalToCents(t.amount)) * Math.sign(decimalToCents(t.amount)) }));
      const goalSignals = goals.map((g) => {
        const spentCents = Math.abs(spentForCategory(items, categories, g.categoryId));
        const limitCents = decimalToCents(g.monthlyLimit);
        const progress = goalProgress({ spentCents, limitCents, alertThresholdPct: g.alertThresholdPct, daysElapsed: 1, daysInMonth: to.getDate() });
        return { categoryName: g.category.name, state: progress.state, spentCents, limitCents };
      });
      const dues = sources.flatMap((s) => {
        const info = computeDueInfo(s);
        return info.daysToDue === null ? [] : [{ accountName: s.name, daysUntilDue: info.daysToDue }];
      });
      const invoiceSignals = invoices.map((inv) => {
        const lines = inv.transactions.reduce((sum, t) => sum + decimalToCents(t.amount), 0);
        const official = inv.totalAmount ? decimalToCents(inv.totalAmount) : 0;
        return {
          label: inv.billingPeriod ?? inv.fileName ?? "fatura",
          divergenceCents: lines - official,
          reconciled: inv.status === "RECONCILED",
        };
      }).filter((i) => i.divergenceCents !== 0);
      const people = stakeholders.map((p) => {
        const allocated = allocations.filter((a) => a.stakeholderId === p.id).reduce((s, a) => s + decimalToCents(a.amount), 0);
        const settled = settlements.filter((s) => s.fromStakeholderId === p.id).reduce((s, x) => s + decimalToCents(x.amount), 0);
        return { name: p.name, balanceCents: allocated - settled };
      });
      const debits = upcomingDebits(
        charges.map((c) => ({ ...c, amountCents: Math.abs(decimalToCents(c.amount)) })),
        new Date(), 7, 7,
      );
      const upcomingDebitsCents = debits.reduce((s, d) => s + d.amountCents, 0);
      const availableCents = transactions.reduce((s, t) => s + decimalToCents(t.amount), 0);
      return buildRiskQueue({ goals: goalSignals, dues, invoices: invoiceSignals, people, upcomingDebitsCents, availableCents });
    }),
});
