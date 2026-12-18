/**
 * Parcelamento (Motor 4) e filtros de listagem de transações — lógica
 * pura extraída de src/server/routers/transaction.ts para ser testável
 * sem tRPC/Prisma.
 */

export interface InstallmentsInput {
  description: string;
  amount: number;
  installments: number;
  startMonth: number; // 0-11
  startYear: number;
  dayOfMonth: number;
  motor: string;
}

export interface InstallmentTransaction<M extends string = string> {
  userId: string;
  motor: M;
  section: "CASA";
  rawDescription: string;
  normalizedDescription: string;
  amount: number;
  occurredAt: Date;
  status: "POSTED";
}

/**
 * Gera as transações das parcelas: uma por mês a partir de
 * startMonth/startYear, sempre despesa (amount negativo) na seção CASA
 * (default do Motor 4 — despesas do apartamento).
 */
export function buildInstallmentTransactions<M extends string>(
  input: Omit<InstallmentsInput, "motor"> & { motor: M },
  userId: string,
): InstallmentTransaction<M>[] {
  const txs: InstallmentTransaction<M>[] = [];
  for (let i = 0; i < input.installments; i++) {
    const date = new Date(Date.UTC(input.startYear, input.startMonth + i, input.dayOfMonth, 12, 0, 0));
    txs.push({
      userId,
      motor: input.motor,
      section: "CASA",
      rawDescription: `${input.description} ${i + 1}/${input.installments}`,
      normalizedDescription: input.description,
      amount: -Math.abs(input.amount),
      occurredAt: date,
      status: "POSTED",
    });
  }
  return txs;
}

export interface TransactionListInput {
  motor?: string;
  search?: string;
  sortBy: "date" | "description" | "amount" | "motor";
  sortOrder: "asc" | "desc";
}

export interface TransactionListQuery {
  where: {
    OR: Array<{ userId: string } | { section: "CASA" }>;
    motor?: string;
    rawDescription?: { contains: string; mode: "insensitive" };
  };
  orderBy: Record<string, "asc" | "desc">;
}

/**
 * Monta where/orderBy da listagem: transações do usuário + CASA
 * (compartilhada), filtro opcional por motor e busca case-insensitive
 * na descrição.
 */
export function buildTransactionListQuery(
  input: TransactionListInput,
  userId: string,
): TransactionListQuery {
  let orderBy: Record<string, "asc" | "desc"> = {};
  if (input.sortBy === "date") orderBy = { occurredAt: input.sortOrder };
  else if (input.sortBy === "description") orderBy = { rawDescription: input.sortOrder };
  else if (input.sortBy === "amount") orderBy = { amount: input.sortOrder };
  else if (input.sortBy === "motor") orderBy = { motor: input.sortOrder };

  const where: TransactionListQuery["where"] = {
    OR: [{ userId }, { section: "CASA" }],
  };
  if (input.motor) {
    where.motor = input.motor;
  }
  if (input.search && input.search.trim() !== "") {
    where.rawDescription = { contains: input.search, mode: "insensitive" };
  }

  return { where, orderBy };
}
