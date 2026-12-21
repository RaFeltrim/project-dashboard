"use client";

import Link from "next/link";
import { trpc } from "../../../lib/trpc";

function brl(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const cardCls = "bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-4";
const linkCls =
  "inline-flex min-h-[44px] items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300";

export default function NotificacoesPage() {
  const notifications = trpc.household.notifications.useQuery();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-100">Notificações</h1>
        <p className="text-slate-400 mt-1">Uma coisa por vez: o que precisa de você agora.</p>
      </div>

      {notifications.isLoading && <p className="text-slate-400 text-sm">Carregando…</p>}
      {notifications.isError && (
        <p className="text-sm text-amber-300" role="alert">
          Não deu para carregar as notificações.{" "}
          <button className="underline" onClick={() => notifications.refetch()}>
            Tentar de novo
          </button>
        </p>
      )}

      {notifications.data && notifications.data.count === 0 && (
        <section className={cardCls}>
          <p className="text-slate-300">Nada pendente. 🎉</p>
        </section>
      )}

      {notifications.data?.debt.map((d) => (
        <section key={d.billingPeriod} className={cardCls} aria-label="Pagamento da casa pendente">
          <h2 className="text-lg font-semibold text-slate-100">{d.message}</h2>
          <p className="text-sm text-slate-400">
            Contas da casa de {d.billingPeriod}, vencimento dia {d.dueDay}.
          </p>
          <Link href="/casa" className={linkCls}>
            Ver contas da casa
          </Link>
        </section>
      ))}

      {notifications.data?.checklist && (
        <section className={cardCls} aria-label="Lembrete mensal da casa">
          <h2 className="text-lg font-semibold text-slate-100">
            Adicionar os valores deste mês
          </h2>
          <p className="text-sm text-slate-400">
            Contas do apartamento de {notifications.data.checklist.billingPeriod}. Toque em um
            item que falta para lançar; a sugestão é o valor do mês anterior, editável.
          </p>
          <ul className="space-y-2">
            {notifications.data.checklist.items.map((item) => (
              <li key={item.key} className="flex flex-wrap items-center gap-3 text-sm">
                <span aria-hidden="true">{item.done ? "✅" : "⬜"}</span>
                <span className={item.done ? "text-slate-400 line-through" : "text-slate-100"}>
                  {item.label}
                  {item.done ? " — lançado" : " — falta lançar"}
                </span>
                {!item.done && (
                  <Link
                    href={`/casa?item=${encodeURIComponent(item.label)}${
                      item.suggestedCents ? `&sugestao=${(item.suggestedCents / 100).toFixed(2)}` : ""
                    }`}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-blue-500 px-3 py-2 text-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                    aria-label={`Lançar ${item.label}${item.suggestedCents ? `, sugestão ${brl(item.suggestedCents)}` : ""}`}
                  >
                    Lançar{item.suggestedCents ? ` (${brl(item.suggestedCents)})` : ""}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          <p className="text-sm text-slate-400">
            Item extra? Lance direto na tela da casa, nome livre.
          </p>
          <Link href="/casa" className={linkCls}>
            Abrir a casa
          </Link>
        </section>
      )}
    </div>
  );
}
