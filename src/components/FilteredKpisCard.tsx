"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** KPIs derivados dos filtros de conta/tag (issue #1). */
export function FilteredKpisCard({ month, year }: { month: number; year: number }) {
  const { data: session } = useSession();
  const [fundingSourceId, setFundingSourceId] = useState<string>("");
  const [tagSlug, setTagSlug] = useState("");
  const { data: accounts } = trpc.fundingSource.getAll.useQuery(undefined, { enabled: !!session?.user });
  const { data: kpis } = trpc.kpis.filtered.useQuery(
    { month, year, fundingSourceId: fundingSourceId || null, tagSlug: tagSlug.trim() || null },
    { enabled: !!session?.user },
  );
  if (!session?.user) return null;
  return (
    <section aria-label="KPIs filtrados" className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm">
      <h2 className="text-sm font-semibold text-slate-200">KPIs do recorte</h2>
      <div className="mt-3 flex flex-wrap gap-3">
        <div>
          <label htmlFor="kpis-conta" className="mb-1 block text-sm text-slate-300">Conta</label>
          <select id="kpis-conta" value={fundingSourceId} onChange={(e) => setFundingSourceId(e.target.value)}
            className="min-h-[44px] bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100">
          <option value="">Todas as contas</option>
          {(accounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="kpis-tag" className="mb-1 block text-sm text-slate-300">Tag</label>
          <input id="kpis-tag" value={tagSlug} onChange={(e) => setTagSlug(e.target.value)} placeholder="tag (ex.: casa)"
            className="min-h-[44px] bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-400" />
        </div>
      </div>
      {kpis ? (
        <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div><dt className="text-slate-400">Receitas</dt><dd className="text-emerald-400 font-medium">{formatBRL(kpis.incomeCents)}</dd></div>
          <div><dt className="text-slate-400">Despesas</dt><dd className="text-rose-400 font-medium">{formatBRL(kpis.expenseCents)}</dd></div>
          <div><dt className="text-slate-400">Saldo</dt><dd className="text-slate-100 font-medium">{formatBRL(kpis.netCents)}</dd></div>
          <div><dt className="text-slate-400">Poupança</dt><dd className="text-slate-100 font-medium">{kpis.savingsRatePct === null ? "—" : `${kpis.savingsRatePct}%`}</dd></div>
          <div><dt className="text-slate-400">Lançamentos</dt><dd className="text-slate-100">{kpis.count}</dd></div>
          <div><dt className="text-slate-400">Despesa média</dt><dd className="text-slate-100">{formatBRL(kpis.avgExpenseCents)}</dd></div>
          <div><dt className="text-slate-400">Maior despesa</dt><dd className="text-slate-100">{formatBRL(kpis.largestExpenseCents)}</dd></div>
        </dl>
      ) : <p className="text-sm text-slate-400 mt-2">Carregando…</p>}
    </section>
  );
}
