import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { PixKeyType } from "@prisma/client";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { decimalToCents } from "../../lib/ledger/cumulativeBalance";
import {
  currentBillingPeriod,
  isValidBillingPeriod,
  splitEqualCentsBalanced,
  summarizeShares,
} from "../../lib/household";
import {
  buildDebtNotifications,
  buildMonthlyChecklist,
  canRegisterSharePayment,
  previousBillingPeriod,
} from "../../lib/notifications";
import {
  decryptPixKey,
  encryptPixKey,
  isPixCryptoConfigured,
  maskPixKey,
} from "../../lib/pixCrypto";

/**
 * Household (casa compartilhada) + chave Pix por banco.
 *
 * Isolamento:
 * - userId SEMPRE da sessão; nenhum input aceita userId do dono.
 * - Conta da casa só é visível/editável por membros do household.
 * - Cada um marca a própria parte; o DONO também registra a do outro
 *   membro (com trilha paidRecordedById). Não-membro nunca.
 * - Dados pessoais (transações etc.) NÃO são abertos pelo household.
 * - Pix: listagem só mascarada; reveal só para dono ou co-membro do
 *   mesmo household (para pagar a parte dele). Nunca logar a chave.
 */

type Ctx = {
  prisma: typeof import("../../lib/prisma").prisma;
  session: { user: { id: string } };
};

async function requireMembership(ctx: Ctx, householdId: string) {
  const member = await ctx.prisma.householdMember.findUnique({
    where: { householdId_userId: { householdId, userId: ctx.session.user.id } },
  });
  if (!member) throw new TRPCError({ code: "FORBIDDEN", message: "Você não é membro desta casa." });
  return member;
}

async function myMembership(ctx: Ctx) {
  return ctx.prisma.householdMember.findFirst({
    where: { userId: ctx.session.user.id },
    orderBy: { createdAt: "asc" },
    include: {
      household: {
        include: {
          members: {
            orderBy: { createdAt: "asc" },
            include: { user: { select: { id: true, name: true } } },
          },
        },
      },
    },
  });
}

const billingPeriod = z
  .string()
  .refine(isValidBillingPeriod, "billingPeriod deve ser YYYY-MM");

