import { describe, expect, it } from "vitest";
import { buildRiskQueue, type RiskSignals } from "../../lib/ledger/risks";

const base: RiskSignals = { goals: [], dues: [], invoices: [], people: [], upcomingDebitsCents: 0, availableCents: 0 };

describe("buildRiskQueue", () => {
  it("sem sinais -> fila vazia", () => { expect(buildRiskQueue(base)).toEqual([]); });
  it("ordena por severidade e depois valor", () => {
    const q = buildRiskQueue({ ...base,
      goals: [
        { categoryName: "Mercado", state: "ALERTA", spentCents: 9000, limitCents: 10000 },
        { categoryName: "Lazer", state: "ESTOURADO", spentCents: 15000, limitCents: 10000 },
      ],
      dues: [{ accountName: "Cartão X", daysUntilDue: 0 }],
      invoices: [{ label: "Nov", divergenceCents: -250, reconciled: false }],
      people: [{ name: "Maria", balanceCents: 60000 }, { name: "João", balanceCents: 1000 }],
      upcomingDebitsCents: 80000, availableCents: 10000,
    });
    expect(q.map((r) => r.kind)).toEqual([
      "DEBITO_SEM_SALDO", "META_ESTOURADA", "VENCIMENTO_PROXIMO",
      "CONCILIACAO_DIVERGENTE", "SALDO_PESSOA_ALTO", "META_ALERTA",
    ]);
    expect(q.every((r) => r.action.length > 0)).toBe(true);
  });
  it("fatura conciliada e vencimento distante não entram", () => {
    const q = buildRiskQueue({ ...base,
      dues: [{ accountName: "A", daysUntilDue: 10 }],
      invoices: [{ label: "Out", divergenceCents: 0, reconciled: true }],
    });
    expect(q).toEqual([]);
  });
});
