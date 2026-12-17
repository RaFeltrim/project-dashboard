import { describe, expect, it } from "vitest";
import { aggregateByTag, slugifyTag, wouldCreateCycle } from "../../lib/ledger/tags";

describe("slugifyTag", () => {
  it("remove acentos, baixa caixa e troca espaços por hífen", () => {
    expect(slugifyTag("Upgrade PC — Peças")).toBe("upgrade-pc-pecas");
    expect(slugifyTag("  APARTAMENTO 50/50 ")).toBe("apartamento-50-50");
    expect(slugifyTag("Saúde & Família")).toBe("saude-familia");
  });

  it("nome sem caracteres aproveitáveis vira vazio", () => {
    expect(slugifyTag("!!!")).toBe("");
    expect(slugifyTag("")).toBe("");
  });
});

describe("wouldCreateCycle", () => {
  const categories = [
    { id: "casa", parentId: null },
    { id: "mercado", parentId: "casa" },
    { id: "hortifruti", parentId: "mercado" },
    { id: "lazer", parentId: null },
  ];

  it("pai null ou ramo diferente não cria ciclo", () => {
    expect(wouldCreateCycle(categories, "mercado", null)).toBe(false);
    expect(wouldCreateCycle(categories, "mercado", "lazer")).toBe(false);
    expect(wouldCreateCycle(categories, "hortifruti", "casa")).toBe(false);
  });

  it("categoria não pode ser pai de si mesma nem de ancestral", () => {
    expect(wouldCreateCycle(categories, "casa", "casa")).toBe(true);
    expect(wouldCreateCycle(categories, "casa", "hortifruti")).toBe(true);
    expect(wouldCreateCycle(categories, "mercado", "hortifruti")).toBe(true);
  });

  it("ciclo pré-existente nos dados é detectado, sem loop infinito", () => {
    const broken = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
      { id: "c", parentId: null },
    ];
    expect(wouldCreateCycle(broken, "c", "a")).toBe(true);
  });
});

describe("aggregateByTag", () => {
  it("multi-tag entra em cada tag, mas uma vez só no total geral", () => {
    const result = aggregateByTag([
      { amountCents: 10000, tagSlugs: ["upgrade-pc", "casa"] },
      { amountCents: 5000, tagSlugs: ["upgrade-pc"] },
      { amountCents: 3000, tagSlugs: [] },
    ]);
    expect(result.perTagCents).toEqual({ "upgrade-pc": 15000, casa: 10000 });
    expect(result.countPerTag).toEqual({ "upgrade-pc": 2, casa: 1 });
    expect(result.grandTotalCents).toBe(18000);
    expect(result.untaggedTotalCents).toBe(3000);
    expect(result.untaggedCount).toBe(1);
  });

  it("slug repetido na mesma transação conta uma vez; estorno negativo soma", () => {
    const result = aggregateByTag([
      { amountCents: 10000, tagSlugs: ["projeto-x", "projeto-x"] },
      { amountCents: -2500, tagSlugs: ["projeto-x"] },
    ]);
    expect(result.perTagCents["projeto-x"]).toBe(7500);
    expect(result.countPerTag["projeto-x"]).toBe(2);
    expect(result.grandTotalCents).toBe(7500);
  });

  it("lista vazia zera tudo", () => {
    expect(aggregateByTag([])).toEqual({
      perTagCents: {},
      countPerTag: {},
      grandTotalCents: 0,
      untaggedTotalCents: 0,
      untaggedCount: 0,
    });
  });
});
