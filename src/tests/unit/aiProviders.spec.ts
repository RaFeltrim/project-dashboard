import { describe, expect, it, vi } from "vitest";
import {
  assertAiProvider,
  callProviderJSON,
  canCallProvider,
  decryptApiKey,
  encryptApiKey,
  isAiProvider,
  maskApiKey,
  resolveUserKey,
  type StoredAiKey,
} from "../../lib/ai/providers";

// Chave de criptografia fictícia de teste (32 bytes base64), sem segredo real.
const ENV = { PIX_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") };

describe("chave de IA do usuário", () => {
  it("criptografia round-trip e valor gravado não contém a chave", () => {
    const plain = "chave-ficticia-1234567890";
    const encrypted = encryptApiKey(plain, ENV);
    expect(encrypted).not.toContain(plain);
    expect(decryptApiKey(encrypted, ENV)).toBe(plain);
  });

  it("máscara mostra só os 4 últimos", () => {
    expect(maskApiKey("chave-ficticia-1234")).toBe("••••1234");
    expect(maskApiKey("abc")).toBe("••••");
  });

  it("isolamento: chave de outro usuário nunca é resolvida", () => {
    const records: StoredAiKey[] = [
      { userId: "rafael", provider: "gemini", encryptedKey: "x", keyLast4: "1111" },
      { userId: "gustavo", provider: "gemini", encryptedKey: "y", keyLast4: "2222" },
    ];
    expect(resolveUserKey(records, "gustavo", "gemini")?.keyLast4).toBe("2222");
    expect(resolveUserKey(records, "gustavo", "groq")).toBeNull();
    expect(resolveUserKey(records, "terceiro", "gemini")).toBeNull();
  });

  it("sem chave bloqueia (fail-closed)", () => {
    expect(canCallProvider(null)).toBe(false);
    expect(
      canCallProvider({ userId: "r", provider: "gemini", encryptedKey: "x", keyLast4: "1" }),
    ).toBe(true);
  });

  it("provedor inválido é rejeitado", () => {
    expect(isAiProvider("gemini")).toBe(true);
    expect(isAiProvider("grok")).toBe(false);
    expect(() => assertAiProvider("qualquer")).toThrow("Provedor de IA inválido");
  });

  it("chamada Groq usa Bearer do usuário e parseia JSON (mock)", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: '{"headline":"ok"}' } }] }),
        { status: 200 },
      ),
    );
    const raw = await callProviderJSON({
      provider: "groq",
      apiKey: "chave-ficticia",
      system: "s",
      user: "u",
      fetchFn: fetchFn as unknown as typeof fetch,
      env: {},
    });
    expect(raw).toEqual({ headline: "ok" });
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer chave-ficticia");
  });

  it("erro do provedor não vaza a chave", async () => {
    const fetchFn = vi.fn(async () => new Response("no", { status: 401 }));
    await expect(
      callProviderJSON({
        provider: "openai",
        apiKey: "chave-secreta-ficticia",
        system: "s",
        user: "u",
        fetchFn: fetchFn as unknown as typeof fetch,
        env: {},
      }),
    ).rejects.not.toThrow("chave-secreta-ficticia");
  });
});
