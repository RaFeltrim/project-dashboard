"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Saldo cumulativo por pessoa no mês selecionado.
 * Positivo = pessoa deve a você; negativo = crédito dela.
 */
export function StakeholderBalanceCard({
  month,
  year,
}: {
  month: number; // 0-11
  year: number;
}) {
  const { data: session } = useSession();
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const { data, isLoading } = trpc.settlement.balances.useQuery(
    { month: monthKey },
    { enabled: !!session?.user },
  );

  if (!session?.user) return null;

  const rows = (data ?? []).filter(
    (row) =>
      row.finalBalanceCents !== 0 ||
      row.dueInMonthCents !== 0 ||
      row.settledInMonthCents !== 0,
  );

  return (
    <section
      aria-label="Saldo por pessoa"
      className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm"
    >
      <h2 className="text-sm font-semibold text-slate-200">Saldo por pessoa</h2>
      {isLoading ? (
        <p className="text-sm text-slate-400 mt-2">Carregando…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">
          Nenhum saldo ou acerto neste mês.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((row) => (
            <li
              key={row.stakeholder.id}
              className="flex items-center justify-between gap-4 text-sm"
            >
              <span className="text-slate-200">{row.stakeholder.name}</span>
              <span
                className={
                  row.finalBalanceCents > 0
                    ? "text-emerald-400 font-semibold"
                    : row.finalBalanceCents < 0
                      ? "text-amber-400 font-semibold"
                      : "text-slate-400"
                }
              >
                {formatCents(row.finalBalanceCents)}
                <span className="text-slate-500 font-normal">
                  {row.finalBalanceCents > 0
                    ? " a receber"
                    : row.finalBalanceCents < 0
                      ? " de crédito"
                      : " quitado"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
