/**
 * Timeout para integrações externas sem suporte nativo a AbortSignal
 * (SDKs do Gemini/Pluggy/Gmail). Não cancela a requisição por baixo —
 * ela pode continuar no provedor — mas libera a função serverless
 * dentro do orçamento (maxDuration) em vez de travar até o teto.
 * Para fetch direto, prefira AbortSignal.timeout (cancela de verdade).
 */
export class TimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label}: timeout após ${ms}ms`);
    this.name = "TimeoutError";
  }
}

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(label, ms)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
