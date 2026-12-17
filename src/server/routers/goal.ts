import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { goalProgress, spentForCategory } from "../../lib/ledger/goals";

const goalInput = z.object({
  categoryId: z.string().min(1),
  monthlyLimit: z.number().positive().max(10_000_000),
  alertThresholdPct: z.number().int().min(1).max(100).default(80),
  isActive: z.boolean().default(true),
});

interface CategoryLookup {
  category: {
    findFirst: (args: {
      where: { id: string; userId: string };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
}

async function assertCategoryOwned(prisma: CategoryLookup, userId: string, categoryId: string) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, userId },
    select: { id: true },
  });
  if (!category) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Categoria não encontrada." });
  }
}

export const goalRouter = createTRPCRouter({
  getAll: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.categoryGoal.findMany({
      where: { userId: ctx.session.user.id },
      orderBy: { createdAt: "asc" },
      include: { category: { select: { id: true, name: true, color: true, icon: true } } },
    });
  }),

  create: protectedProcedure.input(goalInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await assertCategoryOwned(ctx.prisma, userId, input.categoryId);
    const existing = await ctx.prisma.categoryGoal.findUnique({
      where: { userId_categoryId: { userId, categoryId: input.categoryId } },
    });
    if (existing) {
      throw new TRPCError({ code: "CONFLICT", message: "Já existe meta para esta categoria." });
    }
    return ctx.prisma.categoryGoal.create({ data: { ...input, userId } });
  }),

  update: protectedProcedure
    .input(goalInput.partial().extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const owned = await ctx.prisma.categoryGoal.findFirst({
        where: { id: input.id, userId },
      });
      if (!owned) throw new TRPCError({ code: "NOT_FOUND", message: "Meta não encontrada." });
      if (input.categoryId && input.categoryId !== owned.categoryId) {
        await assertCategoryOwned(ctx.prisma, userId, input.categoryId);
        const clash = await ctx.prisma.categoryGoal.findUnique({
          where: { userId_categoryId: { userId, categoryId: input.categoryId } },
        });
        if (clash && clash.id !== input.id) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Já existe meta para esta categoria.",
          });
        }
      }
      const { id, ...data } = input;
      return ctx.prisma.categoryGoal.update({ where: { id }, data });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const owned = await ctx.prisma.categoryGoal.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
      });
      if (!owned) throw new TRPCError({ code: "NOT_FOUND", message: "Meta não encontrada." });
      return ctx.prisma.categoryGoal.delete({ where: { id: input.id } });
    }),

  /** Progresso das metas ativas no mês, ordenado por percentual usado (desc). */
  progress: protectedProcedure
    .input(z.object({ month: z.number().int().min(0).max(11), year: z.number().int() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const from = new Date(input.year, input.month, 1);
      const to = new Date(input.year, input.month + 1, 0, 23, 59, 59, 999);
      const daysInMonth = to.getDate();
      const now = new Date();
      const isCurrentMonth = now.getFullYear() === input.year && now.getMonth() === input.month;
      const isPastMonth =
        input.year < now.getFullYear() ||
        (input.year === now.getFullYear() && input.month < now.getMonth());
      const daysElapsed = isCurrentMonth ? now.getDate() : isPastMonth ? daysInMonth : 1;

      const [goals, categories, transactions] = await Promise.all([
        ctx.prisma.categoryGoal.findMany({
          where: { userId, isActive: true },
          include: { category: { select: { id: true, name: true, color: true, icon: true } } },
        }),
        ctx.prisma.category.findMany({
          where: { userId },
          select: { id: true, parentId: true },
        }),
        ctx.prisma.transaction.findMany({
          where: { userId, categoryId: { not: null }, occurredAt: { gte: from, lte: to } },
          select: { categoryId: true, amount: true },
        }),
      ]);

      const items = transactions.map((t) => ({
        categoryId: t.categoryId,
        amountCents: Math.round(Number(t.amount) * 100),
      }));

      return goals
        .map((goal) => ({
          id: goal.id,
          category: goal.category,
          alertThresholdPct: goal.alertThresholdPct,
          ...goalProgress({
            spentCents: spentForCategory(items, categories, goal.categoryId),
            limitCents: Math.round(Number(goal.monthlyLimit) * 100),
            alertThresholdPct: goal.alertThresholdPct,
            daysElapsed,
            daysInMonth,
          }),
        }))
        .sort((a, b) => b.pct - a.pct);
    }),
});
