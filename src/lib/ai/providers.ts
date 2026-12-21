import { decryptPixKey, encryptPixKey } from "../pixCrypto";

/**
 * Provedores de IA com chave DO USUÁRIO (BYOK).
 *
 * - A chave é inserida pelo próprio usuário na tela, criptografada em
 *   repouso (AES-256-GCM, mesmo padrão/env do Pix: PIX_ENCRYPTION_KEY)
 *   e nunca retornada/logada — a UI só vê máscara ••••1234.
 * - Isolamento: cada registro é (userId, provider); o router só busca
 *   pelo userId da sessão. Gustavo nunca usa a chave do Rafael.
 * - Uso local alternativo: GEMINI_API_KEY / GROQ_API_KEY /
 *   OPENROUTER_API_KEY / OPENAI_API_KEY em .env.local (nunca commitar).
 *   Em produção a env não é gravável pelo app, por isso o banco cifrado.
 * - Custo: conta e decisão do usuário; o app não compra nada.
 */

export const AI_PROVIDERS = ["gemini", "groq", "openrouter", "openai"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface AiProviderInfo {
  id: AiProvider;
  label: string;
  costNotice: string;
  defaultModel: string;
  envKey: string;
}

export const AI_PROVIDER_INFO: Record<AiProvider, AiProviderInfo> = {
  gemini: {
    id: "gemini",
    label: "Gemini (Google)",
    costNotice: "Tem tier gratuito com limites de uso; acima disso o Google pode cobrar na sua conta.",
    defaultModel: "gemini-3.6-flash",
    envKey: "GEMINI_API_KEY",
  },
  groq: {
    id: "groq",
    label: "Groq",
    costNotice: "Tem tier gratuito com limites de uso; acima disso a Groq pode cobrar na sua conta.",
    defaultModel: "llama-3.3-70b-versatile",
    envKey: "GROQ_API_KEY",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    costNotice: "Pode cobrar por uso conforme o modelo escolhido na sua conta OpenRouter.",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    envKey: "OPENROUTER_API_KEY",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    costNotice: "Cobra por uso na sua conta OpenAI; sem saldo/crédito a chamada falha.",
    defaultModel: "gpt-4o-mini",
    envKey: "OPENAI_API_KEY",
  },
};

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === "string" && (AI_PROVIDERS as readonly string[]).includes(value);
}

export function assertAiProvider(value: unknown): AiProvider {
  if (!isAiProvider(value)) throw new Error("Provedor de IA inválido.");
  return value;
}

/** Máscara para tela: só os 4 últimos caracteres. */
export function maskApiKey(plain: string): string {
  const value = plain.trim();
  if (value.length <= 4) return "••••";
  return `••••${value.slice(-4)}`;
}

export function encryptApiKey(
  plain: string,
  env: Record<string, string | undefined> = process.env,
): string {
  return encryptPixKey(plain, env);
}

export function decryptApiKey(
  encrypted: string,
  env: Record<string, string | undefined> = process.env,
): string {
  return decryptPixKey(encrypted, env);
}

export interface StoredAiKey {
  userId: string;
  provider: AiProvider;
  encryptedKey: string;
  keyLast4: string;
}

/**
 * Resolve a chave do usuário da sessão para o provedor pedido.
 * Registro de outro usuário nunca é retornado (isolamento por tenant).
 */
export function resolveUserKey(
  records: StoredAiKey[],
  userId: string,
  provider: AiProvider,
): StoredAiKey | null {
  return records.find((r) => r.userId === userId && r.provider === provider) ?? null;
}

/** Fail-closed: sem chave do próprio usuário, nenhuma chamada acontece. */
export function canCallProvider(record: StoredAiKey | null): boolean {
  return record !== null && record.encryptedKey.length > 0;
}

type FetchFn = typeof fetch;

function modelFor(provider: AiProvider, env: Record<string, string | undefined>): string {
  const envModel =
    provider === "gemini"
      ? env.GEMINI_MODEL
      : provider === "groq"
        ? env.GROQ_MODEL
        : provider === "openrouter"
          ? env.OPENROUTER_MODEL
          : env.OPENAI_MODEL;
  return envModel || AI_PROVIDER_INFO[provider].defaultModel;
}

const OPENAI_COMPATIBLE_URL: Partial<Record<AiProvider, string>> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
};

/**
 * Chama o provedor com a chave do usuário e retorna JSON parseado.
 * Nunca loga a chave; erro não inclui o valor.
 */
export async function callProviderJSON(input: {
  provider: AiProvider;
  apiKey: string;
  system: string;
  user: string;
  fetchFn?: FetchFn;
  env?: Record<string, string | undefined>;
}): Promise<unknown> {
  const fetchFn = input.fetchFn ?? fetch;
  const env = input.env ?? process.env;
  const model = modelFor(input.provider, env);

  let text: string;
  if (input.provider === "gemini") {
    const res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": input.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.system }] },
          contents: [{ parts: [{ text: input.user }] }],
          generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
        }),
      },
    );
    if (!res.ok) throw new Error(`Gemini respondeu ${res.status}.`);
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  } else {
    const url = OPENAI_COMPATIBLE_URL[input.provider];
    if (!url) throw new Error("Provedor de IA inválido.");
    const res = await fetchFn(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`${AI_PROVIDER_INFO[input.provider].label} respondeu ${res.status}.`);
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    text = data.choices?.[0]?.message?.content ?? "";
  }

  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  return JSON.parse(cleaned);
}

/** Teste de conexão: chamada mínima; retorna true se o provedor aceitou a chave. */
export async function testProviderConnection(input: {
  provider: AiProvider;
  apiKey: string;
  fetchFn?: FetchFn;
  env?: Record<string, string | undefined>;
}): Promise<boolean> {
  const raw = await callProviderJSON({
    ...input,
    system: "Responda só JSON.",
    user: '{"ping":true} — responda {"ok":true}',
  });
  return Boolean(raw && typeof raw === "object");
}
