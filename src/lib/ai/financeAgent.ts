/**
 * Agente IA financeiro por usuário (tenant) — lógica pura, sem banco.
 *
 * Isolamento: este módulo só recebe agregados já filtrados por `userId`
 * da sessão no router. Nunca recebe descrições de lançamentos, nomes,
 * e-mails ou ids — o prompt enviado ao Gemini contém apenas totais do
 * mês, limite e top categorias (minimização de dados).
 *
 * Custo: reaproveita a chave/modelo Gemini já usados no projeto
 * (GEMINI_API_KEY / GEMINI_MODEL). Sem chave ou com erro do provedor,
 * cai para a análise determinística local (custo zero). Ver
 * docs/AGENTE-IA-FINANCEIRO.md para preços/limites e ativação.
 */
import { brl } from "../ledger/insight";

/** Feature flag: desligada por padrão; só liga com "true" explícito. */
export function isFinanceAgentEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.FINANCE_AI_AGENT_ENABLED === "true";
}

/**
 * Gate de custo/privacidade do Gemini: mesmo com a feature ligada, a
 * chamada paga/free-tier só acontece com reconhecimento explícito
 * FINANCE_AI_GEMINI_COST_ACK=true (decisão free vs paid tier do Rafael).
 * Sem isso, a análise é 100% local/determinística (custo zero).
 */
export function isGeminiCostAcknowledged(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.FINANCE_AI_GEMINI_COST_ACK === "true";
}

export function isGeminiAllowed(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    isFinanceAgentEnabled(env) &&
    isGeminiCostAcknowledged(env) &&
    Boolean(env.GEMINI_API_KEY)
  );
}

/** Teto de chamadas IA por usuário/mês (controle de custo). Padrão: 20. */
export function monthlyCallLimit(
  env: Record<string, string | undefined> = process.env,
): number {
  const parsed = Number(env.FINANCE_AI_MONTHLY_CALL_LIMIT);
  if (!Number.isInteger(parsed) || parsed < 1) return 20;
  return Math.min(parsed, 500);
}

export interface AgentTransaction {
  /** Sinal do ledger: despesa negativa, receita/estorno positivo. */
  amountCents: number;
  categoryName: string | null;
}

export interface MonthSummary {
  monthLabel: string;
  incomeCents: number;
  expenseCents: number; // positivo
  transactionCount: number;
  topCategories: { name: string; spentCents: number; sharePct: number }[];
  /** Limite mensal configurado pelo usuário (null = não configurado). */
  limitCents: number | null;
  alertThresholdPct: number;
  /** % do limite já usado (null sem limite). */
  limitUsedPct: number | null;
  /** Quanto ainda cabe no limite (negativo = estourou). */
  remainingCents: number | null;
  status: "sem-limite" | "ok" | "alerta" | "estourado";
  /** Projeção linear de gasto até o fim do mês. */
  projectedExpenseCents: number;
  daysElapsed: number;
  daysInMonth: number;
}

export function summarizeMonth(input: {
  monthLabel: string;
  transactions: AgentTransaction[];
  limitCents: number | null;
  alertThresholdPct?: number;
  daysElapsed: number;
  daysInMonth: number;
}): MonthSummary {
  const alertThresholdPct = input.alertThresholdPct ?? 80;
  let incomeCents = 0;
  let expenseCents = 0;
  const byCategory = new Map<string, number>();
  for (const t of input.transactions) {
    if (t.amountCents > 0) incomeCents += t.amountCents;
    else if (t.amountCents < 0) {
      expenseCents += -t.amountCents;
      const name = t.categoryName ?? "Sem categoria";
      byCategory.set(name, (byCategory.get(name) ?? 0) + -t.amountCents);
    }
  }
  const topCategories = [...byCategory.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, spentCents]) => ({
      name,
      spentCents,
      sharePct: expenseCents > 0 ? Math.round((spentCents / expenseCents) * 100) : 0,
    }));

  const limitCents = input.limitCents && input.limitCents > 0 ? input.limitCents : null;
  const limitUsedPct =
    limitCents === null ? null : Math.round((expenseCents / limitCents) * 100);
  const status: MonthSummary["status"] =
    limitUsedPct === null
      ? "sem-limite"
      : limitUsedPct >= 100
        ? "estourado"
        : limitUsedPct >= alertThresholdPct
          ? "alerta"
          : "ok";
  const daysElapsed = Math.max(1, Math.min(input.daysElapsed, input.daysInMonth));
  const projectedExpenseCents =
    expenseCents === 0
      ? 0
      : Math.round((expenseCents / daysElapsed) * input.daysInMonth);

  return {
    monthLabel: input.monthLabel,
    incomeCents,
    expenseCents,
    transactionCount: input.transactions.length,
    topCategories,
    limitCents,
    alertThresholdPct,
    limitUsedPct,
    remainingCents: limitCents === null ? null : limitCents - expenseCents,
    status,
    projectedExpenseCents,
    daysElapsed,
    daysInMonth: input.daysInMonth,
  };
}

