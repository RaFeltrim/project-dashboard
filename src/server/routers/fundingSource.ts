import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { FundingSourceType } from "@prisma/client";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { sortByNextDue } from "../../lib/ledger/dueDates";

const dayOfMonth = z.number().int().min(1).max(31).nullable().optional();

const fundingSourceInput = z.object({
  name: z.string().min(1),
  type: z.nativeEnum(FundingSourceType).optional(),
  provider: z.string().optional(),
  lastFour: z.string().max(4).optional(),
  holderName: z.string().min(1).nullable().optional(),
  closingDay: dayOfMonth,
  dueDay: dayOfMonth,
  purpose: z.string().optional(),
  color: z.string().optional(),
  icon: z.string().optional(),
  notes: z.string().optional(),
});

export const fundingSourceRouter = createTRPCRouter({
  getAll: protectedProcedure.query(async ({ ctx }) => {
    return ctx.prisma.fundingSource.findMany({
      where: { userId: ctx.session.user.id },
      orderBy: { name: "asc" },
    });
  }),

  create: protectedProcedure
    .input(fundingSourceInput)
    .mutation(async ({ ctx, input }) => {
      return ctx.prisma.fundingSource.create({
        data: { ...input, userId: ctx.session.user.id },
      });
    }),

  update: protectedProcedure
    .input(fundingSourceInput.partial().extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const existing = await ctx.prisma.fundingSource.findFirst({
        where: { id, userId: ctx.session.user.id },
      });
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      return ctx.prisma.fundingSource.update({ where: { id }, data });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.prisma.fundingSource.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
      });
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      return ctx.prisma.fundingSource.delete({ where: { id: input.id } });
    }),

  /** Próximos fechamentos/vencimentos das contas ativas, mais perto primeiro. */
  upcomingDues: protectedProcedure
    .input(z.object({ withinDays: z.number().int().min(0).max(366).optional() }).optional())
    .query(async ({ ctx, input }) => {
      const sources = await ctx.prisma.fundingSource.findMany({
        where: {
          userId: ctx.session.user.id,
          active: true,
          OR: [{ dueDay: { not: null } }, { closingDay: { not: null } }],
        },
      });
      const sorted = sortByNextDue(sources);
      if (input?.withinDays === undefined) return sorted;
      return sorted.filter(
        (s) =>
          (s.dueInfo.daysToDue !== null && s.dueInfo.daysToDue <= input.withinDays!) ||
          (s.dueInfo.daysToClosing !== null && s.dueInfo.daysToClosing <= input.withinDays!),
      );
    }),
});
