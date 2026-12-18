"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { trpc } from "../lib/trpc";

function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

function whenLabel(daysUntil: number): string {
  if (daysUntil === 0) return "hoje";
  if (daysUntil === 1) return "amanhã";
  return `em ${daysUntil} dias`;
}

function download(fileName: string, contentType: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: contentType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Próximos débitos automáticos + export de backup (issue #6). */
export function RecurringDebitsCard() {
  const { data: session } = useSession();
  const { data, isLoading } = trpc.recurringCharge.upcoming.useQuery(
    { windowDays: 30, alertDays: 3 },
    { enabled: !!session?.user },
  );
  const utils = trpc.useUtils();
  const [exporting, setExporting] = useState<"json" | "csv" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  if (!session?.user) return null;

  async function handleExport(kind: "json" | "csv") {
    setExporting(kind);
    setExportError(null);
    try {
      const file =
        kind === "json"
          ? await utils.backup.exportJson.fetch()
          : await utils.backup.exportTransactionsCsv.fetch();
      download(file.fileName, file.contentType, file.content);
    } catch {
      setExportError("Não foi possível gerar o arquivo. Tente de novo.");
    } finally {
      setExporting(null);
    }
  }

  return (
    <section
      aria-label="Recorrências e próximos débitos"
      className="bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200">
          Recorrências / próximos débitos
        </h2>
        {data && data.debits.length > 0 && (
          <span className="text-xs text-slate-400">
            próximos {data.windowDays} dias:{" "}
            <span className="font-semibold text-slate-200">
              {formatBRL(data.totalCents)}
            </span>
          </span>
        )}
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-400 mt-2">Carregando…</p>
      ) : !data || data.debits.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">
          Nenhum débito automático nos próximos 30 dias.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.debits.map((debit) => (
            <li
              key={`${debit.chargeId}-${debit.date}`}
              className="flex items-baseline justify-between gap-2 text-sm"
            >
              <span className="text-slate-200">
                {debit.description}
                {debit.installmentLabel && (
                  <span className="text-slate-400"> ({debit.installmentLabel})</span>
                )}
              </span>
              <span className="text-slate-400 whitespace-nowrap">
                {formatDate(debit.date)} ·{" "}
                <span className={debit.alert ? "text-amber-400 font-semibold" : ""}>
                  {whenLabel(debit.daysUntil)}
                </span>{" "}
                ·{" "}
                <span className="font-semibold text-slate-200">
                  {formatBRL(debit.amountCents)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
        <span className="text-xs text-slate-400">Backup dos seus dados:</span>
        <button
          type="button"
          onClick={() => handleExport("json")}
          disabled={exporting !== null}
          className="text-sm min-h-[44px] px-3 py-2 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          {exporting === "json" ? "Gerando…" : "Exportar JSON"}
        </button>
        <button
          type="button"
          onClick={() => handleExport("csv")}
          disabled={exporting !== null}
          className="text-sm min-h-[44px] px-3 py-2 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          {exporting === "csv" ? "Gerando…" : "Transações CSV"}
        </button>
        {exportError && <span className="text-xs text-rose-400">{exportError}</span>}
      </div>
    </section>
  );
}
