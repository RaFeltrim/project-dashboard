import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "../trpc";
import { decimalToCents } from "../../lib/ledger/cumulativeBalance";
import {
  buildAgentPrompt,
  deterministicAnalysis,
  isFinanceAgentEnabled,
  monthlyCallLimit,
  parseAgentAnalysis,
  summarizeMonth,
  type MonthSummary,
} from "../../lib/ai/financeAgent";
import {
  AI_PROVIDER_INFO,
  AI_PROVIDERS,
  assertAiProvider,
  callProviderJSON,
  decryptApiKey,
  encryptApiKey,
  maskApiKey,
  testProviderConnection,
} from "../../lib/ai/providers";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/**
 * Agente IA financeiro por usuário (tenant).
 *
 * Segurança/isolamento:
 * - `userId` vem SEMPRE da sessão (ctx.session.user.id), nunca do input.
 *   Nenhum procedimento aceita userId no body (anti-IDOR).
 * - Toda query filtra por esse userId.
 * - Atrás da flag FINANCE_AI_AGENT_ENABLED (desligada por padrão): só
 *   ativar depois do merge da frente P0 de segurança (cron/tenant/IDOR).
 *   Ver docs/AGENTE-IA-FINANCEIRO.md.
 * - Ao Gemini vão só agregados do mês (sem descrições/nomes/ids).
 * - Custo: reaproveita GEMINI_API_KEY/GEMINI_MODEL já existentes, com
 *   teto de chamadas por usuário/mês; sem chave/erro/teto => análise
 *   determinística local, custo zero.
 */
function assertEnabled() {
  if (!isFinanceAgentEnabled()) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Agente IA desligado (FINANCE_AI_AGENT_ENABLED). Ative só após a frente de segurança.",
    });
  }
}

async function loadSummary(
  ctx: { prisma: typeof import("../../lib/prisma").prisma },
  userId: string,
  month: number,
  year: number,
): Promise<MonthSummary> {
  const from = new Date(year, month, 1);
  const to = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const daysInMonth = to.getDate();
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === year && now.getMonth() === month;
  const isPastMonth = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth());
  const daysElapsed = isCurrentMonth ? now.getDate() : isPastMonth ? daysInMonth : 1;

  const [limit, transactions] = await Promise.all([
    ctx.prisma.monthlySpendingLimit.findUnique({ where: { userId } }),
    ctx.prisma.transaction.findMany({
      where: { userId, occurredAt: { gte: from, lte: to } },
      select: { amount: true, category: { select: { name: true } } },
    }),
  ]);

  return summarizeMonth({
    monthLabel: `${MONTHS[month]}/${year}`,
    transactions: transactions.map((t) => ({
      amountCents: decimalToCents(t.amount),
      categoryName: t.category?.name ?? null,
    })),
    limitCents: limit ? decimalToCents(limit.monthlyLimit) : null,
    alertThresholdPct: limit?.alertThresholdPct ?? 80,
    daysElapsed,
    daysInMonth,
  });
}

