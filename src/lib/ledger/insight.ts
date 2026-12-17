/**
 * Insight determinístico explicável + resumo copiável (issue #3).
 * Sem IA: regras sobre os números do mês, cada insight mostra a evidência.
 */
export interface InsightInput {
  monthLabel: string;
  incomeCents: number;
  expenseCents: number; // positivo
  previousExpenseCents: number | null;
  topCategory: { name: string; spentCents: number } | null;
  goalsAlert: number;
  goalsOver: number;
  peopleOwedCents: number; // total a receber de terceiros
  upcomingDebitsCents: number;
}
export interface Insight { headline: string; evidence: string[]; summaryText: string }

export function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function buildInsight(input: InsightInput): Insight {
  const net = input.incomeCents - input.expenseCents;
  const evidence: string[] = [
    `Receitas ${brl(input.incomeCents)} · Despesas ${brl(input.expenseCents)} · Saldo ${brl(net)}`,
  ];
  let headline: string;
  if (input.incomeCents === 0 && input.expenseCents === 0) {
    headline = `${input.monthLabel}: sem lançamentos ainda.`;
  } else if (net < 0) {
    headline = `${input.monthLabel}: mês no vermelho em ${brl(-net)}.`;
  } else if (input.incomeCents > 0 && net / input.incomeCents >= 0.2) {
    headline = `${input.monthLabel}: sobrou ${brl(net)} (${Math.round((net / input.incomeCents) * 100)}% da receita).`;
  } else {
    headline = `${input.monthLabel}: saldo positivo de ${brl(net)}, margem apertada.`;
  }
  if (input.previousExpenseCents !== null && input.previousExpenseCents > 0) {
    const deltaPct = Math.round(((input.expenseCents - input.previousExpenseCents) / input.previousExpenseCents) * 100);
    evidence.push(`Despesas ${deltaPct >= 0 ? "+" : ""}${deltaPct}% vs mês anterior (${brl(input.previousExpenseCents)}).`);
  }
  if (input.topCategory && input.expenseCents > 0) {
    const share = Math.round((input.topCategory.spentCents / input.expenseCents) * 100);
    evidence.push(`Maior categoria: ${input.topCategory.name} com ${brl(input.topCategory.spentCents)} (${share}% das despesas).`);
  }
  if (input.goalsOver > 0) evidence.push(`${input.goalsOver} meta(s) estourada(s).`);
  else if (input.goalsAlert > 0) evidence.push(`${input.goalsAlert} meta(s) perto do limite.`);
  if (input.peopleOwedCents > 0) evidence.push(`A receber de terceiros: ${brl(input.peopleOwedCents)}.`);
  if (input.upcomingDebitsCents > 0) evidence.push(`Débitos recorrentes próximos (7 dias): ${brl(input.upcomingDebitsCents)}.`);
  return { headline, evidence, summaryText: [headline, ...evidence.map((e) => `- ${e}`)].join("\n") };
}
