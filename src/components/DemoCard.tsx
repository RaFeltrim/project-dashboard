"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Prévia da demo sanitizada (issue #4) — dados fictícios, somente leitura. */
export function DemoCard() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const { data } = trpc.demo.dataset.useQuery(undefined, { enabled: open });
  if (!session?.user) return null;
  const net = data?.transactions.reduce((s, t) => s + t.amountCents, 0) ?? 0;
  return (
    <section aria-label="Demo sanitizada" className="bg-slate-900 border border-dashed border-slate-700 p-4 rounded-xl shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200">Demo pública (dados fictícios)</h2>
        <button type="button" onClick={() => setOpen((v) => !v)}
          className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium min-h-[44px] px-4 py-2 rounded-lg">
          {open ? "Ocultar" : "Pré-visualizar"}
        </button>
      </div>
      {open && data ? (
        <div className="text-sm text-slate-400 mt-2 space-y-1">
          <p>{data.ownerName} · {data.accounts.length} contas · {data.transactions.length} lançamentos · saldo {formatBRL(net)}</p>
          <p>Nenhum dado real: seed determinística + sanitização testadas. Rota pública /demo aguarda decisão.</p>
        </div>
      ) : null}
    </section>
  );
}
