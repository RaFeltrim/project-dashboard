import { randomBytes } from "crypto";
import { describe, expect, it } from "vitest";
import {
  decryptPixKey,
  encryptPixKey,
  isPixCryptoConfigured,
  maskPixKey,
} from "../../lib/pixCrypto";

// Chave fictícia só de teste, gerada na hora (nenhum segredo real).
const env = { PIX_ENCRYPTION_KEY: randomBytes(32).toString("base64") };

describe("pixCrypto (AES-256-GCM)", () => {
  it("roundtrip: descriptografa o que criptografou", () => {
    const encrypted = encryptPixKey("exemplo@pix.test", env);
    expect(encrypted).not.toContain("exemplo");
    expect(decryptPixKey(encrypted, env)).toBe("exemplo@pix.test");
  });
  it("IV aleatório: mesmo valor gera ciphertexts diferentes", () => {
    expect(encryptPixKey("abc", env)).not.toBe(encryptPixKey("abc", env));
  });
  it("adulteração é detectada (auth tag)", () => {
    const encrypted = encryptPixKey("exemplo@pix.test", env);
    const [iv, tag, data] = encrypted.split(".");
    const tampered = [iv, tag, Buffer.from("x").toString("base64") + data.slice(4)].join(".");
    expect(() => decryptPixKey(tampered, env)).toThrow();
  });
  it("sem chave no env falha fechado", () => {
    expect(isPixCryptoConfigured({})).toBe(false);
    expect(() => encryptPixKey("abc", {})).toThrow();
    expect(isPixCryptoConfigured(env)).toBe(true);
    expect(isPixCryptoConfigured({ PIX_ENCRYPTION_KEY: "curta" })).toBe(false);
  });
});

describe("maskPixKey", () => {
  it("e-mail mostra só inicial + domínio", () => {
    expect(maskPixKey("rafael@exemplo.com")).toBe("r***@exemplo.com");
  });
  it("documento/telefone mostra só 2 últimos dígitos", () => {
    expect(maskPixKey("12345678901")).toBe("***01");
    expect(maskPixKey("+55 16 99999-8888")).toBe("***88");
  });
  it("aleatória mostra pontas, nunca inteira", () => {
    const uuid = "123e4567-e89b-12d3-a456-426614174000";
    const masked = maskPixKey(uuid);
    expect(masked).toBe("123e…4000");
    expect(masked).not.toContain("e89b");
  });
});
