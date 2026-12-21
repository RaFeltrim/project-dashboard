import { describe, expect, it } from "vitest";
import {
  computeMonthlyDailyBudget,
  daysRemainingInMonth,
} from "../../server/services/dailyBudget";

/**
 * Fonte única do gasto diário recomendado: dashboard e entrada rápida
 * chamam computeMonthlyDailyBudget com o mesmo mês/ano. Antes o card da
 * Home usava meta fixa de R$ 3.000 e divergia da entrada rápida.
 */

function fakePrisma(transactions: unknown[], goals: unknown[] = []) {
  return {
    transaction: { findMany: async () => transactions },
    categoryGoal: { findMany: async () => goals },
  } as never;
}

describe("computeMonthlyDailyBudget", () => {
  it("renda − gastos − metas dividido pelos dias restantes", async () => {
    const prisma = fakePrisma(
      [
        { amount: 3000, section: "PESSOAL", motor: "SANTANDER" },
        { amount: -1000, section: "PESSOAL", motor: "SANTANDER" },
      ],
      [{ monthlyLimit: 500 }],
    );
    // 21/12/2026: 11 dias restantes incluindo hoje.
    const b = await computeMonthlyDailyBudget(prisma, "u1", 11, 2026, new Date(2026, 11, 21));
    expect(b.incomeCents).toBe(300000);
    expect(b.spentCents).toBe(100000);
    expect(b.reservedCents).toBe(50000);
    expect(b.availableCents).toBe(150000);
    expect(b.daysRemaining).toBe(11);
    expect(b.perDayCents).toBe(Math.floor(150000 / 11));
    expect(b.overBudget).toBe(false);
  });

  it("MAE/TERCEIROS fora e CASA pela metade, como os totais pessoais", async () => {
    const prisma = fakePrisma([
      { amount: 2000, section: "PESSOAL", motor: null },
      { amount: -400, section: "CASA", motor: null },
      { amount: -999, section: "MAE", motor: null },
      { amount: -888, section: "TERCEIROS", motor: null },
    ]);
    const b = await computeMonthlyDailyBudget(prisma, "u1", 11, 2026, new Date(2026, 11, 21));
    expect(b.spentCents).toBe(20000); // só metade da CASA
    expect(b.availableCents).toBe(180000);
  });

  it("sem renda no mês não inventa meta fixa: disponível negativo, diário zero", async () => {
    const prisma = fakePrisma([{ amount: -100, section: "PESSOAL", motor: null }]);
    const b = await computeMonthlyDailyBudget(prisma, "u1", 11, 2026, new Date(2026, 11, 21));
    expect(b.availableCents).toBe(-10000);
    expect(b.perDayCents).toBe(0);
    expect(b.overBudget).toBe(true);
  });

  it("mesmo mês/ano e mesmos dados = mesmo valor para os dois cards", async () => {
    const prisma = fakePrisma([{ amount: 2500, section: "PESSOAL", motor: null }]);
    const now = new Date(2026, 11, 21);
    const a = await computeMonthlyDailyBudget(prisma, "u1", 11, 2026, now);
    const c = await computeMonthlyDailyBudget(prisma, "u1", 11, 2026, now);
    expect(a.perDayCents).toBe(c.perDayCents);
    expect(a.availableCents).toBe(c.availableCents);
  });
});

describe("daysRemainingInMonth", () => {
  it("mês corrente inclui hoje; passado zera; futuro é o mês inteiro", () => {
    const now = new Date(2026, 11, 21);
    expect(daysRemainingInMonth(11, 2026, now)).toBe(11);
    expect(daysRemainingInMonth(10, 2026, now)).toBe(0);
    expect(daysRemainingInMonth(0, 2027, now)).toBe(31);
  });
});
