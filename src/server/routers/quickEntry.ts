import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { parseQuickEntry, recommendedDailySpend } from "../../lib/ledger/quickEntry";
import { slugifyTag } from "../../lib/ledger/tags";

/** Entrada rápida + gasto diário recomendado (issue #7). */
export const quickEntryRouter = createTRPCRouter({
  create: protectedProcedure
    .input(z.object({ text: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const parsed = parseQuickEntry(input.text);
      if (!parsed.ok) throw new TRPCError({ code: "BAD_REQUEST", message: parsed.error });
      const { entry } = parsed;
      const signedCents = entry.kind === "INCOME" ? entry.amountCents : -entry.amountCents;

      let stakeholderId: string | null = null;
      if (entry.stakeholderName) {
        const stakeholder = await ctx.prisma.stakeholder.findFirst({
          where: { userId, name: { equals: entry.stakeholderName, mode: "insensitive" } },
          select: { id: true },
        });
        if (!stakeholder) {
          throw new TRPCError({ code: "NOT_FOUND", message: `Pessoa "@${entry.stakeholderName}" não encontrada.` });
        }
        stakeholderId = stakeholder.id;
      }

      const transaction = await ctx.prisma.transaction.create({
        data: {
          userId,
          motor: "MANUAL",
          kind: entry.kind === "INCOME" ? "PAYMENT" : "CHARGE",
          status: "POSTED",
          rawDescription: input.text.trim(),
          normalizedDescription: entry.description,
          amount: signedCents / 100,
          occurredAt: new Date(),
          ...(stakeholderId
            ? { allocations: { create: { stakeholderId, mode: "FIXED" as const, amount: Math.abs(signedCents) / 100 } } }
            : {}),
        },
      });

      for (const tagName of entry.tags) {
        const slug = slugifyTag(tagName);
        if (!slug) continue;
        const tag = await ctx.prisma.tag.upsert({
          where: { userId_slug: { userId, slug } },
          update: {},
          create: { userId, name: tagName, slug },
        });
        await ctx.prisma.transactionTag.upsert({
          where: { transactionId_tagId: { transactionId: transaction.id, tagId: tag.id } },
          update: {},
          create: { transactionId: transaction.id, tagId: tag.id },
        });
      }
      return { id: transaction.id, entry };
    }),

  dailyBudget: protectedProcedure
    .input(z.object({ month: z.number().int().min(0).max(11), year: z.number().int() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const from = new Date(input.year, input.month, 1);
      const to = new Date(input.year, input.month + 1, 0, 23, 59, 59, 999);
      const daysInMonth = to.getDate();
      const now = new Date();
      const isCurrent = now.getFullYear() === input.year && now.getMonth() === input.month;
      const isPast = input.year < now.getFullYear() || (input.year === now.getFullYear() && input.month < now.getMonth());
      const daysRemaining = isCurrent ? daysInMonth - now.getDate() + 1 : isPast ? 0 : daysInMonth;

      const [transactions, goals] = await Promise.all([
        ctx.prisma.transaction.findMany({
          where: { userId, occurredAt: { gte: from, lte: to } },
          select: { amount: true },
        }),
        ctx.prisma.categoryGoal.findMany({
          where: { userId, isActive: true },
          select: { monthlyLimit: true },
        }),
      ]);
      let incomeCents = 0;
      let spentCents = 0;
      for (const t of transactions) {
        const cents = Math.round(Number(t.amount) * 100);
        if (cents > 0) incomeCents += cents;
        else spentCents += -cents;
      }
      const reservedCents = goals.reduce((sum, g) => sum + Math.round(Number(g.monthlyLimit) * 100), 0);
      return {
        incomeCents,
        spentCents,
        reservedCents,
        ...recommendedDailySpend({ incomeCents, spentCents, reservedCents, daysRemaining }),
      };
    }),
});
