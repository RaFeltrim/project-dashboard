import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { MotorType, Prisma } from "@prisma/client";
import { buildInstallmentTransactions, buildTransactionListQuery } from "../../lib/ledger/installments";

export const transactionRouter = createTRPCRouter({
  getAll: protectedProcedure
    .input(z.object({ 
      take: z.number().min(1).max(100).optional().default(20),
      cursor: z.string().optional(),
      motor: z.nativeEnum(MotorType).optional(),
      search: z.string().optional(),
      sortBy: z.enum(["date", "description", "amount", "motor"]).optional().default("date"),
      sortOrder: z.enum(["asc", "desc"]).optional().default("desc")
    }))
    .query(async ({ ctx, input }) => {
      const myId = ctx.session.user.id;
      // TODO [TECH DEBT]: O filtro `section: "CASA"` não está escopado por userId.
      // Isso significa que transações CASA criadas por qualquer usuário serão visíveis
      // para todos. O risco é baixo no MVP (apenas Rafael cria transações CASA via UI),
      // mas a solução definitiva é adicionar `isShared: Boolean` no schema Transaction
      // e filtrar por `{ isShared: true }` em vez de usar `section` como proxy.
      const { where, orderBy } = buildTransactionListQuery(input, myId) as {
        where: Prisma.TransactionWhereInput;
        orderBy: Prisma.TransactionOrderByWithRelationInput;
      };

      const items = await ctx.prisma.transaction.findMany({
        where,
        orderBy,
        take: input.take + 1,
        cursor: input.cursor ? { id: input.cursor } : undefined,
        include: {
          category: true,
          fundingSource: true,
        }
      });

      let nextCursor: typeof input.cursor = undefined;
      if (items.length > input.take) {
        const nextItem = items.pop();
        nextCursor = nextItem!.id;
      }

      return {
        items,
        nextCursor,
      };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // 🔒 Security Gate: verificar propriedade antes de deletar
      const tx = await ctx.prisma.transaction.findUnique({ where: { id: input.id } });
      const myId = ctx.session.user.id;
      
      // Permitir deletar se for o dono OU se for da CASA (pois é compartilhado)
      if (!tx || (tx.userId !== myId && tx.section !== "CASA")) {
        throw new Error("Acesso negado: transação não encontrada ou não pertence ao usuário.");
      }
      return ctx.prisma.transaction.delete({
        where: { id: input.id },
      });
    }),

  createInstallments: protectedProcedure
    .input(z.object({
      description: z.string(),
      amount: z.number(),
      installments: z.number().min(1).max(72),
      startMonth: z.number(), // 0-11
      startYear: z.number(),
      dayOfMonth: z.number(),
      motor: z.nativeEnum(MotorType).default("CARTAO_TIA")
    }))
    .mutation(async ({ ctx, input }) => {
      const txs = buildInstallmentTransactions(input, ctx.session.user.id);

      await ctx.prisma.transaction.createMany({
        data: txs
      });
      return { success: true, count: txs.length };
    }),
});
