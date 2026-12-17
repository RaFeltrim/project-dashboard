/**
 * KPIs derivados do conjunto filtrado (issue #1, reuso executive-qa-view).
 * Centavos inteiros; despesa = amountCents < 0, receita > 0.
 */
export interface KpiTransaction {
  amountCents: number;
  fundingSourceId: string | null;
  categoryId: string | null;
  tagSlugs: string[];
  occurredAt: Date;
}
export interface KpiFilters {
  fundingSourceId?: string | null;
  categoryId?: string | null;
  /** Inclui subcategorias quando categoryTreeIds é fornecido. */
  categoryTreeIds?: Set<string> | null;
  tagSlug?: string | null;
  from?: Date | null;
  to?: Date | null;
}
export interface Kpis {
  count: number;
  incomeCents: number;
  expenseCents: number; // positivo
  netCents: number;
  avgExpenseCents: number;
  largestExpenseCents: number; // positivo
  savingsRatePct: number | null; // null sem receita
}

export function filterTransactions<T extends KpiTransaction>(items: T[], f: KpiFilters): T[] {
  return items.filter((t) => {
    if (f.fundingSourceId && t.fundingSourceId !== f.fundingSourceId) return false;
    if (f.categoryTreeIds) {
      if (!t.categoryId || !f.categoryTreeIds.has(t.categoryId)) return false;
    } else if (f.categoryId && t.categoryId !== f.categoryId) return false;
    if (f.tagSlug && !t.tagSlugs.includes(f.tagSlug)) return false;
    if (f.from && t.occurredAt < f.from) return false;
    if (f.to && t.occurredAt > f.to) return false;
    return true;
  });
}

export function computeKpis(items: KpiTransaction[]): Kpis {
  let incomeCents = 0, expenseCents = 0, expenseCount = 0, largestExpenseCents = 0;
  for (const t of items) {
    if (t.amountCents > 0) incomeCents += t.amountCents;
    else if (t.amountCents < 0) {
      const abs = -t.amountCents;
      expenseCents += abs; expenseCount += 1;
      if (abs > largestExpenseCents) largestExpenseCents = abs;
    }
  }
  const netCents = incomeCents - expenseCents;
  return {
    count: items.length,
    incomeCents,
    expenseCents,
    netCents,
    avgExpenseCents: expenseCount ? Math.round(expenseCents / expenseCount) : 0,
    largestExpenseCents,
    savingsRatePct: incomeCents > 0 ? Math.round((netCents / incomeCents) * 1000) / 10 : null,
  };
}

export function filteredKpis(items: KpiTransaction[], filters: KpiFilters): Kpis {
  return computeKpis(filterTransactions(items, filters));
}
