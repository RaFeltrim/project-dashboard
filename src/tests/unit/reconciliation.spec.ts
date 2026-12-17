import { describe, expect, it } from "vitest";
import { evaluateReconciliation } from "../../lib/ledger/reconciliation";

describe("evaluateReconciliation", () => {
  it("reconcilia quando a soma das linhas é exatamente o total oficial", () => {
    const r = evaluateReconciliation({
      statementTotalCents: 48204,
      lineAmountsCents: [100000, 22981, -74777],
      origin: "ORIGINAL",
    });
    expect(r.linesTotalCents).toBe(48204);
    expect(r.divergenceCents).toBe(0);
    expect(r.canReconcile).toBe(true);
    expect(r.blockReason).toBeNull();
  });

  it("estorno negativo entra na soma reduzindo o total", () => {
    const r = evaluateReconciliation({
      statementTotalCents: 10000,
      lineAmountsCents: [15000, -5000],
      origin: "ORIGINAL",
    });
    expect(r.canReconcile).toBe(true);
  });

  it("divergência de 1 centavo bloqueia", () => {
    const r = evaluateReconciliation({
      statementTotalCents: 48204,
      lineAmountsCents: [48203],
      origin: "ORIGINAL",
    });
    expect(r.divergenceCents).toBe(-1);
    expect(r.canReconcile).toBe(false);
    expect(r.blockReason).toBe("DIVERGENCE");
  });

  it("origem reconstruída nunca reconcilia, mesmo com soma exata", () => {
    const r = evaluateReconciliation({
      statementTotalCents: 10000,
      lineAmountsCents: [10000],
      origin: "RECONSTRUCTED",
    });
    expect(r.divergenceCents).toBe(0);
    expect(r.canReconcile).toBe(false);
    expect(r.blockReason).toBe("RECONSTRUCTED_ORIGIN");
  });

  it("sem total oficial não reconcilia", () => {
    const r = evaluateReconciliation({
      statementTotalCents: null,
      lineAmountsCents: [10000],
      origin: "ORIGINAL",
    });
    expect(r.divergenceCents).toBeNull();
    expect(r.canReconcile).toBe(false);
    expect(r.blockReason).toBe("MISSING_STATEMENT_TOTAL");
  });

  it("fatura zerada com linhas que se anulam reconcilia", () => {
    const r = evaluateReconciliation({
      statementTotalCents: 0,
      lineAmountsCents: [45923, -45923],
      origin: "ORIGINAL",
    });
    expect(r.canReconcile).toBe(true);
  });
});
