/**
 * Rate limit simples de janela fixa, em memória do processo.
 *
 * LIMITAÇÃO (serverless): o contador vive na instância da função.
 * Cada instância (cold start, escala horizontal) tem o seu próprio
 * contador e ele zera quando a instância morre. Ou seja: isto freia
 * abuso óbvio (brute force de login, flood de upload/IA) numa mesma
 * instância quente, mas NÃO é um limite distribuído/global.
 * Evolução quando houver necessidade real: store compartilhado
 * (ex.: Upstash Redis / Vercel KV — serviço externo, avaliar custo
 * antes; nada foi contratado nesta frente).
 */

export interface RateLimitOptions {
  max: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Entry {
  count: number;
  resetAt: number;
}

/** Teto de chaves guardadas: evita crescer sem limite com chaves novas. */
const MAX_KEYS = 10_000;

const globalStore = globalThis as typeof globalThis & {
  __financeHubRateLimits?: Map<string, Entry>;
};
const store: Map<string, Entry> =
  globalStore.__financeHubRateLimits ?? new Map<string, Entry>();
globalStore.__financeHubRateLimits = store;

function prune(now: number): void {
  if (store.size < MAX_KEYS) return;
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) store.delete(key);
  }
  // Ainda cheio de chaves vivas: remove as mais antigas (ordem de inserção).
  while (store.size >= MAX_KEYS) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

function currentEntry(key: string, now: number): Entry | undefined {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.resetAt <= now) {
    store.delete(key);
    return undefined;
  }
  return entry;
}

function result(entry: Entry | undefined, options: RateLimitOptions, now: number): RateLimitResult {
  const count = entry?.count ?? 0;
  const allowed = count < options.max;
  return {
    allowed,
    remaining: Math.max(0, options.max - count),
    retryAfterSeconds: allowed
      ? 0
      : Math.max(1, Math.ceil(((entry?.resetAt ?? now) - now) / 1000)),
  };
}

/** Consulta sem consumir (ex.: login, que só conta falhas). */
export function peekRateLimit(
  key: string,
  options: RateLimitOptions,
  now: number = Date.now(),
): RateLimitResult {
  return result(currentEntry(key, now), options, now);
}

/** Registra um hit (ex.: falha de login). Retorna o estado após o hit. */
export function recordRateLimitHit(
  key: string,
  options: RateLimitOptions,
  now: number = Date.now(),
): RateLimitResult {
  let entry = currentEntry(key, now);
  if (!entry) {
    prune(now);
    entry = { count: 0, resetAt: now + options.windowMs };
    store.set(key, entry);
  }
  entry.count += 1;
  return result(entry, options, now);
}

/**
 * Consome 1 unidade se ainda houver cota (ex.: upload/IA).
 * Não incrementa quando já estourou, para a janela poder expirar.
 */
export function consumeRateLimit(
  key: string,
  options: RateLimitOptions,
  now: number = Date.now(),
): RateLimitResult {
  const before = peekRateLimit(key, options, now);
  if (!before.allowed) return before;
  return { ...recordRateLimitHit(key, options, now), allowed: true };
}

/** Zera a chave (ex.: login bem-sucedido). */
export function resetRateLimit(key: string): void {
  store.delete(key);
}

/** Apenas para testes. */
export function clearRateLimitsForTests(): void {
  store.clear();
}
