/**
 * Fechamento e vencimento de contas/cartões — lógica pura, sem banco.
 *
 * Regras:
 * - Dia configurado é "clampado" ao último dia do mês (31 em fevereiro
 *   vira 28/29, 31 em abril vira 30).
 * - Próxima ocorrência inclui o próprio dia de referência (vence hoje =
 *   0 dias restantes, não empurra para o mês seguinte).
 * - Tudo em datas UTC (YYYY-MM-DD) para não depender de fuso do servidor.
 */

export interface DueInfo {
  /** Próximo fechamento (YYYY-MM-DD) ou null sem closingDay. */
  nextClosingDate: string | null;
  daysToClosing: number | null;
  /** Próximo vencimento (YYYY-MM-DD) ou null sem dueDay. */
  nextDueDate: string | null;
  daysToDue: number | null;
}

function toUtcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function clampedDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month, Math.min(day, lastDayOfMonth(year, month))));
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** Próxima data (incluindo hoje) em que o dia do mês ocorre, com clamp. */
export function nextMonthlyOccurrence(day: number, reference: Date): Date {
  const ref = toUtcDateOnly(reference);
  const thisMonth = clampedDate(ref.getUTCFullYear(), ref.getUTCMonth(), day);
  if (thisMonth >= ref) return thisMonth;
  return clampedDate(ref.getUTCFullYear(), ref.getUTCMonth() + 1, day);
}

export function computeDueInfo(
  source: { closingDay?: number | null; dueDay?: number | null },
  reference: Date = new Date(),
): DueInfo {
  const ref = toUtcDateOnly(reference);
  const closing = source.closingDay ? nextMonthlyOccurrence(source.closingDay, ref) : null;
  const due = source.dueDay ? nextMonthlyOccurrence(source.dueDay, ref) : null;
  return {
    nextClosingDate: closing ? toIso(closing) : null,
    daysToClosing: closing ? diffDays(ref, closing) : null,
    nextDueDate: due ? toIso(due) : null,
    daysToDue: due ? diffDays(ref, due) : null,
  };
}

/** Ordena por vencimento mais próximo; sem dueDay vai para o fim. */
export function sortByNextDue<T extends { dueDay?: number | null; closingDay?: number | null }>(
  sources: T[],
  reference: Date = new Date(),
): Array<T & { dueInfo: DueInfo }> {
  return sources
    .map((source) => ({ ...source, dueInfo: computeDueInfo(source, reference) }))
    .sort((a, b) => {
      const da = a.dueInfo.daysToDue ?? Number.POSITIVE_INFINITY;
      const db = b.dueInfo.daysToDue ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      const ca = a.dueInfo.daysToClosing ?? Number.POSITIVE_INFINITY;
      const cb = b.dueInfo.daysToClosing ?? Number.POSITIVE_INFINITY;
      return ca - cb;
    });
}
