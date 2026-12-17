import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { ExpenseSection } from "@prisma/client";
import { wouldCreateCycle } from "../../lib/ledger/tags";

type CategoryReader = {
  category: {
    findMany: (args: {
      where: { userId: string };
      select: { id: true; parentId: true };
    }) => Promise<{ id: string; parentId: string | null }[]>;
  };
};

async function assertValidParent(
  prisma: CategoryReader,
  userId: string,
  categoryId: string | null,
  parentId: string | null | undefined,
) {
  if (!parentId) return;
  const categories = await prisma.category.findMany({
    where: { userId },
    select: { id: true, parentId: true },
  });
  if (!categories.some((c) => c.id === parentId)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Categoria pai não encontrada." });
  }
  if (categoryId && wouldCreateCycle(categories, categoryId, parentId)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Categoria não pode ser descendente de si mesma.",
    });
  }
}

export const categoryRouter = createTRPCRouter({
  getAll: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.category.findMany({
      where: { userId: ctx.session.user.id },
      orderBy: { name: "asc" },
    });
  }),

  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1),
        section: z.nativeEnum(ExpenseSection),
        color: z.string().optional(),
        icon: z.string().optional(),
        parentId: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertValidParent(ctx.prisma, ctx.session.user.id, null, input.parentId);
      return ctx.prisma.category.create({
        data: { ...input, userId: ctx.session.user.id },
      });
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        name: z.string().min(1).optional(),
        section: z.nativeEnum(ExpenseSection).optional(),
        color: z.string().nullable().optional(),
        icon: z.string().nullable().optional(),
        parentId: z.string().nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const owned = await ctx.prisma.category.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!owned) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Categoria não encontrada." });
      }
      await assertValidParent(ctx.prisma, ctx.session.user.id, input.id, input.parentId);
      const { id, ...data } = input;
      return ctx.prisma.category.update({ where: { id }, data });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const owned = await ctx.prisma.category.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!owned) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Categoria não encontrada." });
      }
      // Filhas viram raiz (parentId SetNull) e transações perdem a categoria.
      return ctx.prisma.category.delete({ where: { id: input.id } });
    }),
});
