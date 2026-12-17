import { describe, expect, it } from "vitest";
import { buildInsight, type InsightInput } from "../../lib/ledger/insight";

const base: InsightInput = {
  monthLabel: "Dezembro/2026", incomeCents: 500000, expenseCents: 300000,
  previousExpenseCents: 250000, topCategory: { name: "Mercado", spentCents: 120000 },
  goalsAlert: 1, goalsOver: 0, peopleOwedCents: 60000, upcomingDebitsCents: 45000,
};
describe("buildInsight", () => {
  it("mês saudável com evidências e resumo", () => {
    const i = buildInsight(base);
    expect(i.headline).toContain("sobrou");
    expect(i.evidence.join(" ")).toContain("+20%");
    expect(i.evidence.join(" ")).toContain("Mercado");
    expect(i.summaryText.startsWith(i.headline)).toBe(true);
  });
  it("mês no vermelho", () => {
    expect(buildInsight({ ...base, expenseCents: 600000 }).headline).toContain("vermelho");
  });
  it("mês vazio", () => {
    const i = buildInsight({ ...base, incomeCents: 0, expenseCents: 0, previousExpenseCents: null, topCategory: null, goalsAlert: 0, peopleOwedCents: 0, upcomingDebitsCents: 0 });
    expect(i.headline).toContain("sem lançamentos");
    expect(i.evidence).toHaveLength(1);
  });
  it("determinístico: mesma entrada, mesma saída", () => {
    expect(buildInsight(base)).toEqual(buildInsight(base));
  });
});
