import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { aggregateByTag, slugifyTag } from "../../lib/ledger/tags";

const tagInput = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().trim().max(32).optional(),
});

export const tagRouter = createTRPCRouter({
  getAll: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.tag.findMany({
      where: { userId: ctx.session.user.id },
      orderBy: { name: "asc" },
      include: { _count: { select: { transactions: true } } },
    });
  }),

  create: protectedProcedure.input(tagInput).mutation(async ({ ctx, input }) => {
    const slug = slugifyTag(input.name);
    if (!slug) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Nome de tag inválido." });
    }
    const existing = await ctx.prisma.tag.findUnique({
      where: { userId_slug: { userId: ctx.session.user.id, slug } },
    });
    if (existing) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Já existe a tag "${existing.name}".`,
      });
    }
    return ctx.prisma.tag.create({
      data: { name: input.name, slug, color: input.color, userId: ctx.session.user.id },
    });
  }),

  update: protectedProcedure
    .input(tagInput.extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const slug = slugifyTag(input.name);
      if (!slug) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Nome de tag inválido." });
      }
      const owned = await ctx.prisma.tag.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
      });
      if (!owned) throw new TRPCError({ code: "NOT_FOUND", message: "Tag não encontrada." });
      const clash = await ctx.prisma.tag.findUnique({
        where: { userId_slug: { userId: ctx.session.user.id, slug } },
      });
      if (clash && clash.id !== input.id) {
        throw new TRPCError({ code: "CONFLICT", message: `Já existe a tag "${clash.name}".` });
      }
      return ctx.prisma.tag.update({
        where: { id: input.id },
        data: { name: input.name, slug, color: input.color },
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const owned = await ctx.prisma.tag.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
      });
      if (!owned) throw new TRPCError({ code: "NOT_FOUND", message: "Tag não encontrada." });
      return ctx.prisma.tag.delete({ where: { id: input.id } });
    }),

  assign: protectedProcedure
    .input(z.object({ transactionId: z.string(), tagId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const [transaction, tag] = await Promise.all([
        ctx.prisma.transaction.findFirst({
          where: { id: input.transactionId, userId: ctx.session.user.id },
          select: { id: true },
        }),
        ctx.prisma.tag.findFirst({
          where: { id: input.tagId, userId: ctx.session.user.id },
          select: { id: true },
        }),
      ]);
      if (!transaction || !tag) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Transação ou tag não encontrada." });
      }
      return ctx.prisma.transactionTag.upsert({
        where: {
          transactionId_tagId: { transactionId: input.transactionId, tagId: input.tagId },
        },
        create: { transactionId: input.transactionId, tagId: input.tagId },
        update: {},
      });
    }),

  unassign: protectedProcedure
    .input(z.object({ transactionId: z.string(), tagId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const tag = await ctx.prisma.tag.findFirst({
        where: { id: input.tagId, userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!tag) throw new TRPCError({ code: "NOT_FOUND", message: "Tag não encontrada." });
      await ctx.prisma.transactionTag.deleteMany({
        where: { transactionId: input.transactionId, tagId: input.tagId },
      });
      return { ok: true };
    }),

  /** Totais por tag no período (sem período = tudo). Multi-tag não duplica o total geral. */
  totals: protectedProcedure
    .input(
      z
        .object({
          from: z.coerce.date().optional(),
          to: z.coerce.date().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const [tags, transactions] = await Promise.all([
        ctx.prisma.tag.findMany({ where: { userId }, orderBy: { name: "asc" } }),
        ctx.prisma.transaction.findMany({
          where: {
            userId,
            ...(input?.from || input?.to
              ? {
                  occurredAt: {
                    ...(input.from ? { gte: input.from } : {}),
                    ...(input.to ? { lte: input.to } : {}),
                  },
                }
              : {}),
          },
          select: {
            amount: true,
            tags: { select: { tag: { select: { slug: true } } } },
          },
        }),
      ]);
      const aggregation = aggregateByTag(
        transactions.map((t) => ({
          amountCents: Math.round(Number(t.amount) * 100),
          tagSlugs: t.tags.map((tt) => tt.tag.slug),
        })),
      );
      return {
        tags: tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          slug: tag.slug,
          color: tag.color,
          totalCents: aggregation.perTagCents[tag.slug] ?? 0,
          count: aggregation.countPerTag[tag.slug] ?? 0,
        })),
        grandTotalCents: aggregation.grandTotalCents,
        untaggedTotalCents: aggregation.untaggedTotalCents,
        untaggedCount: aggregation.untaggedCount,
      };
    }),
});
