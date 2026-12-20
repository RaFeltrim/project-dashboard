/**
 * Household (casa compartilhada) — lógica pura, sem banco.
 * Dinheiro sempre em centavos (inteiro) para o rateio fechar exato.
 */

/** Rateio igual: resto de centavos vai 1 a 1 para os primeiros. */
export function splitEqualCents(totalCents: number, parts: number): number[] {
  if (!Number.isInteger(totalCents) || totalCents < 0) {
    throw new Error("totalCents deve ser inteiro >= 0");
  }
  if (!Number.isInteger(parts) || parts < 1) {
    throw new Error("parts deve ser inteiro >= 1");
  }
  const base = Math.floor(totalCents / parts);
  const remainder = totalCents - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < remainder ? 1 : 0));
}

export interface ShareSummaryInput {
  userId: string;
  amountDueCents: number;
  amountPaidCents: number | null;
}

export interface BillSummary {
  totalCents: number;
  paidCents: number;
  pendingCents: number;
  fullyPaid: boolean;
}

export function summarizeShares(shares: ShareSummaryInput[]): BillSummary {
  const totalCents = shares.reduce((acc, s) => acc + s.amountDueCents, 0);
  const paidCents = shares.reduce((acc, s) => acc + (s.amountPaidCents ?? 0), 0);
  return {
    totalCents,
    paidCents,
    pendingCents: Math.max(0, totalCents - paidCents),
    fullyPaid: shares.length > 0 && shares.every((s) => (s.amountPaidCents ?? 0) >= s.amountDueCents),
  };
}

/** YYYY-MM válido (mês 01-12). */
export function isValidBillingPeriod(period: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
}

export function currentBillingPeriod(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
