"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

function daysLabel(days: number): string {
  if (days === 0) return "hoje";
  if (days === 1) return "amanhã";
  return `em ${days} dias`;
}

/** Próximos fechamentos e vencimentos das contas/cartões ativos. */
export function UpcomingDuesCard() {
  const { data: session } = useSession();
  const { data, isLoading } = trpc.fundingSource.upcomingDues.useQuery(
    { withinDays: 31 },
    { enabled: !!session?.user },
  );

  if (!session?.user) return null;

  return (
    <section
      aria-label="Próximos vencimentos"
      className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm"
    >
      <h2 className="text-sm font-semibold text-slate-200">Próximos vencimentos</h2>
      {isLoading ? (
        <p className="text-sm text-slate-400 mt-2">Carregando…</p>
      ) : !data || data.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">
          Nenhuma conta com fechamento/vencimento configurado.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.map((source) => (
            <li
              key={source.id}
              className="flex items-center justify-between gap-4 text-sm"
            >
              <span className="text-slate-200">
                {source.name}
                {source.holderName ? (
                  <span className="text-slate-500"> · {source.holderName}</span>
                ) : null}
                {source.lastFour ? (
                  <span className="text-slate-500"> ····{source.lastFour}</span>
                ) : null}
              </span>
              <span className="text-right">
                {source.dueInfo.nextDueDate && source.dueInfo.daysToDue !== null ? (
                  <span
                    className={
                      source.dueInfo.daysToDue <= 3
                        ? "text-amber-400 font-semibold"
                        : "text-slate-200"
                    }
                  >
                    vence {formatDate(source.dueInfo.nextDueDate)} (
                    {daysLabel(source.dueInfo.daysToDue)})
                  </span>
                ) : null}
                {source.dueInfo.nextClosingDate && source.dueInfo.daysToClosing !== null ? (
                  <span className="block text-xs text-slate-500">
                    fecha {formatDate(source.dueInfo.nextClosingDate)} (
                    {daysLabel(source.dueInfo.daysToClosing)})
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
