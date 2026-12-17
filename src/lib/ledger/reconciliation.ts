/**
 * Conciliação de fatura — lógica pura, sem banco.
 *
 * Regra (issue #11): uma invoice só pode ir para RECONCILED quando
 * 1. o total oficial (Invoice.totalAmount) está informado,
 * 2. a soma das linhas vinculadas é EXATAMENTE o total oficial
 *    (divergência de 1 centavo já bloqueia), e
 * 3. a origem é ORIGINAL — mês reconstruído sem documento original
 *    nunca concilia, mesmo com soma exata.
 *
 * Tudo em centavos inteiros; valores na mesma convenção de sinal dos
 * lançamentos do motor (estorno negativo entra na soma reduzindo o total).
 */

export type InvoiceOriginValue = "ORIGINAL" | "RECONSTRUCTED";

export interface ReconciliationInput {
  /** Total oficial da fatura em centavos; null = não informado. */
  statementTotalCents: number | null;
  /** Valores das transações vinculadas, em centavos, com sinal. */
  lineAmountsCents: number[];
  origin: InvoiceOriginValue;
}

export type ReconciliationBlockReason =
  | "MISSING_STATEMENT_TOTAL"
  | "DIVERGENCE"
  | "RECONSTRUCTED_ORIGIN";

export interface ReconciliationResult {
  statementTotalCents: number | null;
  linesTotalCents: number;
  lineCount: number;
  /** linhas - total oficial; null sem total oficial. */
  divergenceCents: number | null;
  canReconcile: boolean;
  blockReason: ReconciliationBlockReason | null;
}

export function evaluateReconciliation(
  input: ReconciliationInput,
): ReconciliationResult {
  const linesTotalCents = input.lineAmountsCents.reduce((a, b) => a + b, 0);
  const divergenceCents =
    input.statementTotalCents === null
      ? null
      : linesTotalCents - input.statementTotalCents;

  let blockReason: ReconciliationBlockReason | null = null;
  if (input.origin === "RECONSTRUCTED") {
    blockReason = "RECONSTRUCTED_ORIGIN";
  } else if (input.statementTotalCents === null) {
    blockReason = "MISSING_STATEMENT_TOTAL";
  } else if (divergenceCents !== 0) {
    blockReason = "DIVERGENCE";
  }

  return {
    statementTotalCents: input.statementTotalCents,
    linesTotalCents,
    lineCount: input.lineAmountsCents.length,
    divergenceCents,
    canReconcile: blockReason === null,
    blockReason,
  };
}
