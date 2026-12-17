/**
 * Entrada rápida + gasto diário recomendado — lógica pura (issue #7, reuso py-finance).
 *
 * Gramática: `[sinal]valor descrição [#tag ...] [@pessoa]`
 *  - "-50 ifood"        despesa de R$ 50,00
 *  - "+2000 salario"    receita de R$ 2.000,00
 *  - "35,90 mercado #casa @maria"  sem sinal = despesa; vírgula ou ponto decimal
 *  - "1.234,56 aluguel" milhar com ponto + decimal com vírgula (pt-BR)
 * Valor sempre em centavos inteiros positivos; o sinal vira `kind`.
 */
export type QuickEntryKind = "EXPENSE" | "INCOME";
export interface QuickEntry {
  kind: QuickEntryKind;
  amountCents: number;
  description: string;
  tags: string[];
  stakeholderName: string | null;
}
export type QuickEntryResult =
  | { ok: true; entry: QuickEntry }
  | { ok: false; error: string };

const AMOUNT_RE = /^([+-]?)(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s+(.+)$/;

function parseAmountToCents(raw: string): number | null {
  let normalized: string;
  if (raw.includes(",")) {
    normalized = raw.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = raw;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function parseQuickEntry(text: string): QuickEntryResult {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (!trimmed) return { ok: false, error: "Entrada vazia. Ex.: -50 ifood" };
  const match = AMOUNT_RE.exec(trimmed);
  if (!match) {
    return { ok: false, error: "Formato inválido. Use: -50 ifood, +2000 salario ou 35,90 mercado #tag @pessoa" };
  }
  const [, sign, rawAmount, rest] = match;
  const amountCents = parseAmountToCents(rawAmount);
  if (amountCents === null || amountCents <= 0) {
    return { ok: false, error: "Valor deve ser maior que zero." };
  }
  const tags: string[] = [];
  let stakeholderName: string | null = null;
  const words: string[] = [];
  for (const token of rest.split(" ")) {
    if (token.startsWith("#") && token.length > 1) tags.push(token.slice(1).toLowerCase());
    else if (token.startsWith("@") && token.length > 1 && !stakeholderName) stakeholderName = token.slice(1);
    else words.push(token);
  }
  const description = words.join(" ").trim();
  if (!description) return { ok: false, error: "Falta a descrição. Ex.: -50 ifood" };
  return {
    ok: true,
    entry: {
      kind: sign === "+" ? "INCOME" : "EXPENSE",
      amountCents,
      description,
      tags: [...new Set(tags)],
      stakeholderName,
    },
  };
}

export interface DailyBudgetInput {
  incomeCents: number;
  spentCents: number;
  /** Metas/reservas do mês que não podem ser gastas. */
  reservedCents: number;
  daysRemaining: number; // incluindo hoje
}
export interface DailyBudget {
  availableCents: number;
  perDayCents: number;
  daysRemaining: number;
  /** true quando já gastou/reservou mais do que entrou. */
  overBudget: boolean;
}

export function recommendedDailySpend(input: DailyBudgetInput): DailyBudget {
  const availableCents = input.incomeCents - input.spentCents - input.reservedCents;
  const daysRemaining = Math.max(0, Math.floor(input.daysRemaining));
  const overBudget = availableCents < 0;
  const perDayCents =
    daysRemaining === 0 || overBudget ? 0 : Math.floor(availableCents / daysRemaining);
  return { availableCents, perDayCents, daysRemaining, overBudget };
}