export const financeAgentRouter = createTRPCRouter({
  /** Estado da feature + limite/uso do usuário da sessão (sem dados de terceiros). */
  status: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id;
    const enabled = isFinanceAgentEnabled();
    const now = new Date();
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const [limit, usage, keys] = enabled
      ? await Promise.all([
          ctx.prisma.monthlySpendingLimit.findUnique({ where: { userId } }),
          ctx.prisma.aiAgentUsage.findUnique({
            where: { userId_monthKey: { userId, monthKey } },
          }),
          ctx.prisma.aiProviderKey.findMany({
            where: { userId },
            select: { provider: true, keyLast4: true },
          }),
        ])
      : [null, null, []];
    return {
      enabled,
      providers: AI_PROVIDERS.map((id) => {
        const saved = keys.find((k) => k.provider === id);
        return {
          id,
          label: AI_PROVIDER_INFO[id].label,
          costNotice: AI_PROVIDER_INFO[id].costNotice,
          hasKey: Boolean(saved),
          maskedKey: saved ? `••••${saved.keyLast4}` : null,
        };
      }),
      monthlyLimit: limit ? Number(limit.monthlyLimit) : null,
      alertThresholdPct: limit?.alertThresholdPct ?? 80,
      callsUsedThisMonth: usage?.calls ?? 0,
      callsLimitPerMonth: monthlyCallLimit(),
    };
  }),

  /** Salva a chave do próprio usuário (cifrada; nunca retornada). */
  saveKey: protectedProcedure
    .input(
      z.object({
        provider: z.enum(AI_PROVIDERS),
        apiKey: z.string().trim().min(8).max(512),
        costAcknowledged: z.literal(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertEnabled();
      const userId = ctx.session.user.id;
      const provider = assertAiProvider(input.provider);
      const encryptedKey = encryptApiKey(input.apiKey);
      const saved = await ctx.prisma.aiProviderKey.upsert({
        where: { userId_provider: { userId, provider } },
        create: { userId, provider, encryptedKey, keyLast4: input.apiKey.slice(-4) },
        update: { encryptedKey, keyLast4: input.apiKey.slice(-4) },
        select: { provider: true, keyLast4: true },
      });
      return { provider: saved.provider, maskedKey: maskApiKey(input.apiKey) };
    }),

  removeKey: protectedProcedure
    .input(z.object({ provider: z.enum(AI_PROVIDERS) }))
    .mutation(async ({ ctx, input }) => {
      assertEnabled();
      await ctx.prisma.aiProviderKey.deleteMany({
        where: { userId: ctx.session.user.id, provider: input.provider },
      });
      return { removed: true };
    }),

  /** Testa a chave salva do próprio usuário (chamada mínima ao provedor). */
  testConnection: protectedProcedure
    .input(z.object({ provider: z.enum(AI_PROVIDERS) }))
    .mutation(async ({ ctx, input }) => {
      assertEnabled();
      const record = await ctx.prisma.aiProviderKey.findUnique({
        where: { userId_provider: { userId: ctx.session.user.id, provider: input.provider } },
      });
      if (!record) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Insira sua chave de API primeiro." });
      }
      try {
        const ok = await testProviderConnection({
          provider: input.provider,
          apiKey: decryptApiKey(record.encryptedKey),
        });
        return { ok };
      } catch {
        return { ok: false };
      }
    }),

  /** Configura o limite mensal do próprio usuário (upsert por userId da sessão). */
  setLimit: protectedProcedure
    .input(
      z.object({
        monthlyLimit: z.number().positive().max(10_000_000),
        alertThresholdPct: z.number().int().min(1).max(100).default(80),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertEnabled();
      const userId = ctx.session.user.id;
      const saved = await ctx.prisma.monthlySpendingLimit.upsert({
        where: { userId },
        create: { userId, monthlyLimit: input.monthlyLimit, alertThresholdPct: input.alertThresholdPct },
        update: { monthlyLimit: input.monthlyLimit, alertThresholdPct: input.alertThresholdPct },
      });
      return {
        monthlyLimit: Number(saved.monthlyLimit),
        alertThresholdPct: saved.alertThresholdPct,
      };
    }),

  /** Resumo do mês vs limite (determinístico, sem custo de API). */
  summary: protectedProcedure
    .input(z.object({ month: z.number().int().min(0).max(11), year: z.number().int().min(2000).max(2100) }))
    .query(async ({ ctx, input }) => {
      assertEnabled();
      return loadSummary(ctx, ctx.session.user.id, input.month, input.year);
    }),

  /**
   * Análise do mês: Gemini (agregados) com teto mensal por usuário;
   * qualquer falha/sem chave/teto cai para a análise local.
   */
  analyze: protectedProcedure
    .input(
      z.object({
        month: z.number().int().min(0).max(11),
        year: z.number().int().min(2000).max(2100),
        provider: z.enum(AI_PROVIDERS).default("gemini"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertEnabled();
      const userId = ctx.session.user.id;
      const summary = await loadSummary(ctx, userId, input.month, input.year);
      const fallback = deterministicAnalysis(summary);

      // Fail-closed: só a chave do próprio usuário (sessão) é usada.
      const keyRecord = await ctx.prisma.aiProviderKey.findUnique({
        where: { userId_provider: { userId, provider: input.provider } },
      });
      if (!keyRecord) {
        return {
          summary,
          analysis: fallback,
          quotaExceeded: false,
          geminiSkipped: "no-key" as const,
          needsKey: true,
          provider: input.provider,
        };
      }

      // Teto de custo por usuário no mês corrente (não no mês analisado,
      // para não dar bypass variando o mês da análise).
      const now = new Date();
      const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const cap = monthlyCallLimit();
      const reserved = await ctx.prisma.$transaction(async (tx) => {
        const usage = await tx.aiAgentUsage.findUnique({
          where: { userId_monthKey: { userId, monthKey } },
        });
        if ((usage?.calls ?? 0) >= cap) return false;
        await tx.aiAgentUsage.upsert({
          where: { userId_monthKey: { userId, monthKey } },
          create: { userId, monthKey, calls: 1 },
          update: { calls: { increment: 1 } },
        });
        return true;
      });
      if (!reserved) {
        return { summary, analysis: fallback, quotaExceeded: true, geminiSkipped: null, needsKey: false, provider: input.provider };
      }

      try {
        const prompt = buildAgentPrompt(summary);
        const raw = await callProviderJSON({
          provider: input.provider,
          apiKey: decryptApiKey(keyRecord.encryptedKey),
          system: prompt.system,
          user: prompt.user,
        });
        const analysis = parseAgentAnalysis(raw, input.provider);
        return { summary, analysis: analysis ?? fallback, quotaExceeded: false, geminiSkipped: null, needsKey: false, provider: input.provider };
      } catch {
        // Provedor fora do ar/quota: usuário ainda recebe a análise local.
        return { summary, analysis: fallback, quotaExceeded: false, geminiSkipped: null, needsKey: false, provider: input.provider };
      }
    }),
});
