import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { filteredKpis } from "../../lib/ledger/kpis";
import { categoryTreeIds } from "../../lib/ledger/goals";

/** KPIs derivados dos filtros (issue #1). */
export const kpisRouter = createTRPCRouter({
  filtered: protectedProcedure
    .input(z.object({
      month: z.number().int().min(0).max(11),
      year: z.number().int(),
      fundingSourceId: z.string().nullable().optional(),
      categoryId: z.string().nullable().optional(),
      tagSlug: z.string().nullable().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const from = new Date(input.year, input.month, 1);
      const to = new Date(input.year, input.month + 1, 0, 23, 59, 59, 999);
      const [transactions, categories] = await Promise.all([
        ctx.prisma.transaction.findMany({
          where: { userId, occurredAt: { gte: from, lte: to } },
          select: {
            amount: true, fundingSourceId: true, categoryId: true, occurredAt: true,
            tags: { select: { tag: { select: { slug: true } } } },
          },
        }),
        input.categoryId
          ? ctx.prisma.category.findMany({ where: { userId }, select: { id: true, parentId: true } })
          : Promise.resolve([]),
      ]);
      const items = transactions.map((t) => ({
        amountCents: Math.round(Number(t.amount) * 100),
        fundingSourceId: t.fundingSourceId,
        categoryId: t.categoryId,
        tagSlugs: t.tags.map((x) => x.tag.slug),
        occurredAt: t.occurredAt,
      }));
      return filteredKpis(items, {
        fundingSourceId: input.fundingSourceId ?? null,
        categoryId: input.categoryId ?? null,
        categoryTreeIds: input.categoryId ? categoryTreeIds(categories, input.categoryId) : null,
        tagSlug: input.tagSlug ?? null,
      });
    }),
});
