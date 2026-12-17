import { describe, expect, it } from "vitest";
import { categoryTreeIds, goalProgress, spentForCategory } from "../../lib/ledger/goals";

// Fixtures fictícias.
const categories = [
  { id: "alimentacao", parentId: null },
  { id: "mercado", parentId: "alimentacao" },
  { id: "restaurante", parentId: "alimentacao" },
  { id: "delivery", parentId: "restaurante" },
  { id: "transporte", parentId: null },
];

describe("spentForCategory", () => {
  it("soma categoria e subcategorias, ignora outras e sem categoria", () => {
    const items = [
      { categoryId: "alimentacao", amountCents: 1000 },
      { categoryId: "mercado", amountCents: 5000 },
      { categoryId: "delivery", amountCents: 3000 },
      { categoryId: "transporte", amountCents: 9999 },
      { categoryId: null, amountCents: 7777 },
    ];
    expect(spentForCategory(items, categories, "alimentacao")).toBe(9000);
    expect(spentForCategory(items, categories, "restaurante")).toBe(3000);
  });

  it("estorno negativo reduz o gasto", () => {
    const items = [
      { categoryId: "mercado", amountCents: 5000 },
      { categoryId: "mercado", amountCents: -1500 },
    ];
    expect(spentForCategory(items, categories, "alimentacao")).toBe(3500);
  });

  it("ciclo pré-existente na hierarquia não trava", () => {
    const cyclic = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ];
    expect(categoryTreeIds(cyclic, "a")).toEqual(new Set(["a", "b"]));
  });
});

describe("goalProgress", () => {
  const base = { limitCents: 100000, alertThresholdPct: 80, daysElapsed: 15, daysInMonth: 30 };

  it("mês sem gasto: OK, 0%, projeção zero", () => {
    const p = goalProgress({ ...base, spentCents: 0 });
    expect(p).toMatchObject({ pct: 0, state: "OK", projectedCents: 0, remainingCents: 100000 });
  });

  it("abaixo do limiar: OK", () => {
    expect(goalProgress({ ...base, spentCents: 79999 }).state).toBe("OK");
  });

  it("limiar exato (80%): ALERTA", () => {
    const p = goalProgress({ ...base, spentCents: 80000 });
    expect(p.pct).toBe(80);
    expect(p.state).toBe("ALERTA");
  });

  it("exatamente no limite: ALERTA, não estourado", () => {
    const p = goalProgress({ ...base, spentCents: 100000 });
    expect(p.state).toBe("ALERTA");
    expect(p.remainingCents).toBe(0);
  });

  it("acima do limite: ESTOURADO com restante negativo", () => {
    const p = goalProgress({ ...base, spentCents: 120000 });
    expect(p.state).toBe("ESTOURADO");
    expect(p.pct).toBe(120);
    expect(p.remainingCents).toBe(-20000);
  });

  it("projeção pelo ritmo diário dobra na metade do mês", () => {
    expect(goalProgress({ ...base, spentCents: 40000 }).projectedCents).toBe(80000);
  });

  it("dia 1 projeta o mês inteiro sem dividir por zero", () => {
    const p = goalProgress({ ...base, spentCents: 1000, daysElapsed: 1 });
    expect(p.projectedCents).toBe(30000);
  });

  it("mês fechado: projeção é o gasto real", () => {
    const p = goalProgress({ ...base, spentCents: 90000, daysElapsed: 30 });
    expect(p.projectedCents).toBe(90000);
  });

  it("gasto líquido negativo (só estornos) vira zero", () => {
    const p = goalProgress({ ...base, spentCents: -5000 });
    expect(p.spentCents).toBe(0);
    expect(p.state).toBe("OK");
  });
});
