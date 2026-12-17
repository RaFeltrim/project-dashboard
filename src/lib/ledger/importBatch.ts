import { createHash } from "node:crypto";

/**
 * Idempotência de importação (issue #10).
 *
 * O mesmo arquivo/texto importado duas vezes gera o mesmo SHA-256 e a
 * segunda importação é bloqueada. Conteúdo diferente no mesmo mês tem
 * hash diferente e passa normalmente — o bloqueio é por conteúdo, não
 * por período.
 */

/** Normaliza texto para o hash: CRLF→LF, espaços no fim da linha e bordas. */
export function normalizeImportContent(content: string): string {
  return content
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

/**
 * SHA-256 do conteúdo importado. Texto é normalizado antes; bytes
 * (PDF) são hasheados como estão, então o mesmo PDF gera o mesmo hash
 * em qualquer rota de entrada.
 */
export function sha256ImportContent(content: string | Buffer): string {
  const data =
    typeof content === "string" ? normalizeImportContent(content) : content;
  return createHash("sha256").update(data).digest("hex");
}

export interface ImportItem {
  description: string;
  amountCents: number;
  /** Data ISO (YYYY-MM-DD) ou string original do parser. */
  date: string;
  installmentIndex?: number | null;
  installmentCount?: number | null;
  /** Dono/categoria informado; ausente = item sem dono (PENDING_TAG). */
  categoryName?: string | null;
}

/** Chave natural de um lançamento para diff de importação. */
export function importItemKey(item: ImportItem): string {
  const description = item.description.trim().toLowerCase().replace(/\s+/g, " ");
  const installment =
    item.installmentIndex != null
      ? `${item.installmentIndex}/${item.installmentCount ?? "?"}`
      : "-";
  return [description, item.amountCents, item.date, installment].join("|");
}

export interface ImportDiff<T extends ImportItem> {
  /** Itens que ainda não existem (considerando multiplicidade). */
  newItems: T[];
  /** Itens já existentes com a mesma chave natural. */
  duplicateItems: T[];
  /** Itens novos sem dono/categoria — precisam de resolução manual. */
  pendingOwnerItems: T[];
}

/**
 * Diff multiset entre itens importados e existentes: se já existem 2
 * lançamentos idênticos e a importação traz 3, só 1 é novo.
 */
export function diffImportItems<T extends ImportItem>(
  incoming: T[],
  existing: ImportItem[],
): ImportDiff<T> {
  const remaining = new Map<string, number>();
  for (const item of existing) {
    const key = importItemKey(item);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }

  const newItems: T[] = [];
  const duplicateItems: T[] = [];
  for (const item of incoming) {
    const key = importItemKey(item);
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      remaining.set(key, count - 1);
      duplicateItems.push(item);
    } else {
      newItems.push(item);
    }
  }

  return {
    newItems,
    duplicateItems,
    pendingOwnerItems: newItems.filter(
      (item) => !item.categoryName || item.categoryName.trim() === "",
    ),
  };
}
