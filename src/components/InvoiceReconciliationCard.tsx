"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "pendente",
  PARSED: "lida",
  CONFIRMED: "confirmada",
  RECONCILED: "conciliada",
  ERROR: "erro",
};

/** Status de conciliação das faturas recentes (issue #11). */
export function InvoiceReconciliationCard() {
  const { data: session } = useSession();
  const { data, isLoading } = trpc.invoice.listRecent.useQuery(
    { limit: 5 },
    { enabled: !!session?.user },
  );

  if (!session?.user) return null;

  return (
    <section
      aria-label="Conciliação de faturas"
      className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm"
    >
      <h2 className="text-sm font-semibold text-slate-200">
        Conciliação de faturas
      </h2>
      {isLoading ? (
        <p className="text-sm text-slate-400 mt-2">Carregando…</p>
      ) : !data || data.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">Nenhuma fatura importada.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.map((invoice) => {
            const r = invoice.reconciliation;
            return (
              <li
                key={invoice.id}
                className="flex items-center justify-between gap-4 text-sm"
              >
                <span className="text-slate-200">
                  {invoice.billingPeriod ?? invoice.fileName ?? invoice.motor}
                  {invoice.origin === "RECONSTRUCTED" ? (
                    <span className="text-slate-500"> · reconstruída</span>
                  ) : null}
                  <span className="text-slate-500">
                    {" "}
                    · {STATUS_LABEL[invoice.status] ?? invoice.status}
                  </span>
                  {invoice.importBatch ? (
                    <span className="text-slate-500">
                      {" "}
                      · lote {invoice.importBatch.sourceType} #
                      {invoice.importBatch.contentSha256Short}
                    </span>
                  ) : null}
                </span>
                <span className="text-right">
                  {r.divergenceCents === null ? (
                    <span className="text-slate-400">sem total oficial</span>
                  ) : r.divergenceCents === 0 ? (
                    <span className="text-emerald-400 font-semibold">
                      {formatCents(r.linesTotalCents)} ✓
                    </span>
                  ) : (
                    <span className="text-amber-400 font-semibold">
                      divergência {formatCents(r.divergenceCents)}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
