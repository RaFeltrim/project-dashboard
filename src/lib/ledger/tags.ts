/**
 * Tags de projeto e hierarquia de categorias — lógica pura (issue #13).
 * Valores sempre em centavos inteiros.
 */

/** "Upgrade PC — Peças!" -> "upgrade-pc-pecas". Vazio se nada aproveitável. */
export function slugifyTag(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface CategoryNode {
  id: string;
  parentId: string | null;
}

/**
 * True se definir `newParentId` como pai de `categoryId` criaria ciclo
 * (pai é a própria categoria ou um descendente dela). Pai null nunca cria.
 * Também protege contra ciclo pré-existente nos dados (visited set).
 */
export function wouldCreateCycle(
  categories: CategoryNode[],
  categoryId: string,
  newParentId: string | null,
): boolean {
  if (!newParentId) return false;
  if (newParentId === categoryId) return true;
  const parentById = new Map(categories.map((c) => [c.id, c.parentId]));
  const visited = new Set<string>();
  let current: string | null = newParentId;
  while (current) {
    if (current === categoryId) return true;
    if (visited.has(current)) return true; // ciclo já existente acima
    visited.add(current);
    current = parentById.get(current) ?? null;
  }
  return false;
}

export interface TaggedAmount {
  amountCents: number;
  tagSlugs: string[];
}

export interface TagAggregation {
  /** Total por slug; transação multi-tag entra em cada tag dela. */
  perTagCents: Record<string, number>;
  countPerTag: Record<string, number>;
  /** Soma de todas as transações, cada uma uma única vez. */
  grandTotalCents: number;
  untaggedTotalCents: number;
  untaggedCount: number;
}

export function aggregateByTag(items: TaggedAmount[]): TagAggregation {
  const perTagCents: Record<string, number> = {};
  const countPerTag: Record<string, number> = {};
  let grandTotalCents = 0;
  let untaggedTotalCents = 0;
  let untaggedCount = 0;

  for (const item of items) {
    grandTotalCents += item.amountCents;
    const slugs = [...new Set(item.tagSlugs)];
    if (slugs.length === 0) {
      untaggedTotalCents += item.amountCents;
      untaggedCount += 1;
      continue;
    }
    for (const slug of slugs) {
      perTagCents[slug] = (perTagCents[slug] ?? 0) + item.amountCents;
      countPerTag[slug] = (countPerTag[slug] ?? 0) + 1;
    }
  }

  return { perTagCents, countPerTag, grandTotalCents, untaggedTotalCents, untaggedCount };
}
