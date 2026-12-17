import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { MotorType } from "@prisma/client";
import { decimalToCents } from "../../lib/ledger/cumulativeBalance";
import { projectOccurrences, upcomingDebits } from "../../lib/ledger/recurring";

export const recurringChargeRouter = createTRPCRouter({
  getAll: protectedProcedure
    
    .query(async ({ ctx, input }) => {
      return ctx.prisma.recurringCharge.findMany({
        where: { userId: ctx.session.user.id },
        orderBy: { nextChargeAt: "asc" },
      });
    }),

  create: protectedProcedure
    .input(
      z.object({
        description: z.string().min(1),
        amount: z.number().positive(),
        dayOfMonth: z.number().min(1).max(31),
        isInstallment: z.boolean().default(false),
        installmentTotal: z.number().optional(),
        startsAt: z.date(),
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Próxima ocorrência com clamp (dia 31 em mês curto não transborda).
      const [first] = projectOccurrences(
        {
          id: "",
          description: input.description,
          amountCents: 0,
          dayOfMonth: input.dayOfMonth,
          active: true,
          startsAt: input.startsAt,
          isInstallment: input.isInstallment,
          installmentIndex: input.isInstallment ? 1 : null,
          installmentTotal: input.installmentTotal ?? null,
        },
        new Date(),
        1,
      );
      const nextChargeAt = first ? new Date(`${first}T12:00:00Z`) : null;

      return ctx.prisma.recurringCharge.create({
        data: {
          userId: ctx.session.user.id,
          motor: MotorType.CARTAO_TIA,
          description: input.description,
          amount: input.amount,
          dayOfMonth: input.dayOfMonth,
          isInstallment: input.isInstallment,
          installmentTotal: input.installmentTotal,
          installmentIndex: input.isInstallment ? 1 : null,
          startsAt: input.startsAt,
          nextChargeAt,
          notes: input.notes,
        },
      });
    }),

  /** Débitos automáticos projetados na janela (issue #6). */
  upcoming: protectedProcedure
    .input(
      z
        .object({
          windowDays: z.number().int().min(1).max(90).default(30),
          alertDays: z.number().int().min(0).max(90).default(3),
        })
        .default({ windowDays: 30, alertDays: 3 }),
    )
    .query(async ({ ctx, input }) => {
      const charges = await ctx.prisma.recurringCharge.findMany({
        where: { userId: ctx.session.user.id, active: true },
      });
      const debits = upcomingDebits(
        charges.map((charge) => ({
          ...charge,
          amountCents: decimalToCents(charge.amount),
        })),
        new Date(),
        input.windowDays,
        input.alertDays,
      );
      return {
        windowDays: input.windowDays,
        alertDays: input.alertDays,
        totalCents: debits.reduce((sum, debit) => sum + debit.amountCents, 0),
        debits,
      };
    }),

  toggleActive: protectedProcedure
    .input(z.object({ id: z.string(), active: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      // 🔒 Security Gate
      const charge = await ctx.prisma.recurringCharge.findUnique({ where: { id: input.id } });
      if (!charge || charge.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: recorrência não encontrada ou não pertence ao usuário.");
      }
      return ctx.prisma.recurringCharge.update({
        where: { id: input.id },
        data: { active: input.active },
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string(),  }))
    .mutation(async ({ ctx, input }) => {
      // 🔒 Security Gate
      const charge = await ctx.prisma.recurringCharge.findUnique({ where: { id: input.id } });
      if (!charge || charge.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: recorrência não encontrada ou não pertence ao usuário.");
      }
      return ctx.prisma.recurringCharge.delete({
        where: { id: input.id },
      });
    }),

  updateInstallment: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        newCurrentIndex: z.number().min(1),
        newTotal: z.number().min(1).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const charge = await ctx.prisma.recurringCharge.findUnique({ where: { id: input.id } });
      if (!charge || charge.userId !== ctx.session.user.id) {
        throw new Error("Acesso negado: lançamento não encontrado ou não pertence ao usuário.");
      }

      const total = input.newTotal ?? charge.installmentTotal ?? input.newCurrentIndex;
      const isFinished = input.newCurrentIndex >= total;

      return ctx.prisma.recurringCharge.update({
        where: { id: input.id },
        data: {
          installmentIndex: input.newCurrentIndex,
          installmentTotal: total,
          active: !isFinished, // Pausa se já quitou todas
        },
      });
    }),
});
