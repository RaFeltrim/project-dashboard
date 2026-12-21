import type { PrismaClient } from "@prisma/client";
import { computeDashboardTotals } from "../../lib/ledger/dashboard";
import { recommendedDailySpend, type DailyBudget } from "../../lib/ledger/quickEntry";

/**
 * Fonte única do gasto diário recomendado.
 *
 * Antes havia dois cálculos divergentes na Home: o card do dashboard usava
 * uma meta fixa de R$ 3.000 no código, enquanto a entrada rápida usava
 * renda − gastos − metas do mês. Agora dashboard e entrada rápida chamam
 * este serviço com o mesmo mês/ano e exibem o mesmo valor.
 *
 * Base: renda do mês − gastos do mês − metas ativas, dividido pelos dias
 * restantes do mês (incluindo hoje). MAE/TERCEIROS fora e CASA pela metade,
 * como nos demais totais pessoais (computeDashboardTotals).
 */

export interface MonthlyDailyBudget extends DailyBudget {
  incomeCents: number;
  spentCents: number;
  reservedCents: number;
  month: number;
  year: number;
}

export function daysRemainingInMonth(month: number, year: number, now = new Date()): number {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const isCurrent = now.getFullYear() === year && now.getMonth() === month;
  const isPast = year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth());
  if (isCurrent) return daysInMonth - now.getDate() + 1;
  return isPast ? 0 : daysInMonth;
}

type DailyBudgetPrisma = Pick<PrismaClient, "transaction" | "categoryGoal">;

export async function computeMonthlyDailyBudget(
  prisma: DailyBudgetPrisma,
  userId: string,
  month: number,
  year: number,
  now = new Date(),
): Promise<MonthlyDailyBudget> {
  const from = new Date(year, month, 1);
  const to = new Date(year, month + 1, 0, 23, 59, 59, 999);

  const [transactions, goals] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, occurredAt: { gte: from, lte: to } },
      select: { amount: true, section: true, motor: true },
    }),
    prisma.categoryGoal.findMany({
      where: { userId, isActive: true },
      select: { monthlyLimit: true },
    }),
  ]);

  const { totalIncome, totalExpense } = computeDashboardTotals(transactions);
  const incomeCents = Math.round(totalIncome * 100);
  const spentCents = Math.round(totalExpense * 100);
  const reservedCents = goals.reduce(
    (sum, g) => sum + Math.round(Number(g.monthlyLimit) * 100),
    0,
  );
  const daysRemaining = daysRemainingInMonth(month, year, now);

  return {
    incomeCents,
    spentCents,
    reservedCents,
    month,
    year,
    ...recommendedDailySpend({ incomeCents, spentCents, reservedCents, daysRemaining }),
  };
}
