"use client";

import { trpc } from "../../../lib/trpc";
import { useSession } from "next-auth/react";

export default function FontesPage() {
  const { data: session } = useSession();
  const { data: sources, isLoading, error } = trpc.fundingSource.getAll.useQuery(undefined, {
    enabled: !!session?.user,
  });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-100">Contas</h1>
        <p className="text-slate-400 mt-1">Fontes de financiamento cadastradas.</p>
      </div>
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
        {isLoading ? (
          <p className="text-slate-400 text-sm">Carregando...</p>
        ) : error ? (
          <p className="text-red-400 text-sm">Erro ao carregar contas: {error.message}</p>
        ) : sources && sources.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sources.map((s) => (
              <div key={s.id} className="bg-slate-950 border border-slate-800 p-4 rounded-lg">
                <p className="font-medium text-slate-200">{s.name}</p>
                <p className="text-xs text-slate-400 mt-1">{s.type}{s.lastFour ? ` •••• ${s.lastFour}` : ""}</p>
                {(s.closingDay || s.dueDay) && (
                  <p className="text-xs text-slate-400 mt-2">
                    {s.closingDay ? `Fecha dia ${s.closingDay}` : ""}
                    {s.closingDay && s.dueDay ? " · " : ""}
                    {s.dueDay ? `Vence dia ${s.dueDay}` : ""}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-slate-400 text-sm">Nenhuma conta encontrada.</p>
        )}
      </div>
    </div>
  );
}
