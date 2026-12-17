"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

const SEVERITY_STYLE = {
  CRITICO: "border-rose-700 bg-rose-950/40 text-rose-300",
  ALTO: "border-amber-700 bg-amber-950/40 text-amber-300",
  MEDIO: "border-slate-700 bg-slate-800/60 text-slate-300",
} as const;

/** Fila de riscos priorizada com ação sugerida (issue #2). */
export function RiskQueueCard({ month, year }: { month: number; year: number }) {
  const { data: session } = useSession();
  const { data, isLoading } = trpc.risks.queue.useQuery({ month, year }, { enabled: !!session?.user });
  if (!session?.user) return null;
  return (
    <section aria-label="Fila de riscos" className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm">
      <h2 className="text-sm font-semibold text-slate-200">Riscos e próximas ações</h2>
      {isLoading ? <p className="text-sm text-slate-400 mt-2">Carregando…</p>
        : !data || data.length === 0 ? <p className="text-sm text-emerald-400 mt-2">Nenhum risco detectado no recorte. ✅</p>
        : (
          <ul className="mt-3 space-y-2">
            {data.map((risk, i) => (
              <li key={`${risk.kind}-${i}`} className={`border rounded-lg p-3 text-sm ${SEVERITY_STYLE[risk.severity]}`}>
                <p className="font-medium">{risk.title}</p>
                <p className="opacity-80 mt-0.5">{risk.detail}</p>
                <p className="mt-1">→ {risk.action}</p>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
