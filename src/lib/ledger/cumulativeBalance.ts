/**
 * Saldo cumulativo por contraparte (stakeholder) — lógica pura, sem banco.
 *
 * Convenção de sinal (documentada e travada em teste):
 * - Allocation segue o sinal da transação: despesa é negativa, estorno é
 *   positivo. A parte do stakeholder numa despesa aumenta o que ele deve
 *   ao usuário; um estorno na parte dele reduz.
 * - Settlement `from -> to`: quem paga reduz o próprio saldo devedor.
 * - Saldo final POSITIVO = stakeholder deve ao usuário (a receber).
 * - Saldo final NEGATIVO = crédito do stakeholder (usuário deve a ele, ou
 *   sobrou crédito de estorno para abater os próximos meses).
 *
 * Tudo em centavos inteiros para não acumular erro de float; a conversão
 * Decimal -> centavos acontece na borda (router), via `decimalToCents`.
 */

export interface AllocationEntry {
  stakeholderId: string;
  /** Mês de referência no formato YYYY-MM. */
  month: string;
  /** Sinal da transação: despesa negativa, estorno positivo. */
  amountCents: number;
}

export interface SettlementEntry {
  fromStakeholderId: string;
  toStakeholderId: string;
  month: string;
  /** Sempre positivo. */
  amountCents: number;
}

export interface StakeholderMonthBalance {
  stakeholderId: string;
  month: string;
  /** Saldo acumulado até o fim do mês anterior. */
  previousBalanceCents: number;
  /** Devido gerado no mês pelas allocations (despesa +, estorno -). */
  dueInMonthCents: number;
  /** Acertado no mês via settlements (pago pelo stakeholder +, recebido -). */
  settledInMonthCents: number;
  /** previous + due - settled. */
  finalBalanceCents: number;
}

/** Converte um Decimal do Prisma (ou string/number) para centavos inteiros. */
export function decimalToCents(value: { toString(): string } | string | number): number {
  const text = typeof value === "number" ? value.toFixed(2) : value.toString();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new Error(`Valor monetário inválido: ${text}`);
  const cents = Number(match[2]) * 100 + Number((match[3] ?? "0").padEnd(2, "0"));
  return match[1] === "-" ? -cents : cents;
}

/**
 * Divide um total em centavos em `parts` partes iguais somando EXATAMENTE o
 * total; o centavo residual vai para as primeiras partes.
 * Ex.: splitEqualCents(289795, 2) -> [144898, 144897].
 */
export function splitEqualCents(totalCents: number, parts: number): number[] {
  if (!Number.isInteger(totalCents) || !Number.isInteger(parts) || parts < 1) {
    throw new Error("splitEqualCents exige total inteiro e parts >= 1");
  }
  const sign = totalCents < 0 ? -1 : 1;
  const abs = Math.abs(totalCents);
  const base = Math.floor(abs / parts);
  const remainder = abs % parts;
  return Array.from({ length: parts }, (_, i) =>
    sign * (base + (i < remainder ? 1 : 0)),
  );
}

/**
 * Calcula o saldo cumulativo de um stakeholder num mês, a partir de todas
 * as allocations e settlements até o fim desse mês (inclusive).
 */
export function cumulativeBalance(
  stakeholderId: string,
  month: string,
  allocations: AllocationEntry[],
  settlements: SettlementEntry[],
): StakeholderMonthBalance {
  let previousBalanceCents = 0;
  let dueInMonthCents = 0;
  let settledInMonthCents = 0;

  for (const allocation of allocations) {
    if (allocation.stakeholderId !== stakeholderId) continue;
    // Despesa (negativa) vira devido positivo; estorno (positivo) abate.
    const due = -allocation.amountCents;
    if (allocation.month < month) previousBalanceCents += due;
    else if (allocation.month === month) dueInMonthCents += due;
  }

  for (const settlement of settlements) {
    let effect = 0;
    if (settlement.fromStakeholderId === stakeholderId) effect += settlement.amountCents;
    if (settlement.toStakeholderId === stakeholderId) effect -= settlement.amountCents;
    if (effect === 0) continue;
    if (settlement.month < month) previousBalanceCents -= effect;
    else if (settlement.month === month) settledInMonthCents += effect;
  }

  return {
    stakeholderId,
    month,
    previousBalanceCents,
    dueInMonthCents,
    settledInMonthCents,
    finalBalanceCents: previousBalanceCents + dueInMonthCents - settledInMonthCents,
  };
}
