/**
 * Agregações do dashboard — lógica pura extraída de
 * src/server/routers/dashboard.ts para ser testável sem tRPC/Prisma.
 * Valores em reais (Float), como no router original.
 */

export interface DashboardTransaction {
  amount: number | string | { toString(): string }; // Decimal do Prisma incluso
  section: string;
  motor?: string | null;
}

/**
 * Valor efetivo para o usuário: despesas da CASA são rateadas 50/50,
 * então só metade entra nos totais pessoais.
 */
export function effectiveAmount(t: Pick<DashboardTransaction, "amount" | "section">): number {
  const val = Number(t.amount);
  return t.section === "CASA" ? val / 2 : val;
}

const EXCLUDED_SECTIONS = new Set(["MAE", "TERCEIROS"]);

export interface DashboardTotals {
  totalExpense: number;
  totalIncome: number;
  statsByMotor: Record<string, number>;
}

/**
 * Totais do dashboard: MAE e TERCEIROS nunca entram (são gastos de
 * terceiros acompanhados à parte); CASA entra pela metade.
 */
export function computeDashboardTotals(transactions: DashboardTransaction[]): DashboardTotals {
  const own = transactions.filter((t) => !EXCLUDED_SECTIONS.has(t.section));

  const totalExpense = own
    .filter((t) => effectiveAmount(t) < 0)
    .reduce((acc, t) => acc + Math.abs(effectiveAmount(t)), 0);

  const totalIncome = own
    .filter((t) => effectiveAmount(t) > 0)
    .reduce((acc, t) => acc + effectiveAmount(t), 0);

  const statsByMotor: Record<string, number> = {};
  own
    .filter((t) => effectiveAmount(t) < 0)
    .forEach((t) => {
      const m = t.motor || "MANUAL";
      statsByMotor[m] = (statsByMotor[m] || 0) + Math.abs(effectiveAmount(t));
    });

  return { totalExpense, totalIncome, statsByMotor };
}

/**
 * Mapeia o stakeholder vindo da fatura (categoryName) para a seção da
 * transação. Desconhecido/ausente cai em PESSOAL.
 */
const STAKEHOLDER_TO_SECTION: Record<string, string> = {
  AP: "CASA",
  TERCEIROS: "TERCEIROS",
  MAE: "MAE",
  SUB_PESSOAL: "PESSOAL",
};

export function mapStakeholderToSection(categoryName?: string | null): string {
  return STAKEHOLDER_TO_SECTION[categoryName ?? ""] ?? "PESSOAL";
}
