import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { buildInsight } from "../../lib/ledger/insight";
import { decimalToCents } from "../../lib/ledger/cumulativeBalance";
import { upcomingDebits } from "../../lib/ledger/recurring";

const MONTHS = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

/** Insight determinístico do mês (issue #3). */
export const insightRouter = createTRPCRouter({
  monthly: protectedProcedure
    .input(z.object({ month: z.number().int().min(0).max(11), year: z.number().int() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const from = new Date(input.year, input.month, 1);
      const to = new Date(input.year, input.month + 1, 0, 23, 59, 59, 999);
      const prevFrom = new Date(input.year, input.month - 1, 1);
      const [transactions, previous, allocations, settlements, charges] = await Promise.all([
        ctx.prisma.transaction.findMany({
          where: { userId, occurredAt: { gte: from, lte: to } },
          select: { amount: true, category: { select: { name: true } } },
        }),
        ctx.prisma.transaction.findMany({
          where: { userId, occurredAt: { gte: prevFrom, lt: from } },
          select: { amount: true },
        }),
        ctx.prisma.transactionAllocation.findMany({ where: { transaction: { userId } }, select: { amount: true } }),
        ctx.prisma.settlement.findMany({ where: { userId }, select: { amount: true } }),
        ctx.prisma.recurringCharge.findMany({ where: { userId, active: true } }),
      ]);
      let incomeCents = 0, expenseCents = 0;
      const byCategory = new Map<string, number>();
      for (const t of transactions) {
        const cents = decimalToCents(t.amount);
        if (cents > 0) incomeCents += cents;
        else {
          expenseCents += -cents;
          if (t.category) byCategory.set(t.category.name, (byCategory.get(t.category.name) ?? 0) + -cents);
        }
      }
      const previousExpenseCents = previous.reduce((s, t) => {
        const c = decimalToCents(t.amount);
        return c < 0 ? s + -c : s;
      }, 0);
      const top = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0];
      const peopleOwedCents = Math.max(0,
        allocations.reduce((s, a) => s + decimalToCents(a.amount), 0) -
        settlements.reduce((s, x) => s + decimalToCents(x.amount), 0));
      const upcomingDebitsCents = upcomingDebits(
        charges.map((c) => ({ ...c, amountCents: Math.abs(decimalToCents(c.amount)) })),
        new Date(), 7, 7,
      ).reduce((s, d) => s + d.amountCents, 0);
      return buildInsight({
        monthLabel: `${MONTHS[input.month]}/${input.year}`,
        incomeCents, expenseCents,
        previousExpenseCents: previous.length ? previousExpenseCents : null,
        topCategory: top ? { name: top[0], spentCents: top[1] } : null,
        goalsAlert: 0, goalsOver: 0, // metas já aparecem no card próprio/fila de riscos
        peopleOwedCents, upcomingDebitsCents,
      });
    }),
});
