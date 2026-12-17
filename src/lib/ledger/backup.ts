/**
 * Backup/export dos dados do usuário — serialização pura (issue #6).
 *
 * Formato estável versionado (JSON) + CSV de transações:
 * - Chaves ordenadas alfabeticamente em todos os níveis (diff estável).
 * - Date -> ISO 8601; Decimal (objeto com toString) -> string decimal.
 * - Segredos NUNCA saem: chaves proibidas são removidas em qualquer
 *   profundidade, mesmo se um select futuro as trouxer por engano
 *   (defesa em profundidade — o router já usa selects explícitos).
 * - Integrações (Mercado Pago/Pluggy) e sessões ficam fora: são estado
 *   reconectável, não dado financeiro.
 */

export const BACKUP_VERSION = 1;

const FORBIDDEN_KEYS = new Set([
  "passwordHash",
  "password",
  "accessToken",
  "refreshToken",
  "refresh_token",
  "access_token",
  "id_token",
  "sessionToken",
  "session_state",
  "token",
  "rawContent",
  "parsedData",
]);

type Plain = string | number | boolean | null | Plain[] | { [key: string]: Plain };

function isDecimalLike(value: object): boolean {
  // Prisma.Decimal: tem toFixed/toString e não é Date/Array/plain object comum.
  const proto = Object.getPrototypeOf(value) as object | null;
  return (
    proto !== null &&
    proto !== Object.prototype &&
    typeof (value as { toFixed?: unknown }).toFixed === "function"
  );
}

/** Normaliza um valor qualquer para JSON estável, removendo segredos. */
export function sanitizeForBackup(value: unknown): Plain {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(sanitizeForBackup);
  if (typeof value === "object") {
    if (isDecimalLike(value)) return value.toString();
    const out: { [key: string]: Plain } = {};
    for (const key of Object.keys(value).sort()) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      out[key] = sanitizeForBackup((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return null;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  user: Record<string, unknown>;
  [collection: string]: unknown;
}

/** Monta o JSON de backup (string) a partir das coleções já buscadas. */
export function serializeBackup(
  user: Record<string, unknown>,
  collections: Record<string, unknown[]>,
  exportedAt: Date = new Date(),
): string {
  const payload: BackupPayload = {
    version: BACKUP_VERSION,
    exportedAt: exportedAt.toISOString(),
    user,
    ...collections,
  };
  return JSON.stringify(sanitizeForBackup(payload), null, 2);
}

export const TRANSACTION_CSV_COLUMNS = [
  "id",
  "occurredAt",
  "rawDescription",
  "normalizedDescription",
  "amount",
  "kind",
  "status",
  "section",
  "motor",
  "billingPeriod",
  "categoryId",
  "fundingSourceId",
  "invoiceId",
  "vaultId",
  "installmentIndex",
  "installmentCount",
  "notes",
  "createdAt",
] as const;

function csvField(value: unknown): string {
  const plain = sanitizeForBackup(value);
  const text = plain === null ? "" : String(plain);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV (RFC 4180) das transações, colunas fixas na ordem declarada. */
export function transactionsToCsv(transactions: Array<Record<string, unknown>>): string {
  const lines = [TRANSACTION_CSV_COLUMNS.join(",")];
  for (const tx of transactions) {
    lines.push(TRANSACTION_CSV_COLUMNS.map((col) => csvField(tx[col])).join(","));
  }
  return lines.join("\n") + "\n";
}

export function backupFileName(kind: "json" | "csv", date: Date = new Date()): string {
  const day = date.toISOString().slice(0, 10);
  return kind === "json"
    ? `finance-hub-backup-${day}.json`
    : `finance-hub-transacoes-${day}.csv`;
}
