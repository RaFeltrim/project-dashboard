import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import {
  cumulativeBalance,
  decimalToCents,
  type AllocationEntry,
  type SettlementEntry,
} from "../../lib/ledger/cumulativeBalance";

const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês deve estar no formato YYYY-MM");

function monthOf(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const settlementRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          stakeholderId: z.string().optional(),
          month: monthSchema.optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const settlements = await ctx.prisma.settlement.findMany({
        where: {
          userId,
          ...(input?.stakeholderId
            ? {
                OR: [
                  { fromStakeholderId: input.stakeholderId },
                  { toStakeholderId: input.stakeholderId },
                ],
              }
            : {}),
        },
        include: {
          fromStakeholder: { select: { id: true, name: true } },
          toStakeholder: { select: { id: true, name: true } },
        },
        orderBy: { settledAt: "desc" },
      });
      return input?.month
        ? settlements.filter((s) => monthOf(s.settledAt) === input.month)
        : settlements;
    }),

  create: protectedProcedure
    .input(
      z
        .object({
          fromStakeholderId: z.string().min(1),
          toStakeholderId: z.string().min(1),
          invoiceId: z.string().optional(),
          amount: z.number().positive(),
          method: z
            .enum(["PIX", "BOLETO", "OFFSET", "REFUND_CREDIT"])
            .default("PIX"),
          settledAt: z.date(),
          note: z.string().max(500).optional(),
        })
        .refine((data) => data.fromStakeholderId !== data.toStakeholderId, {
          message: "Origem e destino do acerto devem ser diferentes.",
        }),
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const stakeholders = await ctx.prisma.stakeholder.findMany({
        where: {
          userId,
          id: { in: [input.fromStakeholderId, input.toStakeholderId] },
        },
        select: { id: true },
      });
      if (stakeholders.length !== 2) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Stakeholder não encontrado para este usuário.",
        });
      }
      if (input.invoiceId) {
        const invoice = await ctx.prisma.invoice.findFirst({
          where: { id: input.invoiceId, userId },
          select: { id: true },
        });
        if (!invoice) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Fatura não encontrada." });
        }
      }
      return ctx.prisma.settlement.create({
        data: { userId, ...input },
      });
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const existing = await ctx.prisma.settlement.findFirst({
        where: { id: input.id, userId },
        select: { id: true },
      });
      if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
      return ctx.prisma.settlement.delete({ where: { id: input.id } });
    }),

  /**
   * Saldo cumulativo por stakeholder no mês (YYYY-MM).
   * Positivo = stakeholder deve ao usuário; negativo = crédito dele.
   */
  balances: protectedProcedure
    .input(z.object({ month: monthSchema }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const [stakeholders, allocations, settlements] = await Promise.all([
        ctx.prisma.stakeholder.findMany({
          where: { userId, active: true },
          select: { id: true, name: true, color: true },
          orderBy: { name: "asc" },
        }),
        ctx.prisma.transactionAllocation.findMany({
          where: { transaction: { userId } },
          select: {
            stakeholderId: true,
            amount: true,
            transaction: { select: { occurredAt: true, billingPeriod: true } },
          },
        }),
        ctx.prisma.settlement.findMany({
          where: { userId },
          select: {
            fromStakeholderId: true,
            toStakeholderId: true,
            amount: true,
            settledAt: true,
          },
        }),
      ]);

      const allocationEntries: AllocationEntry[] = allocations.map((a) => ({
        stakeholderId: a.stakeholderId,
        month: a.transaction.billingPeriod ?? monthOf(a.transaction.occurredAt),
        amountCents: decimalToCents(a.amount),
      }));
      const settlementEntries: SettlementEntry[] = settlements.map((s) => ({
        fromStakeholderId: s.fromStakeholderId,
        toStakeholderId: s.toStakeholderId,
        month: monthOf(s.settledAt),
        amountCents: decimalToCents(s.amount),
      }));

      return stakeholders.map((stakeholder) => ({
        stakeholder,
        ...cumulativeBalance(
          stakeholder.id,
          input.month,
          allocationEntries,
          settlementEntries,
        ),
      }));
    }),
});
