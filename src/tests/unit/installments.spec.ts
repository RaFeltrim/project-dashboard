import { describe, it, expect } from "vitest";
import {
  buildInstallmentTransactions,
  buildTransactionListQuery,
} from "../../lib/ledger/installments";

// ===================================================
// FH-005 — Motor 4: Parcelamento — Geração de Datas
// Testa src/lib/ledger/installments.ts (usado por
// transactionRouter.createInstallments). Antes este
// arquivo reimplementava a lógica inline (tautológico).
// ===================================================

const base = {
  description: "Geladeira",
  amount: 200,
  installments: 3,
  startMonth: 8, // Setembro (0-based)
  startYear: 2026,
  dayOfMonth: 10,
  motor: "CARTAO_TIA",
};

describe("[FH-005] buildInstallmentTransactions", () => {
  it("gera 3 parcelas em meses consecutivos com descrição i/n", () => {
    const txs = buildInstallmentTransactions(base, "user-1");
    expect(txs.map((t) => t.occurredAt.getUTCMonth())).toEqual([8, 9, 10]);
    expect(txs.map((t) => t.rawDescription)).toEqual([
      "Geladeira 1/3",
      "Geladeira 2/3",
      "Geladeira 3/3",
    ]);
    expect(txs.every((t) => t.normalizedDescription === "Geladeira")).toBe(true);
  });

  it("mantém o dia do mês em todas as parcelas", () => {
    const txs = buildInstallmentTransactions(
      { ...base, installments: 5, dayOfMonth: 15 },
      "user-1",
    );
    expect(txs.every((t) => t.occurredAt.getUTCDate() === 15)).toBe(true);
  });

  it("incrementa o ano ao ultrapassar Dezembro", () => {
    const txs = buildInstallmentTransactions({ ...base, startMonth: 11 }, "user-1");
    expect(txs.map((t) => [t.occurredAt.getUTCFullYear(), t.occurredAt.getUTCMonth()])).toEqual([
      [2026, 11],
      [2027, 0],
      [2027, 1],
    ]);
  });

  it("amount sempre negativo (despesa), mesmo se vier positivo ou negativo", () => {
    expect(buildInstallmentTransactions(base, "u")[0].amount).toBe(-200);
    expect(buildInstallmentTransactions({ ...base, amount: -200 }, "u")[0].amount).toBe(-200);
  });

  it("1 parcela para compra à vista; seção CASA, status POSTED, dono correto", () => {
    const txs = buildInstallmentTransactions({ ...base, installments: 1 }, "user-9");
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({
      userId: "user-9",
      motor: "CARTAO_TIA",
      section: "CASA",
      status: "POSTED",
      rawDescription: "Geladeira 1/1",
    });
  });
});

// ===================================================
// FH-004 — Filtros de Transações
// Testa buildTransactionListQuery (transactionRouter.getAll).
// ===================================================
describe("[FH-004] buildTransactionListQuery", () => {
  it("escopo base: transações do usuário + CASA compartilhada", () => {
    const { where } = buildTransactionListQuery(
      { sortBy: "date", sortOrder: "desc" },
      "user-1",
    );
    expect(where.OR).toEqual([{ userId: "user-1" }, { section: "CASA" }]);
    expect(where.motor).toBeUndefined();
    expect(where.rawDescription).toBeUndefined();
  });

  it("filtra por motor quando informado", () => {
    const { where } = buildTransactionListQuery(
      { motor: "SANTANDER", sortBy: "date", sortOrder: "desc" },
      "user-1",
    );
    expect(where.motor).toBe("SANTANDER");
  });

  it("busca por descrição é case-insensitive; busca vazia não filtra", () => {
    const { where } = buildTransactionListQuery(
      { search: "amazon", sortBy: "date", sortOrder: "desc" },
      "user-1",
    );
    expect(where.rawDescription).toEqual({ contains: "amazon", mode: "insensitive" });

    const empty = buildTransactionListQuery(
      { search: "   ", sortBy: "date", sortOrder: "desc" },
      "user-1",
    );
    expect(empty.where.rawDescription).toBeUndefined();
  });

  it("ordenação por amount/data/descrição/motor", () => {
    expect(
      buildTransactionListQuery({ sortBy: "amount", sortOrder: "desc" }, "u").orderBy,
    ).toEqual({ amount: "desc" });
    expect(
      buildTransactionListQuery({ sortBy: "date", sortOrder: "asc" }, "u").orderBy,
    ).toEqual({ occurredAt: "asc" });
    expect(
      buildTransactionListQuery({ sortBy: "description", sortOrder: "asc" }, "u").orderBy,
    ).toEqual({ rawDescription: "asc" });
    expect(
      buildTransactionListQuery({ sortBy: "motor", sortOrder: "desc" }, "u").orderBy,
    ).toEqual({ motor: "desc" });
  });
});
