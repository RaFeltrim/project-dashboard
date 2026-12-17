/**
 * Fila de riscos priorizada (issue #2, reuso executive-qa-view).
 * Determinística: mesmos sinais -> mesma fila, ordenada por severidade e valor.
 */
export type RiskSeverity = "CRITICO" | "ALTO" | "MEDIO";
export type RiskKind =
  | "META_ESTOURADA" | "META_ALERTA" | "VENCIMENTO_PROXIMO"
  | "CONCILIACAO_DIVERGENTE" | "SALDO_PESSOA_ALTO" | "DEBITO_SEM_SALDO";
export interface RiskItem {
  kind: RiskKind;
  severity: RiskSeverity;
  title: string;
  detail: string;
  action: string;
  amountCents: number;
}
export interface RiskSignals {
  goals: { categoryName: string; state: "OK" | "ALERTA" | "ESTOURADO"; spentCents: number; limitCents: number }[];
  dues: { accountName: string; daysUntilDue: number; }[];
  invoices: { label: string; divergenceCents: number; reconciled: boolean }[];
  people: { name: string; balanceCents: number }[]; // positivo = deve ao usuário
  upcomingDebitsCents: number;
  availableCents: number;
}
const SEVERITY_ORDER: Record<RiskSeverity, number> = { CRITICO: 0, ALTO: 1, MEDIO: 2 };
export const PERSON_BALANCE_ALERT_CENTS = 50000; // R$ 500

export function buildRiskQueue(s: RiskSignals): RiskItem[] {
  const risks: RiskItem[] = [];
  for (const g of s.goals) {
    if (g.state === "ESTOURADO") risks.push({
      kind: "META_ESTOURADA", severity: "CRITICO",
      title: `Meta estourada: ${g.categoryName}`,
      detail: `Gasto acima do limite em ${g.spentCents - g.limitCents} centavos.`,
      action: "Frear gastos da categoria ou revisar o limite.",
      amountCents: g.spentCents - g.limitCents,
    });
    else if (g.state === "ALERTA") risks.push({
      kind: "META_ALERTA", severity: "MEDIO",
      title: `Meta perto do limite: ${g.categoryName}`,
      detail: `Restam ${g.limitCents - g.spentCents} centavos até o limite.`,
      action: "Acompanhar os próximos gastos da categoria.",
      amountCents: g.limitCents - g.spentCents,
    });
  }
  for (const d of s.dues) {
    if (d.daysUntilDue <= 3) risks.push({
      kind: "VENCIMENTO_PROXIMO", severity: d.daysUntilDue <= 1 ? "CRITICO" : "ALTO",
      title: `Vencimento próximo: ${d.accountName}`,
      detail: d.daysUntilDue <= 0 ? "Vence hoje." : `Vence em ${d.daysUntilDue} dia(s).`,
      action: "Conferir saldo e pagar/agendar.",
      amountCents: 0,
    });
  }
  for (const inv of s.invoices) {
    if (!inv.reconciled && inv.divergenceCents !== 0) risks.push({
      kind: "CONCILIACAO_DIVERGENTE", severity: "ALTO",
      title: `Fatura divergente: ${inv.label}`,
      detail: `Divergência de ${Math.abs(inv.divergenceCents)} centavos vs total oficial.`,
      action: "Revisar linhas importadas antes de conciliar.",
      amountCents: Math.abs(inv.divergenceCents),
    });
  }
  for (const p of s.people) {
    if (p.balanceCents >= PERSON_BALANCE_ALERT_CENTS) risks.push({
      kind: "SALDO_PESSOA_ALTO", severity: "MEDIO",
      title: `Saldo alto a receber: ${p.name}`,
      detail: `${p.balanceCents} centavos acumulados em aberto.`,
      action: "Cobrar ou registrar acerto (settlement).",
      amountCents: p.balanceCents,
    });
  }
  if (s.upcomingDebitsCents > 0 && s.upcomingDebitsCents > s.availableCents) risks.push({
    kind: "DEBITO_SEM_SALDO", severity: "CRITICO",
    title: "Débitos próximos acima do disponível",
    detail: `Débitos de ${s.upcomingDebitsCents} centavos vs ${s.availableCents} disponíveis.`,
    action: "Reforçar saldo ou adiar recorrências.",
    amountCents: s.upcomingDebitsCents - s.availableCents,
  });
  return risks.sort((a, b) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.amountCents - a.amountCents);
}
