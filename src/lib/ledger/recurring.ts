/**
 * Recorrências e débitos automáticos — lógica pura, sem banco (issue #6).
 *
 * O model RecurringCharge é mensal (dayOfMonth 1–31, sem campo de
 * frequência). Regras:
 * - Dia 31 é clampado em meses curtos (fev -> 28/29, abr -> 30) e volta
 *   ao dia 31 no mês seguinte (sem deriva).
 * - Projeção respeita startsAt (primeira ocorrência >= início), endsAt
 *   (última <= fim) e parcelas restantes (total - índice + 1).
 * - Recorrência inativa ou parcelas quitadas não projetam nada.
 * - Tudo em datas UTC (YYYY-MM-DD), como dueDates.ts.
 */

import { nextMonthlyOccurrence } from "./dueDates";

export interface RecurringChargeLike {
  id: string;
  description: string;
  /** Valor em centavos (Decimal convertido na borda, via decimalToCents). */
  amountCents: number;
  dayOfMonth: number;
  active: boolean;
  startsAt: Date;
  endsAt?: Date | null;
  isInstallment?: boolean;
  installmentIndex?: number | null;
  installmentTotal?: number | null;
}

export interface ProjectedDebit {
  chargeId: string;
  description: string;
  amountCents: number;
  /** Data do débito (YYYY-MM-DD, UTC). */
  date: string;
  /** Dias a partir da referência (0 = hoje). */
  daysUntil: number;
  /** "3/12" quando é parcela, senão null. */
  installmentLabel: string | null;
  /** Dentro da janela de alerta configurada. */
  alert: boolean;
}

function toUtcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** Parcelas ainda por cobrar; Infinity para recorrência sem fim. */
export function remainingInstallments(charge: RecurringChargeLike): number {
  if (!charge.isInstallment || !charge.installmentTotal) return Number.POSITIVE_INFINITY;
  const index = charge.installmentIndex ?? 1;
  return Math.max(0, charge.installmentTotal - index + 1);
}

/**
 * Próximas `count` ocorrências (YYYY-MM-DD) a partir da referência,
 * incluindo hoje. Vazio se inativa, quitada ou já encerrada.
 */
export function projectOccurrences(
  charge: RecurringChargeLike,
  reference: Date = new Date(),
  count = 6,
): string[] {
  if (!charge.active || count < 1) return [];
  const remaining = remainingInstallments(charge);
  if (remaining === 0) return [];

  const ref = toUtcDateOnly(reference);
  const starts = toUtcDateOnly(charge.startsAt);
  const ends = charge.endsAt ? toUtcDateOnly(charge.endsAt) : null;
  const from = ref > starts ? ref : starts;

  const dates: string[] = [];
  let cursor = nextMonthlyOccurrence(charge.dayOfMonth, from);
  while (dates.length < Math.min(count, remaining)) {
    if (ends && cursor > ends) break;
    dates.push(toIso(cursor));
    // Mês seguinte a partir do dia 1 evita deriva pós-clamp (31 -> fev 28 -> mar 31).
    const nextMonth = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    cursor = nextMonthlyOccurrence(charge.dayOfMonth, nextMonth);
  }
  return dates;
}

/**
 * Débitos projetados dentro da janela [referência, referência + windowDays],
 * ordenados por data. `alertDays` marca `alert` nos que vencem em até
 * X dias (padrão: a própria janela).
 */
export function upcomingDebits(
  charges: RecurringChargeLike[],
  reference: Date = new Date(),
  windowDays = 30,
  alertDays: number = windowDays,
): ProjectedDebit[] {
  const ref = toUtcDateOnly(reference);
  const debits: ProjectedDebit[] = [];

  for (const charge of charges) {
    // No máximo 2 ocorrências mensais cabem numa janela de até 62 dias;
    // pede o suficiente para janelas maiores sem projetar à toa.
    const maxOccurrences = Math.ceil(windowDays / 28) + 1;
    const dates = projectOccurrences(charge, ref, maxOccurrences);
    dates.forEach((date, offset) => {
      const daysUntil = diffDays(ref, new Date(`${date}T00:00:00Z`));
      if (daysUntil > windowDays) return;
      const index = (charge.installmentIndex ?? 1) + offset;
      debits.push({
        chargeId: charge.id,
        description: charge.description,
        amountCents: charge.amountCents,
        date,
        daysUntil,
        installmentLabel:
          charge.isInstallment && charge.installmentTotal
            ? `${index}/${charge.installmentTotal}`
            : null,
        alert: daysUntil <= alertDays,
      });
    });
  }

  return debits.sort(
    (a, b) => a.daysUntil - b.daysUntil || a.description.localeCompare(b.description),
  );
}
