"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Totais por tag de projeto (mês selecionado). Multi-tag não duplica o total geral. */
export function ProjectTagsCard({ month, year }: { month: number; year: number }) {
  const { data: session } = useSession();
  const from = new Date(year, month, 1);
  const to = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const { data, isLoading } = trpc.tag.totals.useQuery(
    { from, to },
    { enabled: !!session?.user },
  );

  if (!session?.user) return null;

  const activeTags = data?.tags.filter((tag) => tag.count > 0) ?? [];

  return (
    <section
      aria-label="Projetos e tags"
      className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm"
    >
      <h2 className="text-sm font-semibold text-slate-200">Projetos / tags</h2>
      {isLoading ? (
        <p className="text-sm text-slate-400 mt-2">Carregando…</p>
      ) : !data || data.tags.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">
          Nenhuma tag criada. Tags agrupam gastos de um projeto entre cartões e meses.
        </p>
      ) : activeTags.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">
          Nenhum gasto marcado com tag neste mês.
        </p>
      ) : (
        <>
          <ul className="mt-3 flex flex-wrap gap-2">
            {activeTags.map((tag) => (
              <li
                key={tag.id}
                className="flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-sm text-slate-200"
              >
                {tag.color ? (
                  <span
                    aria-hidden
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: tag.color }}
                  />
                ) : null}
                {tag.name}
                <span className="font-semibold">{formatBRL(tag.totalCents)}</span>
                <span className="text-xs text-slate-400">
                  {tag.count} {tag.count === 1 ? "item" : "itens"}
                </span>
              </li>
            ))}
          </ul>
          {data.untaggedCount > 0 ? (
            <p className="mt-2 text-xs text-slate-400">
              Sem tag no mês: {formatBRL(data.untaggedTotalCents)} ({data.untaggedCount}{" "}
              {data.untaggedCount === 1 ? "item" : "itens"})
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
