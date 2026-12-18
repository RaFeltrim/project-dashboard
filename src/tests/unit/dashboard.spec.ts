import { describe, it, expect } from "vitest";
import {
  computeDashboardTotals,
  effectiveAmount,
  mapStakeholderToSection,
} from "../../lib/ledger/dashboard";

// ===================================================
// FH-003 — Dashboard: Exclusão de MAE e TERCEIROS
// Testa a lógica real de src/lib/ledger/dashboard.ts
// (usada por dashboardRouter.getConsolidatedData).
// Antes este arquivo reimplementava a lógica inline e
// não importava código de produção (tautológico).
// ===================================================

describe("[FH-003] computeDashboardTotals — exclusão MAE/TERCEIROS", () => {
  const transactions = [
    { amount: -100, section: "PESSOAL", motor: "NUBANK_RATEIO" },
    { amount: -50, section: "MAE", motor: "NUBANK_RATEIO" },
    { amount: -30, section: "TERCEIROS", motor: "NUBANK_RATEIO" },
    { amount: -200, section: "CASA", motor: "CARTAO_TIA" },
  ];

  it("soma PESSOAL integral e CASA pela metade (rateio 50/50)", () => {
    const { totalExpense } = computeDashboardTotals(transactions);
    expect(totalExpense).toBe(200); // 100 + 200/2
  });

  it("exclui MAE e TERCEIROS do totalExpense", () => {
    const { totalExpense } = computeDashboardTotals(transactions);
    expect(totalExpense).not.toBe(280); // 200 + MAE(50) + TERCEIROS(30)
  });

  it("statsByMotor ignora MAE/TERCEIROS e aplica o rateio da CASA", () => {
    const { statsByMotor } = computeDashboardTotals(transactions);
    expect(statsByMotor["NUBANK_RATEIO"]).toBe(100); // só PESSOAL
    expect(statsByMotor["CARTAO_TIA"]).toBe(100); // CASA 200/2
  });

  it("receita soma só seções próprias, CASA pela metade", () => {
    const { totalIncome, totalExpense } = computeDashboardTotals([
      { amount: 1000, section: "PESSOAL", motor: "SANTANDER" },
      { amount: 400, section: "CASA", motor: "SANTANDER" },
      { amount: 999, section: "MAE", motor: "NUBANK_RATEIO" },
      { amount: -10, section: "PROFISSIONAL", motor: null },
    ]);
    expect(totalIncome).toBe(1200); // 1000 + 400/2
    expect(totalExpense).toBe(10);
  });

  it("motor ausente cai em MANUAL; lista vazia zera tudo", () => {
    expect(
      computeDashboardTotals([{ amount: -42, section: "PESSOAL", motor: null }]).statsByMotor,
    ).toEqual({ MANUAL: 42 });
    expect(computeDashboardTotals([])).toEqual({
      totalExpense: 0,
      totalIncome: 0,
      statsByMotor: {},
    });
  });

  it("effectiveAmount aceita Decimal-like (amount do Prisma)", () => {
    const decimalLike = { toString: () => "-200" };
    expect(effectiveAmount({ amount: decimalLike, section: "CASA" })).toBe(-100);
    expect(effectiveAmount({ amount: decimalLike, section: "PESSOAL" })).toBe(-200);
  });
});

// ===================================================
// FH-002 — Mapeamento Stakeholder → ExpenseSection
// (usado por invoiceRouter ao importar fatura)
// ===================================================
describe("[FH-002] mapStakeholderToSection", () => {
  it("mapeia SUB_PESSOAL → PESSOAL", () => {
    expect(mapStakeholderToSection("SUB_PESSOAL")).toBe("PESSOAL");
  });

  it("mapeia AP → CASA", () => {
    expect(mapStakeholderToSection("AP")).toBe("CASA");
  });

  it("mapeia TERCEIROS → TERCEIROS", () => {
    expect(mapStakeholderToSection("TERCEIROS")).toBe("TERCEIROS");
  });

  it("mapeia MAE → MAE", () => {
    expect(mapStakeholderToSection("MAE")).toBe("MAE");
  });

  it("default PESSOAL para undefined/null/desconhecido", () => {
    expect(mapStakeholderToSection(undefined)).toBe("PESSOAL");
    expect(mapStakeholderToSection(null)).toBe("PESSOAL");
    expect(mapStakeholderToSection("PENDING_TAG")).toBe("PESSOAL");
  });
});
