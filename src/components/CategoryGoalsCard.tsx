"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

const STATE_STYLES = {
  OK: { bar: "bg-emerald-500", label: "text-emerald-400", text: "dentro da meta" },
  ALERTA: { bar: "bg-amber-500", label: "text-amber-400", text: "perto do limite" },
  ESTOURADO: { bar: "bg-rose-500", label: "text-rose-400", text: "meta estourada" },
} as const;

/** Metas mensais por categoria com alerta e projeção (issue #5). */
export function CategoryGoalsCard({ month, year }: { month: number; year: number }) {
  const { data: session } = useSession();
  const { data, isLoading } = trpc.goal.progress.useQuery(
    { month, year },
    { enabled: !!session?.user },
  );

  if (!session?.user) return null;

  return (
    <section
      aria-label="Metas do mês"
      className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm"
    >
      <h2 className="text-sm font-semibold text-slate-200">Metas do mês</h2>
      {isLoading ? (
        <p className="text-sm text-slate-400 mt-2">Carregando…</p>
      ) : !data || data.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">
          Nenhuma meta ativa. Defina um limite mensal por categoria para receber alertas
          antes de estourar.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {data.map((goal) => {
            const style = STATE_STYLES[goal.state];
            return (
              <li key={goal.id}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="text-slate-200">
                    {goal.category.icon ? `${goal.category.icon} ` : ""}
                    {goal.category.name}
                  </span>
                  <span className="text-slate-400">
                    <span className="font-semibold text-slate-200">
                      {formatBRL(goal.spentCents)}
                    </span>{" "}
                    de {formatBRL(goal.limitCents)} ({goal.pct.toLocaleString("pt-BR")}%)
                  </span>
                </div>
                <div
                  className="mt-1 h-2 rounded-full bg-slate-800"
                  role="progressbar"
                  aria-valuenow={Math.min(goal.pct, 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Meta ${goal.category.name}: ${style.text}`}
                >
                  <div
                    className={`h-2 rounded-full ${style.bar}`}
                    style={{ width: `${Math.min(goal.pct, 100)}%` }}
                  />
                </div>
                <p className={`mt-1 text-xs ${style.label}`}>
                  {goal.state === "ESTOURADO"
                    ? `Estourou ${formatBRL(-goal.remainingCents)}`
                    : `Restam ${formatBRL(goal.remainingCents)}`}
                  {" · projeção do mês: "}
                  {formatBRL(goal.projectedCents)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
