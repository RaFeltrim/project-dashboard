"use client";

import { useState } from "react";
import { trpc } from "../../../lib/trpc";
import { useSession } from "next-auth/react";

import { MotorType } from "@prisma/client";

type SortBy = "date" | "description" | "amount" | "motor";
type SortOrder = "asc" | "desc";

export default function TransacoesPage() {
  const { data: session } = useSession();
  

  const [motorFilter, setMotorFilter] = useState<MotorType | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("date");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  const { data: transactions, refetch, isLoading } = trpc.transaction.getAll.useQuery(
    { 
      take: 100,
      motor: motorFilter !== "ALL" ? motorFilter : undefined,
      search,
      sortBy,
      sortOrder
    },
    { enabled: !!session?.user }
  );

  const deleteTransaction = trpc.transaction.delete.useMutation({
    onSuccess: () => refetch(),
  });

  const handleSort = (column: SortBy) => {
    if (sortBy === column) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortOrder("desc"); // Default to desc when changing column (makes sense for date/amount)
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-100 flex items-center gap-3">
          <span className="w-4 h-4 rounded-full bg-blue-500"></span>
          Gestão de Transações
        </h1>
        <p className="text-slate-400 mt-1">Histórico completo dos últimos lançamentos de todos os motores.</p>
      </div>

      {/* Barra de Filtros */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex w-full flex-col gap-4 sm:flex-row md:w-auto">
          <div>
            <label htmlFor="transacoes-motor" className="mb-1 block text-sm text-slate-300">Motor</label>
            <select
            id="transacoes-motor"
            value={motorFilter}
            onChange={(e) => setMotorFilter(e.target.value as MotorType | "ALL")}
            className="min-h-[44px] w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-base text-slate-200"
          >
            <option value="ALL">Todos os Motores</option>
            <option value="MERCADO_PAGO">Mercado Pago</option>
            <option value="SANTANDER">Santander</option>
            <option value="NUBANK_RATEIO">Nubank Mãe</option>
            <option value="CARTAO_TIA">Cartão Tia (AP)</option>
            </select>
          </div>
          <div className="w-full md:w-auto">
            <label htmlFor="transacoes-busca" className="mb-1 block text-sm text-slate-300">Buscar</label>
            <input
            id="transacoes-busca"
            type="text" 
            placeholder="Buscar por descrição..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-[44px] w-full md:w-64 bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-base text-slate-200"
            />
          </div>
        </div>
      </div>

      {/* Ordenação no mobile (a tabela ordenável é só desktop) */}
      <div className="md:hidden">
        <label htmlFor="transacoes-ordenar" className="mb-1 block text-sm text-slate-300">Ordenar por</label>
        <select
          id="transacoes-ordenar"
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [by, order] = e.target.value.split(":") as [SortBy, SortOrder];
            setSortBy(by);
            setSortOrder(order);
          }}
          className="min-h-[44px] w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-base text-slate-200"
        >
          <option value="date:desc">Data (mais recentes)</option>
          <option value="date:asc">Data (mais antigas)</option>
          <option value="amount:desc">Valor (maior)</option>
          <option value="amount:asc">Valor (menor)</option>
          <option value="description:asc">Descrição (A–Z)</option>
          <option value="motor:asc">Motor (A–Z)</option>
        </select>
      </div>

      {/* Mobile: lista em cards, sem rolagem horizontal */}
      <ul aria-label="Transações" className="space-y-3 md:hidden">
        {isLoading ? (
          <li className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center text-slate-400">Carregando transações...</li>
        ) : transactions?.items && transactions.items.length > 0 ? (
          transactions.items.map((tx) => (
            <li key={tx.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 break-words font-medium text-slate-200">{tx.rawDescription}</p>
                <span className={`shrink-0 px-2 py-1 rounded-md text-xs font-bold ${Number(tx.amount) > 0 ? 'bg-green-950/50 text-green-400' : 'bg-red-950/50 text-red-400'}`}>
                  R$ {Math.abs(Number(tx.amount)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                {new Date(tx.occurredAt).toLocaleDateString("pt-BR")} · {tx.motor}
              </p>
              <button
                type="button"
                onClick={() => deleteTransaction.mutate({ id: tx.id })}
                aria-label={`Excluir transação ${tx.rawDescription}`}
                className="mt-2 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md px-3 font-medium text-red-400 transition-colors hover:text-red-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                Excluir
              </button>
            </li>
          ))
        ) : (
          <li className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center text-slate-400">Nenhuma transação encontrada.</li>
        )}
      </ul>

      {/* Desktop: tabela completa */}
      <div className="hidden bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm text-slate-300">
            <thead className="text-xs uppercase bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th scope="col" aria-sort={sortBy === "date" ? (sortOrder === "asc" ? "ascending" : "descending") : undefined} className="px-2 py-2">
                  <button type="button" onClick={() => handleSort("date")} className="flex min-h-[44px] items-center rounded-md px-4 py-2 text-left uppercase hover:bg-slate-800/50">
                    Data {sortBy === "date" ? (sortOrder === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === "description" ? (sortOrder === "asc" ? "ascending" : "descending") : undefined} className="px-2 py-2">
                  <button type="button" onClick={() => handleSort("description")} className="flex min-h-[44px] items-center rounded-md px-4 py-2 text-left uppercase hover:bg-slate-800/50">
                    Descrição Original {sortBy === "description" ? (sortOrder === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === "amount" ? (sortOrder === "asc" ? "ascending" : "descending") : undefined} className="px-2 py-2">
                  <button type="button" onClick={() => handleSort("amount")} className="flex min-h-[44px] items-center rounded-md px-4 py-2 text-left uppercase hover:bg-slate-800/50">
                    Valor (R$) {sortBy === "amount" ? (sortOrder === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === "motor" ? (sortOrder === "asc" ? "ascending" : "descending") : undefined} className="px-2 py-2">
                  <button type="button" onClick={() => handleSort("motor")} className="flex min-h-[44px] items-center rounded-md px-4 py-2 text-left uppercase hover:bg-slate-800/50">
                    Motor {sortBy === "motor" ? (sortOrder === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                </th>
                <th scope="col" className="px-6 py-4">Ações</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                    Carregando transações...
                  </td>
                </tr>
              ) : transactions?.items && transactions.items.length > 0 ? (
                transactions.items.map((tx) => (
                  <tr key={tx.id} className="border-b border-slate-800 hover:bg-slate-800/50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      {new Date(tx.occurredAt).toLocaleDateString("pt-BR")}
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-200">
                      {tx.rawDescription}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded-md text-xs font-bold ${Number(tx.amount) > 0 ? 'bg-green-950/50 text-green-400' : 'bg-red-950/50 text-red-400'}`}>
                        R$ {Math.abs(Number(tx.amount)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="bg-slate-800 text-slate-300 px-2 py-1 rounded text-xs border border-slate-700">
                        {tx.motor}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => deleteTransaction.mutate({ id: tx.id })}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md px-3 font-medium text-red-400 transition-colors hover:text-red-300"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                    Nenhuma transação encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
