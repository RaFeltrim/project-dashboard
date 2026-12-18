import { describe, it, expect, beforeEach } from "vitest";
import {
  peekRateLimit,
  recordRateLimitHit,
  consumeRateLimit,
  resetRateLimit,
  clearRateLimitsForTests,
} from "../../lib/rateLimit";
import {
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_CONTENT_CHARS,
  truncateForStorage,
} from "../../lib/limits";
import { withTimeout, TimeoutError } from "../../lib/timeout";

const OPTS = { max: 3, windowMs: 60_000 };

describe("rateLimit (janela fixa em memória)", () => {
  beforeEach(() => clearRateLimitsForTests());

  it("permite até o teto e bloqueia depois, com retryAfter", () => {
    const t0 = 1_000_000;
    expect(consumeRateLimit("k", OPTS, t0).allowed).toBe(true);
    expect(consumeRateLimit("k", OPTS, t0).allowed).toBe(true);
    expect(consumeRateLimit("k", OPTS, t0).allowed).toBe(true);
    const blocked = consumeRateLimit("k", OPTS, t0 + 1_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(59);
  });

  it("janela expira e libera de novo", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) consumeRateLimit("k", OPTS, t0);
    expect(consumeRateLimit("k", OPTS, t0).allowed).toBe(false);
    expect(consumeRateLimit("k", OPTS, t0 + 60_001).allowed).toBe(true);
  });

  it("peek não consome; record conta; reset zera (fluxo de login)", () => {
    const t0 = 1_000_000;
    expect(peekRateLimit("login:a", OPTS, t0).allowed).toBe(true);
    expect(peekRateLimit("login:a", OPTS, t0).remaining).toBe(3);
    recordRateLimitHit("login:a", OPTS, t0);
    recordRateLimitHit("login:a", OPTS, t0);
    recordRateLimitHit("login:a", OPTS, t0);
    expect(peekRateLimit("login:a", OPTS, t0).allowed).toBe(false);
    resetRateLimit("login:a");
    expect(peekRateLimit("login:a", OPTS, t0).allowed).toBe(true);
  });

  it("chaves são independentes", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) consumeRateLimit("a", OPTS, t0);
    expect(consumeRateLimit("a", OPTS, t0).allowed).toBe(false);
    expect(consumeRateLimit("b", OPTS, t0).allowed).toBe(true);
  });
});

describe("limits", () => {
  it("teto de upload é 4 MiB e o de conteúdo cobre o base64 dele", () => {
    expect(MAX_UPLOAD_BYTES).toBe(4 * 1024 * 1024);
    expect(MAX_UPLOAD_CONTENT_CHARS).toBeGreaterThan((MAX_UPLOAD_BYTES * 4) / 3);
  });

  it("truncateForStorage marca o corte e não mexe em texto curto", () => {
    expect(truncateForStorage("abc", 10)).toBe("abc");
    const cut = truncateForStorage("a".repeat(50), 10);
    expect(cut.startsWith("a".repeat(10))).toBe(true);
    expect(cut).toContain("truncado");
  });
});

describe("withTimeout", () => {
  it("resolve quando a promessa termina antes", async () => {
    await expect(withTimeout(Promise.resolve(42), 1_000, "x")).resolves.toBe(42);
  });

  it("rejeita com TimeoutError quando estoura", async () => {
    const slow = new Promise<number>((resolve) => setTimeout(() => resolve(1), 100));
    await expect(withTimeout(slow, 5, "Gemini")).rejects.toBeInstanceOf(TimeoutError);
  });
});