export const householdRouter = createTRPCRouter({
  /** Minha casa + membros (só nomes). null se ainda não tenho casa. */
  myHousehold: protectedProcedure.query(async ({ ctx }) => {
    const membership = await myMembership(ctx);
    if (!membership) return null;
    return {
      id: membership.household.id,
      name: membership.household.name,
      myRole: membership.role,
      members: membership.household.members.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        role: m.role,
        isMe: m.user.id === ctx.session.user.id,
      })),
      pixCryptoConfigured: isPixCryptoConfigured(),
    };
  }),

  createHousehold: protectedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(80) }))
    .mutation(async ({ ctx, input }) => {
      const existing = await myMembership(ctx);
      if (existing) {
        throw new TRPCError({ code: "CONFLICT", message: "Você já faz parte de uma casa." });
      }
      const household = await ctx.prisma.household.create({
        data: {
          name: input.name,
          members: { create: { userId: ctx.session.user.id, role: "OWNER" } },
        },
      });
      return { id: household.id, name: household.name };
    }),

  /** Só o OWNER adiciona; o usuário já precisa existir (seed/login próprio). */
  addMemberByEmail: protectedProcedure
    .input(z.object({ householdId: z.string(), email: z.string().email() }))
    .mutation(async ({ ctx, input }) => {
      const me = await requireMembership(ctx, input.householdId);
      if (me.role !== "OWNER") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Só o dono da casa adiciona membros." });
      }
      const user = await ctx.prisma.user.findUnique({
        where: { email: input.email.trim().toLowerCase() },
        select: { id: true, name: true },
      });
      if (!user) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Usuário não existe ainda. Crie o login dele antes (seed).",
        });
      }
      const member = await ctx.prisma.householdMember.upsert({
        where: { householdId_userId: { householdId: input.householdId, userId: user.id } },
        create: { householdId: input.householdId, userId: user.id, role: "MEMBER" },
        update: {},
      });
      return { userId: user.id, name: user.name, role: member.role };
    }),

  /** Dashboard do mês: total da casa, pago, pendente e minha parte. */
  monthDashboard: protectedProcedure
    .input(z.object({ householdId: z.string(), billingPeriod: billingPeriod.optional() }))
    .query(async ({ ctx, input }) => {
      await requireMembership(ctx, input.householdId);
      const period = input.billingPeriod ?? currentBillingPeriod();
      const bills = await ctx.prisma.householdBill.findMany({
        where: { householdId: input.householdId, billingPeriod: period },
        orderBy: { dueDate: "asc" },
        include: {
          shares: {
            orderBy: { createdAt: "asc" },
            include: {
              user: { select: { id: true, name: true } },
              paidFromFundingSource: { select: { id: true, name: true } },
              paidRecordedBy: { select: { id: true, name: true } },
            },
          },
        },
      });
      const mapped = bills.map((bill) => {
        const shares = bill.shares.map((s) => ({
          id: s.id,
          userId: s.user.id,
          name: s.user.name,
          isMe: s.user.id === ctx.session.user.id,
          amountDueCents: decimalToCents(s.amountDue),
          amountPaidCents: s.amountPaid ? decimalToCents(s.amountPaid) : null,
          paidAt: s.paidAt,
          paidFromBankName: s.paidFromFundingSource?.name ?? null,
          paidRecordedByName: s.paidRecordedBy?.name ?? null,
          paidRecordedByMe: s.paidRecordedBy?.id === ctx.session.user.id,
        }));
        return {
          id: bill.id,
          title: bill.title,
          dueDate: bill.dueDate,
          notes: bill.notes,
          totalCents: decimalToCents(bill.totalAmount),
          summary: summarizeShares(shares),
          shares,
        };
      });
      const allShares = mapped.flatMap((b) => b.shares);
      const myShares = allShares.filter((s) => s.isMe);
      return {
        billingPeriod: period,
        bills: mapped,
        totals: summarizeShares(allShares),
        myTotals: summarizeShares(myShares),
      };
    }),

  /** Nova conta da casa, rateada igual entre os membros (ou subconjunto). */
  createBill: protectedProcedure
    .input(
      z.object({
        householdId: z.string(),
        title: z.string().trim().min(1).max(120),
        totalAmount: z.number().positive().max(10_000_000),
        dueDate: z.coerce.date(),
        billingPeriod: billingPeriod.optional(),
        notes: z.string().max(500).optional(),
        memberUserIds: z.array(z.string()).min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireMembership(ctx, input.householdId);
      const members = await ctx.prisma.householdMember.findMany({
        where: { householdId: input.householdId },
        orderBy: { createdAt: "asc" },
        select: { userId: true },
      });
      const memberIds = members.map((m) => m.userId);
      const shareUserIds = input.memberUserIds
        ? [...new Set(input.memberUserIds)]
        : memberIds;
      if (shareUserIds.some((id) => !memberIds.includes(id))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Rateio inclui quem não é da casa." });
      }
      const totalCents = Math.round(input.totalAmount * 100);
      // Competência é o mês da conta, NÃO o mês do vencimento (conta de
      // novembro vence dia 5 de dezembro e continua sendo de novembro).
      // Default: mês corrente; a tela envia a competência escolhida.
      const period = input.billingPeriod ?? currentBillingPeriod();
      // Centavo ímpar alterna para quem acumulou menos no mês:
      // metades do conjunto diferem no máximo R$ 0,01.
      const existingShares = await ctx.prisma.householdBillShare.findMany({
        where: {
          userId: { in: shareUserIds },
          bill: { householdId: input.householdId, billingPeriod: period },
        },
        select: { userId: true, amountDue: true },
      });
      const existingTotals = shareUserIds.map((id) =>
        existingShares
          .filter((sh) => sh.userId === id)
          .reduce((acc, sh) => acc + decimalToCents(sh.amountDue), 0),
      );
      const parts = splitEqualCentsBalanced(totalCents, existingTotals);
      const bill = await ctx.prisma.householdBill.create({
        data: {
          householdId: input.householdId,
          createdById: ctx.session.user.id,
          title: input.title,
          totalAmount: totalCents / 100,
          dueDate: input.dueDate,
          billingPeriod: period,
          notes: input.notes,
          shares: {
            create: shareUserIds.map((userId, i) => ({
              userId,
              amountDue: parts[i] / 100,
            })),
          },
        },
      });
      return { id: bill.id };
    }),

  deleteBill: protectedProcedure
    .input(z.object({ billId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const bill = await ctx.prisma.householdBill.findUnique({ where: { id: input.billId } });
      if (!bill) throw new TRPCError({ code: "NOT_FOUND" });
      const me = await requireMembership(ctx, bill.householdId);
      if (bill.createdById !== ctx.session.user.id && me.role !== "OWNER") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Só quem criou ou o dono apaga a conta." });
      }
      await ctx.prisma.householdBill.delete({ where: { id: bill.id } });
      return { ok: true };
    }),

  /** Marco só a MINHA parte como paga, informando meu banco de origem. */
  markMySharePaid: protectedProcedure
    .input(
      z.object({
        shareId: z.string(),
        fundingSourceId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const share = await ctx.prisma.householdBillShare.findUnique({
        where: { id: input.shareId },
      });
      if (!share || share.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Você só marca a sua parte." });
      }
      if (input.fundingSourceId) {
        const source = await ctx.prisma.fundingSource.findFirst({
          where: { id: input.fundingSourceId, userId: ctx.session.user.id },
          select: { id: true },
        });
        if (!source) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Banco de origem não é seu." });
        }
      }
      const updated = await ctx.prisma.householdBillShare.update({
        where: { id: share.id },
        data: {
          amountPaid: share.amountDue,
          paidAt: new Date(),
          paidFromFundingSourceId: input.fundingSourceId ?? null,
          paidRecordedById: ctx.session.user.id,
        },
      });
      return { id: updated.id, paidAt: updated.paidAt };
    }),

  unmarkMySharePaid: protectedProcedure
    .input(z.object({ shareId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const share = await ctx.prisma.householdBillShare.findUnique({
        where: { id: input.shareId },
      });
      if (!share || share.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Você só desmarca a sua parte." });
      }
      await ctx.prisma.householdBillShare.update({
        where: { id: share.id },
        data: {
          amountPaid: null,
          paidAt: null,
          paidFromFundingSourceId: null,
          paidRecordedById: null,
        },
      });
      return { ok: true };
    }),

  /**
   * Notificações derivadas (sem tabela): dívida da casa para quem deve e
   * lembrete mensal de checklist para o dono. Somem quando resolvidas.
   */
  notifications: protectedProcedure.query(async ({ ctx }) => {
    const membership = await myMembership(ctx);
    if (!membership) return { debt: [], checklist: null, count: 0 };
    const household = membership.household;
    const owner = household.members.find((m) => m.role === "OWNER");
    const isOwner = membership.role === "OWNER";

    const myPending = await ctx.prisma.householdBillShare.findMany({
      where: {
        userId: ctx.session.user.id,
        paidAt: null,
        bill: { householdId: household.id },
      },
      select: {
        amountDue: true,
        amountPaid: true,
        bill: { select: { billingPeriod: true } },
      },
    });
    const debt = isOwner
      ? []
      : buildDebtNotifications(
          myPending.map((sh) => ({
            billingPeriod: sh.bill.billingPeriod,
            amountDueCents: decimalToCents(sh.amountDue),
            amountPaidCents: sh.amountPaid ? decimalToCents(sh.amountPaid) : null,
          })),
          owner?.user.name ?? null,
        );

    let checklist = null;
    if (isOwner) {
      const period = currentBillingPeriod();
      const [currentBills, previousBills] = await Promise.all([
        ctx.prisma.householdBill.findMany({
          where: { householdId: household.id, billingPeriod: period },
          select: { title: true, totalAmount: true, billingPeriod: true },
        }),
        ctx.prisma.householdBill.findMany({
          where: { householdId: household.id, billingPeriod: previousBillingPeriod(period) },
          select: { title: true, totalAmount: true, billingPeriod: true },
        }),
      ]);
      const built = buildMonthlyChecklist(
        period,
        currentBills.map((b) => ({
          title: b.title,
          totalCents: decimalToCents(b.totalAmount),
          billingPeriod: b.billingPeriod,
        })),
        previousBills.map((b) => ({
          title: b.title,
          totalCents: decimalToCents(b.totalAmount),
          billingPeriod: b.billingPeriod,
        })),
      );
      checklist = built.complete ? null : built;
    }
    return { debt, checklist, count: debt.length + (checklist ? 1 : 0) };
  }),

  /** Dono registra o pagamento da parte de outro membro (ex.: Pix já feito). */
  markSharePaidByOwner: protectedProcedure
    .input(z.object({ shareId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const share = await ctx.prisma.householdBillShare.findUnique({
        where: { id: input.shareId },
        include: { bill: { select: { householdId: true } } },
      });
      if (!share) throw new TRPCError({ code: "NOT_FOUND" });
      const me = await requireMembership(ctx, share.bill.householdId);
      if (
        !canRegisterSharePayment({
          actorId: ctx.session.user.id,
          actorRole: me.role,
          shareUserId: share.userId,
        }) ||
        share.userId === ctx.session.user.id
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Só o dono da casa registra o pagamento de outro membro.",
        });
      }
      const updated = await ctx.prisma.householdBillShare.update({
        where: { id: share.id },
        data: {
          amountPaid: share.amountDue,
          paidAt: new Date(),
          paidRecordedById: ctx.session.user.id,
        },
      });
      return { id: updated.id, paidAt: updated.paidAt };
    }),

  /** Dono desfaz um registro que ele fez na parte de outro membro. */
  unmarkSharePaidByOwner: protectedProcedure
    .input(z.object({ shareId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const share = await ctx.prisma.householdBillShare.findUnique({
        where: { id: input.shareId },
        include: { bill: { select: { householdId: true } } },
      });
      if (!share) throw new TRPCError({ code: "NOT_FOUND" });
      const me = await requireMembership(ctx, share.bill.householdId);
      if (me.role !== "OWNER" || share.paidRecordedById !== ctx.session.user.id) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Só o dono desfaz o registro que ele fez.",
        });
      }
      await ctx.prisma.householdBillShare.update({
        where: { id: share.id },
        data: { amountPaid: null, paidAt: null, paidRecordedById: null },
      });
      return { ok: true };
    }),

  // ---- Chave Pix por banco ----

  /** Minhas chaves, só mascaradas, por banco. */
  myPixKeys: protectedProcedure.query(async ({ ctx }) => {
    const keys = await ctx.prisma.pixKey.findMany({
      where: { userId: ctx.session.user.id },
      include: { fundingSource: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    });
    return keys.map((k) => ({
      id: k.id,
      type: k.type,
      maskedValue: k.maskedValue,
      bankId: k.fundingSource.id,
      bankName: k.fundingSource.name,
    }));
  }),

  /** Chaves dos co-membros da minha casa, só mascaradas. */
  householdPixKeys: protectedProcedure.query(async ({ ctx }) => {
    const membership = await myMembership(ctx);
    if (!membership) return [];
    const memberIds = membership.household.members.map((m) => m.user.id);
    const keys = await ctx.prisma.pixKey.findMany({
      where: { userId: { in: memberIds } },
      include: {
        fundingSource: { select: { name: true } },
        user: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return keys.map((k) => ({
      id: k.id,
      type: k.type,
      maskedValue: k.maskedValue,
      bankName: k.fundingSource.name,
      ownerName: k.user.name,
      isMine: k.user.id === ctx.session.user.id,
    }));
  }),

  upsertMyPixKey: protectedProcedure
    .input(
      z.object({
        fundingSourceId: z.string(),
        type: z.nativeEnum(PixKeyType),
        key: z.string().trim().min(3).max(140),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const source = await ctx.prisma.fundingSource.findFirst({
        where: { id: input.fundingSourceId, userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!source) throw new TRPCError({ code: "NOT_FOUND", message: "Banco não encontrado." });
      if (!isPixCryptoConfigured()) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "PIX_ENCRYPTION_KEY não configurada no servidor.",
        });
      }
      const saved = await ctx.prisma.pixKey.upsert({
        where: { fundingSourceId: input.fundingSourceId },
        create: {
          userId: ctx.session.user.id,
          fundingSourceId: input.fundingSourceId,
          type: input.type,
          encryptedValue: encryptPixKey(input.key),
          maskedValue: maskPixKey(input.key),
        },
        update: {
          type: input.type,
          encryptedValue: encryptPixKey(input.key),
          maskedValue: maskPixKey(input.key),
        },
      });
      return { id: saved.id, maskedValue: saved.maskedValue };
    }),

  deleteMyPixKey: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const key = await ctx.prisma.pixKey.findFirst({
        where: { id: input.id, userId: ctx.session.user.id },
        select: { id: true },
      });
      if (!key) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.prisma.pixKey.delete({ where: { id: key.id } });
      return { ok: true };
    }),

  /**
   * Revela a chave pura só para o dono ou co-membro da mesma casa
   * (uso: pagar a parte dele). Nunca logar o retorno.
   */
  revealPixKey: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const key = await ctx.prisma.pixKey.findUnique({
        where: { id: input.id },
        select: { id: true, userId: true, encryptedValue: true },
      });
      if (!key) throw new TRPCError({ code: "NOT_FOUND" });
      if (key.userId !== ctx.session.user.id) {
        const shared = await ctx.prisma.householdMember.findFirst({
          where: {
            userId: ctx.session.user.id,
            household: { members: { some: { userId: key.userId } } },
          },
          select: { id: true },
        });
        if (!shared) throw new TRPCError({ code: "FORBIDDEN" });
      }
      return { key: decryptPixKey(key.encryptedValue) };
    }),
});
