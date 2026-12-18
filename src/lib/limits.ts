/**
 * Limites operacionais centralizados (Frente LIMITES).
 *
 * Antes: upload de PDF/IA sem teto de tamanho, login sem rate limit,
 * dashboard carregando histórico/rawContent sem teto, cron sequencial
 * sem orçamento de tempo e integrações externas sem timeout.
 * Valores conservadores para o uso real (fatura PDF < 1 MiB) e abaixo
 * do limite de body de função serverless da Vercel (~4,5 MB).
 */

/** Teto do PDF enviado em /api/upload-pdf (4 MiB). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/**
 * Teto do campo `content` de invoice.uploadAndParse (base64 de um PDF
 * de MAX_UPLOAD_BYTES, ou texto/CSV equivalente).
 */
export const MAX_UPLOAD_CONTENT_CHARS =
  Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 1024;

/** Teto do texto extraído de PDF aceito para IA e para rawContent. */
export const MAX_PDF_TEXT_CHARS = 200_000;

/** Teto do prompt enviado à IA (texto da fatura + template). */
export const MAX_AI_PROMPT_CHARS = 250_000;

/** Dashboard: teto de transações agregadas em memória por consulta. */
export const DASHBOARD_MAX_TRANSACTIONS = 5_000;
export const DASHBOARD_MAX_PENDING_INVOICES = 50;
export const DASHBOARD_MAX_UPCOMING_CHARGES = 50;
export const DASHBOARD_HISTORY_MAX_MONTHS = 60;
export const DASHBOARD_HISTORY_MAX_YEARS = 20;

/** Cron: orçamento de tempo por execução (maxDuration = 60s). */
export const CRON_TIME_BUDGET_MS = 50_000;
/** Cron: teto de e-mails listados por fonte/execução (resto fica p/ próxima). */
export const CRON_MAX_MESSAGES_PER_SOURCE = 20;
/** Cron: teto de itens Pluggy sincronizados por execução. */
export const CRON_MAX_PLUGGY_ITEMS = 50;

/** Timeouts de integrações externas (ms). */
export const GEMINI_TIMEOUT_MS = 45_000;
export const PLUGGY_TIMEOUT_MS = 15_000;
export const MERCADO_PAGO_TIMEOUT_MS = 10_000;
export const GMAIL_TIMEOUT_MS = 15_000;

/** Rate limits (janela fixa em memória — ver src/lib/rateLimit.ts). */
export const LOGIN_RATE_LIMIT = { max: 5, windowMs: 15 * 60_000 } as const;
export const UPLOAD_RATE_LIMIT = { max: 10, windowMs: 10 * 60_000 } as const;

/** Trunca texto para armazenamento, marcando o corte (nunca silencioso). */
export function truncateForStorage(
  text: string,
  maxChars: number = MAX_PDF_TEXT_CHARS,
): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n[...truncado em ${maxChars} caracteres]`;
}
