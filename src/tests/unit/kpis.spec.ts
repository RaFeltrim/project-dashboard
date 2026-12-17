import { describe, expect, it } from "vitest";
import { computeKpis, filteredKpis, type KpiTransaction } from "../../lib/ledger/kpis";

const tx = (amountCents: number, extra: Partial<KpiTransaction> = {}): KpiTransaction => ({
  amountCents, fundingSourceId: "acc1", categoryId: "cat1", tagSlugs: [], occurredAt: new Date(2026, 11, 10), ...extra,
});
const items = [
  tx(300000), tx(-50000), tx(-30000, { fundingSourceId: "acc2", tagSlugs: ["casa"] }),
  tx(-20000, { categoryId: "cat2", tagSlugs: ["casa", "pc"] }),
];

describe("computeKpis", () => {
  it("agrega receita, despesa, saldo e taxa de poupança", () => {
    const k = computeKpis(items);
    expect(k).toMatchObject({ count: 4, incomeCents: 300000, expenseCents: 100000, netCents: 200000, largestExpenseCents: 50000, savingsRatePct: 66.7 });
    expect(k.avgExpenseCents).toBe(33333);
  });
  it("sem receita -> savingsRate null; vazio -> zeros", () => {
    expect(computeKpis([tx(-100)]).savingsRatePct).toBeNull();
    expect(computeKpis([])).toMatchObject({ count: 0, netCents: 0, avgExpenseCents: 0 });
  });
});

describe("filteredKpis", () => {
  it("filtra por conta", () => {
    expect(filteredKpis(items, { fundingSourceId: "acc2" })).toMatchObject({ count: 1, expenseCents: 30000 });
  });
  it("filtra por tag sem duplicar multi-tag", () => {
    expect(filteredKpis(items, { tagSlug: "casa" })).toMatchObject({ count: 2, expenseCents: 50000 });
  });
  it("categoria com árvore inclui subcategoria", () => {
    const k = filteredKpis(items, { categoryId: "cat1", categoryTreeIds: new Set(["cat1", "cat2"]) });
    expect(k.count).toBe(4);
    expect(filteredKpis(items, { categoryId: "cat2" }).count).toBe(1);
  });
  it("filtra por período", () => {
    expect(filteredKpis(items, { from: new Date(2026, 11, 11) }).count).toBe(0);
    expect(filteredKpis(items, { to: new Date(2026, 11, 10, 23, 59) }).count).toBe(4);
  });
});
