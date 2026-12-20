import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

/**
 * Chave Pix criptografada em repouso (AES-256-GCM).
 *
 * - Chave de criptografia: env PIX_ENCRYPTION_KEY, base64 de 32 bytes,
 *   fora do banco (Vercel/cofre). Sem ela, tudo falha fechado.
 * - Formato gravado: base64(iv).base64(tag).base64(ciphertext).
 * - NUNCA logar o valor puro nem o mascarado junto do usuário.
 * - Listagens usam só maskPixKey(); o puro só sai no reveal do router.
 */

function loadKey(env: Record<string, string | undefined> = process.env): Buffer {
  const raw = env.PIX_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error("PIX_ENCRYPTION_KEY não configurada no servidor.");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("PIX_ENCRYPTION_KEY deve ser base64 de 32 bytes.");
  }
  return key;
}

export function isPixCryptoConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  try {
    loadKey(env);
    return true;
  } catch {
    return false;
  }
}

export function encryptPixKey(
  plain: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const value = plain.trim();
  if (!value) throw new Error("Chave Pix vazia.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", loadKey(env), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, ciphertext].map((b) => b.toString("base64")).join(".");
}

export function decryptPixKey(
  encrypted: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const parts = encrypted.split(".");
  if (parts.length !== 3) throw new Error("Valor Pix criptografado inválido.");
  const [iv, tag, ciphertext] = parts.map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", loadKey(env), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/** Máscara para listagem: nunca revela a chave inteira. */
export function maskPixKey(plain: string): string {
  const value = plain.trim();
  if (value.includes("@")) {
    const [local, domain] = value.split("@");
    const head = local.slice(0, 1);
    return `${head}***@${domain ?? ""}`;
  }
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 8 && digits.length === value.replace(/[\s().+-]/g, "").length) {
    // CPF/CNPJ/telefone: só os 2 últimos dígitos.
    return `***${digits.slice(-2)}`;
  }
  if (value.length <= 8) return "***";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}
