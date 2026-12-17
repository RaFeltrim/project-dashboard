/**
 * Metas por categoria com alertas — lógica pura (issue #5, reuso gasto-focado).
 * Valores sempre em centavos inteiros; estorno (negativo) reduz o gasto.
 */
import type { CategoryNode } from "./tags";

export type GoalState = "OK" | "ALERTA" | "ESTOURADO";

/** Ids da categoria + todas as subcategorias (protegido contra ciclo nos dados). */
export function categoryTreeIds(categories: CategoryNode[], rootId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const c of categories) {
    if (!c.parentId) continue;
    const list = childrenByParent.get(c.parentId) ?? [];
    list.push(c.id);
    childrenByParent.set(c.parentId, list);
  }
  const ids = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (ids.has(current)) continue;
    ids.add(current);
    for (const child of childrenByParent.get(current) ?? []) stack.push(child);
  }
  return ids;
}

export interface CategorizedAmount {
  categoryId: string | null;
  amountCents: number;
}

/** Gasto do mês na categoria, somando subcategorias. Sem categoria não entra. */
export function spentForCategory(
  items: CategorizedAmount[],
  categories: CategoryNode[],
  rootId: string,
): number {
  const ids = categoryTreeIds(categories, rootId);
  let total = 0;
  for (const item of items) {
    if (item.categoryId && ids.has(item.categoryId)) total += item.amountCents;
  }
  return total;
}

export interface GoalProgressInput {
  spentCents: number;
  limitCents: number;
  alertThresholdPct: number;
  /** Dias já decorridos do mês (1 = primeiro dia). */
  daysElapsed: number;
  daysInMonth: number;
}

export interface GoalProgress {
  spentCents: number;
  limitCents: number;
  remainingCents: number;
  /** Percentual usado, 1 casa decimal; pode passar de 100. */
  pct: number;
  state: GoalState;
  /** Projeção de fim de mês pelo ritmo diário; mês fechado = gasto real. */
  projectedCents: number;
}

export function goalProgress(input: GoalProgressInput): GoalProgress {
  const spentCents = Math.max(0, input.spentCents);
  const limitCents = Math.max(0, input.limitCents);
  const pct = limitCents > 0 ? Math.round((spentCents / limitCents) * 1000) / 10 : 0;
  const state: GoalState =
    limitCents > 0 && spentCents > limitCents
      ? "ESTOURADO"
      : spentCents > 0 && spentCents * 100 >= input.alertThresholdPct * limitCents
        ? "ALERTA"
        : "OK";

  const daysInMonth = Math.max(1, input.daysInMonth);
  const daysElapsed = Math.min(Math.max(1, input.daysElapsed), daysInMonth);
  const projectedCents =
    daysElapsed >= daysInMonth
      ? spentCents
      : Math.round((spentCents / daysElapsed) * daysInMonth);

  return {
    spentCents,
    limitCents,
    remainingCents: limitCents - spentCents,
    pct,
    state,
    projectedCents,
  };
}
