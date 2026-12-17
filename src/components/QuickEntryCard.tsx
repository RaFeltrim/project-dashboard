"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Entrada rápida ("-50 ifood") + gasto diário recomendado (issue #7). */
export function QuickEntryCard({ month, year }: { month: number; year: number }) {
  const { data: session } = useSession();
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const { data: budget } = trpc.quickEntry.dailyBudget.useQuery(
    { month, year },
    { enabled: !!session?.user },
  );
  const create = trpc.quickEntry.create.useMutation({
    onSuccess: (result) => {
      setText("");
      setFeedback(
        `Lançado: ${result.entry.kind === "INCOME" ? "+" : "-"}${formatBRL(result.entry.amountCents)} ${result.entry.description}`,
      );
      void utils.quickEntry.dailyBudget.invalidate();
      void utils.dashboard.invalidate();
    },
    onError: (error) => setFeedback(error.message),
  });

  if (!session?.user) return null;

  return (
    <section aria-label="Entrada rápida" className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm">
      <h2 className="text-sm font-semibold text-slate-200">Entrada rápida</h2>
      <div className="mt-3 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && text.trim() && !create.isPending) create.mutate({ text }); }}
          placeholder="-50 ifood · +2000 salario · 35,90 mercado #casa @maria"
          className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
          aria-label="Lançamento rápido"
        />
        <button
          type="button"
          disabled={!text.trim() || create.isPending}
          onClick={() => create.mutate({ text })}
          className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
        >
          Lançar
        </button>
      </div>
      {feedback ? <p className="text-sm text-slate-300 mt-2" role="status">{feedback}</p> : null}
      {budget ? (
        <p className="text-sm text-slate-400 mt-3">
          Gasto diário recomendado:{" "}
          <strong className={budget.overBudget ? "text-rose-400" : "text-emerald-400"}>
            {formatBRL(budget.perDayCents)}/dia
          </strong>{" "}
          ({formatBRL(budget.availableCents)} disponíveis em {budget.daysRemaining} dias
          {budget.overBudget ? " — mês estourado" : ""})
        </p>
      ) : null}
    </section>
  );
}