export interface AgentAnalysis {
  headline: string;
  insights: string[];
  suggestions: string[];
  source: "gemini" | "groq" | "openrouter" | "openai" | "deterministic";
}

/** Análise local sem IA: usada sem chave, com erro do provedor ou teto atingido. */
export function deterministicAnalysis(s: MonthSummary): AgentAnalysis {
  const insights: string[] = [
    `Receitas ${brl(s.incomeCents)} · Despesas ${brl(s.expenseCents)} em ${s.transactionCount} lançamento(s).`,
  ];
  let headline: string;
  if (s.status === "sem-limite") {
    headline = `${s.monthLabel}: defina um limite mensal para acompanhar seus gastos.`;
  } else if (s.status === "estourado") {
    headline = `${s.monthLabel}: limite estourado em ${brl(-(s.remainingCents ?? 0))} (${s.limitUsedPct}% usado).`;
  } else if (s.status === "alerta") {
    headline = `${s.monthLabel}: atenção, ${s.limitUsedPct}% do limite usado; restam ${brl(s.remainingCents ?? 0)}.`;
  } else {
    headline = `${s.monthLabel}: ${s.limitUsedPct}% do limite usado; restam ${brl(s.remainingCents ?? 0)}.`;
  }
  if (s.limitCents !== null) {
    insights.push(
      `Limite ${brl(s.limitCents)} · usado ${brl(s.expenseCents)} (${s.limitUsedPct}%) · projeção do mês ${brl(s.projectedExpenseCents)}.`,
    );
  }
  const top = s.topCategories[0];
  if (top) {
    insights.push(`Maior categoria: ${top.name} com ${brl(top.spentCents)} (${top.sharePct}% das despesas).`);
  }
  const suggestions: string[] = [];
  if (s.status === "sem-limite") suggestions.push("Configure um limite mensal nesta tela.");
  if (s.limitCents !== null && s.projectedExpenseCents > s.limitCents && s.status !== "estourado") {
    suggestions.push("No ritmo atual a projeção passa do limite: reduza o gasto diário restante.");
  }
  if (top && top.sharePct >= 40) {
    suggestions.push(`Revise ${top.name}: concentra ${top.sharePct}% das despesas do mês.`);
  }
  return { headline, insights, suggestions, source: "deterministic" };
}

/**
 * Prompt com SOMENTE agregados (sem descrições/nomes/ids do usuário).
 * A saída é validada em parseAgentAnalysis antes de ir para a UI.
 */
export function buildAgentPrompt(s: MonthSummary): { system: string; user: string } {
  const system = [
    "Você é um agente financeiro pessoal. Responda em português, direto e sem bajulação.",
    "Use apenas os números agregados fornecidos; não invente lançamentos, nomes ou valores.",
    "Não dê recomendação de investimento nem prometa resultado. Foque em gasto vs limite mensal.",
    'Responda só JSON: {"headline": string, "insights": string[], "suggestions": string[]} com no máximo 4 itens por lista, frases curtas.',
  ].join(" ");
  const user = JSON.stringify({
    mes: s.monthLabel,
    receitasBRL: s.incomeCents / 100,
    despesasBRL: s.expenseCents / 100,
    lancamentos: s.transactionCount,
    limiteMensalBRL: s.limitCents === null ? null : s.limitCents / 100,
    limiteUsadoPct: s.limitUsedPct,
    restanteBRL: s.remainingCents === null ? null : s.remainingCents / 100,
    projecaoMesBRL: s.projectedExpenseCents / 100,
    diaDoMes: s.daysElapsed,
    diasNoMes: s.daysInMonth,
    topCategorias: s.topCategories.map((c) => ({
      categoria: c.name,
      gastoBRL: c.spentCents / 100,
      pctDespesas: c.sharePct,
    })),
  });
  return { system, user };
}

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim().slice(0, 280))
    .slice(0, 4);
}

/** Valida a resposta do modelo; inválida => null (router usa fallback local). */
export function parseAgentAnalysis(
  raw: unknown,
  source: AgentAnalysis["source"] = "gemini",
): AgentAnalysis | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.headline !== "string" || obj.headline.trim().length === 0) return null;
  const insights = cleanList(obj.insights);
  const suggestions = cleanList(obj.suggestions);
  if (insights.length === 0 && suggestions.length === 0) return null;
  return {
    headline: obj.headline.trim().slice(0, 280),
    insights,
    suggestions,
    source,
  };
}
