import { describe, expect, it } from "vitest";
import { buildDemoDataset, sanitizeForDemo } from "../../lib/ledger/demo";

describe("buildDemoDataset", () => {
  it("determinístico e fictício", () => {
    const a = buildDemoDataset();
    expect(a).toEqual(buildDemoDataset());
    expect(a.transactions.length).toBeGreaterThan(10);
    expect(JSON.stringify(a)).toContain("Exemplo");
    expect(a.transactions.some((t) => t.amountCents > 0)).toBe(true);
  });
  it("seed diferente muda os valores", () => {
    expect(buildDemoDataset(7)).not.toEqual(buildDemoDataset(42));
  });
});

describe("sanitizeForDemo", () => {
  it("remove segredos e identificadores em profundidade", () => {
    const dirty = {
      name: "Fulano", email: "a@b.com", passwordHash: "x", nested: { apiKey: "k", note: "cpf 123.456.789-00 tel 5511999998888" },
      list: [{ token: "t", ok: 1 }],
    };
    const clean = sanitizeForDemo(dirty) as Record<string, unknown>;
    const text = JSON.stringify(clean);
    expect(text).not.toContain("a@b.com");
    expect(text).not.toContain("123.456.789-00");
    expect(text).not.toContain("5511999998888");
    expect(clean).not.toHaveProperty("passwordHash");
    expect(clean).not.toHaveProperty("email");
    expect((clean.list as unknown[])[0]).toEqual({ ok: 1 });
  });
});
