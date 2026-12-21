import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { parseQuickEntry } from "../../lib/ledger/quickEntry";
import { computeMonthlyDailyBudget } from "../services/dailyBudget";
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
      // Fonte única: mesmo cálculo do card da Home (services/dailyBudget).
      return computeMonthlyDailyBudget(ctx.prisma, ctx.session.user.id, input.month, input.year);
    }),
});
