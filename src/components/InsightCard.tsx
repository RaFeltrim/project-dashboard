"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

/** Insight determinístico explicável + copiar resumo (issue #3). */
export function InsightCard({ month, year }: { month: number; year: number }) {
  const { data: session } = useSession();
  const [copied, setCopied] = useState<string | null>(null);
  const { data } = trpc.insight.monthly.useQuery({ month, year }, { enabled: !!session?.user });
  if (!session?.user) return null;

  async function copySummary() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.summaryText);
      setCopied("Resumo copiado ✅");
    } catch {
      // Fallback: textarea temporário + execCommand (navegadores sem Clipboard API).
      const ta = document.createElement("textarea");
      ta.value = data.summaryText;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(ok ? "Resumo copiado ✅" : "Não foi possível copiar automaticamente.");
    }
  }

  return (
    <section aria-label="Insight do mês" className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200">Insight do mês</h2>
        <button type="button" onClick={copySummary} disabled={!data}
          className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-sm font-medium min-h-[44px] px-4 py-2 rounded-lg">
          Copiar resumo
        </button>
      </div>
      {data ? (
        <>
          <p className="text-sm text-slate-100 mt-2">{data.headline}</p>
          <ul className="mt-2 space-y-1 text-sm text-slate-400">
            {data.evidence.map((e) => <li key={e}>· {e}</li>)}
          </ul>
          {copied ? <p className="text-xs text-emerald-400 mt-2" role="status">{copied}</p> : null}
        </>
      ) : <p className="text-sm text-slate-400 mt-2">Carregando…</p>}
    </section>
  );
}
