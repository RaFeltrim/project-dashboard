import { describe, expect, it } from "vitest";
import { parseQuickEntry, recommendedDailySpend } from "../../lib/ledger/quickEntry";

describe("parseQuickEntry", () => {
  it("despesa com sinal negativo", () => {
    const r = parseQuickEntry("-50 ifood");
    expect(r).toEqual({ ok: true, entry: { kind: "EXPENSE", amountCents: 5000, description: "ifood", tags: [], stakeholderName: null } });
  });
  it("receita com sinal positivo", () => {
    const r = parseQuickEntry("+2000 salario");
    expect(r.ok && r.entry.kind).toBe("INCOME");
    expect(r.ok && r.entry.amountCents).toBe(200000);
  });
  it("sem sinal = despesa, vírgula decimal, tag e pessoa", () => {
    const r = parseQuickEntry("35,90 mercado #Casa @maria");
    expect(r).toEqual({ ok: true, entry: { kind: "EXPENSE", amountCents: 3590, description: "mercado", tags: ["casa"], stakeholderName: "maria" } });
  });
  it("milhar pt-BR", () => {
    const r = parseQuickEntry("1.234,56 aluguel");
    expect(r.ok && r.entry.amountCents).toBe(123456);
  });
  it("ponto decimal", () => {
    const r = parseQuickEntry("35.90 mercado");
    expect(r.ok && r.entry.amountCents).toBe(3590);
  });
  it("descrição com várias palavras e tags duplicadas", () => {
    const r = parseQuickEntry("-120 conta de luz #casa #casa");
    expect(r.ok && r.entry.description).toBe("conta de luz");
    expect(r.ok && r.entry.tags).toEqual(["casa"]);
  });
  it.each(["", "   ", "ifood", "-50", "0 mercado", "-0,00 mercado", "abc def"])(
    "inválida: %j",
    (text) => { expect(parseQuickEntry(text).ok).toBe(false); },
  );
});

describe("recommendedDailySpend", () => {
  it("divide o disponível pelos dias restantes", () => {
    const b = recommendedDailySpend({ incomeCents: 300000, spentCents: 100000, reservedCents: 50000, daysRemaining: 10 });
    expect(b).toEqual({ availableCents: 150000, perDayCents: 15000, daysRemaining: 10, overBudget: false });
  });
  it("estourado zera o diário e sinaliza", () => {
    const b = recommendedDailySpend({ incomeCents: 100000, spentCents: 120000, reservedCents: 0, daysRemaining: 5 });
    expect(b.perDayCents).toBe(0);
    expect(b.overBudget).toBe(true);
  });
  it("zero dias restantes não divide por zero", () => {
    const b = recommendedDailySpend({ incomeCents: 100000, spentCents: 0, reservedCents: 0, daysRemaining: 0 });
    expect(b.perDayCents).toBe(0);
  });
});
