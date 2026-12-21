"use client";

import { useSession } from "next-auth/react";
import { trpc } from "../../lib/trpc";
import Link from "next/link";
import { useState } from "react";

import { DashboardSkeleton } from "../../components/DashboardSkeleton";
import { StakeholderBalanceCard } from "../../components/StakeholderBalanceCard";
import { UpcomingDuesCard } from "../../components/UpcomingDuesCard";
import { InvoiceReconciliationCard } from "../../components/InvoiceReconciliationCard";
import { ProjectTagsCard } from "../../components/ProjectTagsCard";
import { CategoryGoalsCard } from "../../components/CategoryGoalsCard";
import { RecurringDebitsCard } from "../../components/RecurringDebitsCard";
import { QuickEntryCard } from "../../components/QuickEntryCard";
import { FilteredKpisCard } from "../../components/FilteredKpisCard";
import { RiskQueueCard } from "../../components/RiskQueueCard";
import { InsightCard } from "../../components/InsightCard";
import { DemoCard } from "../../components/DemoCard";
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis } from "recharts";

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Secao recolhida: uma coisa por vez, o resto abre sob demanda. */
function DetailsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="card-token border border-slate-800 bg-slate-900 p-4">
      <summary className="flex min-h-[44px] cursor-pointer items-center text-base font-semibold text-slate-100">
        {title}
      </summary>
      <div className="mt-4 space-y-6">{children}</div>
    </details>
  );
}

export default function Home() {
  const { data: session } = useSession();

  const [timeRange, setTimeRange] = useState<'THIS_MONTH' | 'LAST_30_DAYS' | 'ALL_TIME' | 'CUSTOM_MONTH'>('CUSTOM_MONTH');
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [statusFilter, setStatusFilter] = useState<'PAGAR' | 'PAGOS' | 'AMBOS'>('AMBOS');

  const { data, isLoading, isError, error, refetch } = trpc.dashboard.getConsolidatedData.useQuery(
    { timeRange, statusFilter, selectedMonth, selectedYear }, { enabled: !!session?.user }
  );

  const handlePrevMonth = () => {
    setTimeRange('CUSTOM_MONTH');
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setTimeRange('CUSTOM_MONTH');
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const handleCurrentMonth = () => {
    const now = new Date();
    setSelectedMonth(now.getMonth());
    setSelectedYear(now.getFullYear());
    setTimeRange('CUSTOM_MONTH');
  };

  if (isError) {
    return (
      <div className="bg-slate-900 border border-red-500/30 rounded-xl p-8 text-center space-y-4">
        <p className="text-red-400 font-medium">Não foi possível carregar o dashboard.</p>
        <p className="text-slate-400 text-sm">{error.message}</p>
        <button type="button" onClick={() => refetch()} className="btn-primary bg-indigo-600 hover:bg-indigo-700 text-white">
          Tentar de novo
        </button>
      </div>
    );
  }

  if (isLoading || !data) {
    return <DashboardSkeleton />;
  }

  const motorData = [
    { name: 'Mercado Pago', value: data.statsByMotor["MERCADO_PAGO"] || 0, color: '#3b82f6' },
    { name: 'Santander', value: data.statsByMotor["SANTANDER"] || 0, color: '#ef4444' },
    { name: 'Nubank', value: data.statsByMotor["NUBANK_RATEIO"] || 0, color: '#a855f7' },
    { name: 'Cartão Tia', value: data.statsByMotor["CARTAO_TIA"] || 0, color: '#eab308' },
  ].filter(m => m.value > 0);

  const periodLabel =
    timeRange === 'ALL_TIME'
      ? 'Visão completa de todos os tempos'
      : timeRange === 'LAST_30_DAYS'
      ? 'Resumo dos últimos 30 dias'
      : `Resumo de ${MONTH_NAMES[selectedMonth]} de ${selectedYear}`;

  // Uma proxima acao por vez, na ordem de urgencia.
  const pendingInvoice = data.pendingInvoices[0];
  const upcomingCharge = data.upcomingCharges[0];
  const hasUrgentAction = data.requiresReauth || !!pendingInvoice || !!upcomingCharge;

  const rangeButton = (active: boolean) =>
    `min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
    }`;

  return (
    <div className="space-y-6">
      {/* MES */}
      <header className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-100">Visão Geral</h1>
          <p className="text-slate-400 mt-1">{periodLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Mês anterior"
            className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-slate-300 hover:bg-slate-800"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <div>
            <label htmlFor="home-mes" className="sr-only">Mês</label>
            <select
              id="home-mes"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(Number(e.target.value));
                setTimeRange('CUSTOM_MONTH');
              }}
              className="min-h-[44px] rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-base font-semibold text-slate-200"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={idx} value={idx} className="bg-slate-900 text-slate-200">
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="home-ano" className="sr-only">Ano</label>
            <select
              id="home-ano"
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value));
                setTimeRange('CUSTOM_MONTH');
              }}
              className="min-h-[44px] rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-base font-semibold text-slate-200"
            >
              {[2024, 2025, 2026, 2027].map((yr) => (
                <option key={yr} value={yr} className="bg-slate-900 text-slate-200">
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Próximo mês"
            className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-900 text-slate-300 hover:bg-slate-800"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <details>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-slate-300">
            Outros períodos e status
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={handleCurrentMonth} aria-pressed={timeRange === 'CUSTOM_MONTH' && selectedMonth === new Date().getMonth() && selectedYear === new Date().getFullYear()} className={rangeButton(timeRange === 'CUSTOM_MONTH' && selectedMonth === new Date().getMonth() && selectedYear === new Date().getFullYear())}>
              Mês Atual
            </button>
            <button type="button" onClick={() => setTimeRange('LAST_30_DAYS')} aria-pressed={timeRange === 'LAST_30_DAYS'} className={rangeButton(timeRange === 'LAST_30_DAYS')}>
              Últimos 30 Dias
            </button>
            <button type="button" onClick={() => setTimeRange('ALL_TIME')} aria-pressed={timeRange === 'ALL_TIME'} className={rangeButton(timeRange === 'ALL_TIME')}>
              Todo Período
            </button>
            <button type="button" onClick={() => setStatusFilter('AMBOS')} aria-pressed={statusFilter === 'AMBOS'} className={rangeButton(statusFilter === 'AMBOS')}>Ambos</button>
            <button type="button" onClick={() => setStatusFilter('PAGAR')} aria-pressed={statusFilter === 'PAGAR'} className={rangeButton(statusFilter === 'PAGAR')}>A Pagar</button>
            <button type="button" onClick={() => setStatusFilter('PAGOS')} aria-pressed={statusFilter === 'PAGOS'} className={rangeButton(statusFilter === 'PAGOS')}>Pagos</button>
          </div>
        </details>
      </header>

      {/* 3 NUMEROS */}
      <section aria-label="Resumo do mês" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card-token border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-sm font-medium text-slate-400">Saldo em Contas</h2>
          <p className="mt-2 break-words text-3xl font-bold text-slate-100">{formatBRL(data.openFinanceBalance || 0)}</p>
          <p className="mt-2 text-xs text-slate-400">Atualizado via Open Finance</p>
        </div>
        <div className="card-token border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-sm font-medium text-slate-400">
            {timeRange === 'ALL_TIME' ? 'Total de Despesas' : timeRange === 'LAST_30_DAYS' ? 'Despesas (30 dias)' : `Despesas de ${MONTH_NAMES[selectedMonth]}`}
          </h2>
          <p className="mt-2 break-words text-3xl font-bold text-slate-100">{formatBRL(data.totalExpense)}</p>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
            <div className="h-full bg-red-500" style={{ width: `${Math.min((data.totalExpense / 3000) * 100, 100)}%` }}></div>
          </div>
          <p className="mt-2 text-right text-xs text-slate-400">Teto sugerido: R$ 3.000</p>
        </div>
        <div className="card-token border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-sm font-medium text-slate-400">Gasto Diário Recomendado</h2>
          <p className={`mt-2 break-words text-3xl font-bold ${data.dailyBudget.overBudget ? "text-rose-400" : "text-emerald-400"}`}>{formatBRL(data.dailyRecommended)}</p>
          <p className="mt-2 text-xs text-slate-400">
            {MONTH_NAMES[selectedMonth]}/{selectedYear}: renda − gastos − metas = {formatBRL(data.budgetLeft)} livres
            em {data.dailyBudget.daysRemaining} dias restantes
            {data.dailyBudget.overBudget ? " — mês estourado" : ""}
          </p>
        </div>
      </section>

      {/* PROXIMA ACAO (uma por vez) */}
      <section aria-label="Próxima ação">
        {data.requiresReauth ? (
          <div className="card-token border border-red-500/50 bg-red-500/10 p-4">
            <h2 className="text-sm font-bold text-red-400">Próxima ação: reconectar o banco</h2>
            <p className="mt-1 text-sm text-red-300">O Open Finance exigiu renovação de acesso. Sem isso, seus saldos estão desatualizados.</p>
            <Link href="/motores/mercado-pago" className="btn-primary mt-3 bg-red-600 text-white hover:bg-red-500">
              Reconectar Agora
            </Link>
          </div>
        ) : pendingInvoice ? (
          <div className="card-token border border-amber-500/30 bg-amber-500/10 p-4">
            <h2 className="text-sm font-bold text-amber-400">Próxima ação: revisar fatura pendente</h2>
            <p className="mt-1 text-sm text-amber-300">Você tem dados de {pendingInvoice.motor} aguardando revisão.</p>
            <Link
              href={pendingInvoice.motor === "SANTANDER" ? `/motores/santander?invoiceId=${pendingInvoice.id}` : `/motores/nubank-rateio?invoiceId=${pendingInvoice.id}`}
              className="btn-primary mt-3 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
            >
              Revisar
            </Link>
          </div>
        ) : upcomingCharge ? (
          <div className="card-token border border-red-500/30 bg-red-500/10 p-4">
            <h2 className="text-sm font-bold text-red-400">Próxima ação: vencimento próximo</h2>
            <p className="mt-1 text-sm text-red-300">
              {upcomingCharge.description} ({formatBRL(Number(upcomingCharge.amount))}) vence em{" "}
              {upcomingCharge.nextChargeAt ? new Date(upcomingCharge.nextChargeAt).toLocaleDateString("pt-BR") : "breve"}.
            </p>
          </div>
        ) : (
          <QuickEntryCard month={selectedMonth} year={selectedYear} />
        )}
      </section>

      {/* RESTO RECOLHIDO */}
      <DetailsSection title="Detalhes do mês">
        {hasUrgentAction ? <QuickEntryCard month={selectedMonth} year={selectedYear} /> : null}
        <StakeholderBalanceCard month={selectedMonth} year={selectedYear} />
        <UpcomingDuesCard />
        <InvoiceReconciliationCard />
        <CategoryGoalsCard month={selectedMonth} year={selectedYear} />
        <RecurringDebitsCard />
        <FilteredKpisCard month={selectedMonth} year={selectedYear} />
        <RiskQueueCard month={selectedMonth} year={selectedYear} />
        <InsightCard month={selectedMonth} year={selectedYear} />
        <ProjectTagsCard month={selectedMonth} year={selectedYear} />
      </DetailsSection>

      <DetailsSection title="Gráficos, motores e histórico">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="card-token border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-sm font-medium text-slate-400">Caixinhas</h2>
            <p className="mt-2 break-words text-3xl font-bold text-purple-400">{formatBRL(data.openFinanceInvestments || 0)}</p>
            <p className="mt-2 text-xs text-slate-400">Rendimentos seguros</p>
          </div>
          <div className="card-token flex flex-col border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 text-sm font-medium text-slate-400">Origem dos Gastos</h2>
            {motorData.length === 0 ? (
              <p className="mt-8 text-center text-sm text-slate-400">Sem dados de motores</p>
            ) : (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={motorData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={50} outerRadius={70} stroke="none">
                      {motorData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(value) => formatBRL(Number(value || 0))}
                      contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '8px' }}
                      itemStyle={{ color: '#f8fafc' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div>
          <h2 className="mb-4 text-lg font-semibold text-slate-200">Acesso Rápido aos Motores</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { href: "/motores/mercado-pago", code: "M1", label: "Mercado Pago", cls: "bg-blue-500/10 text-blue-400" },
              { href: "/motores/santander", code: "M2", label: "Santander", cls: "bg-red-500/10 text-red-400" },
              { href: "/motores/nubank-rateio", code: "M3", label: "Nubank Mãe", cls: "bg-purple-500/10 text-purple-400" },
              { href: "/motores/cartao-tia", code: "M4", label: "Cartão Tia", cls: "bg-yellow-500/10 text-yellow-400" },
            ].map((motor) => (
              <Link key={motor.href} href={motor.href} className="flex min-h-[44px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-4 text-center transition-colors hover:bg-slate-800">
                <span className={`flex h-10 w-10 items-center justify-center rounded-full ${motor.cls}`}>{motor.code}</span>
                <span className="text-sm font-medium text-slate-300">{motor.label}</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="card-token flex flex-col overflow-hidden border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 text-lg font-semibold text-slate-200">Histórico por Mês</h2>
            <div className="h-64 w-full">
              {data.historyByMonth.length === 0 ? (
                <p className="mt-8 text-center text-sm italic text-slate-400">Nenhum dado encontrado para o filtro atual.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.historyByMonth.slice().reverse()} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `R$${val}`} />
                    <RechartsTooltip
                      formatter={(value) => [formatBRL(Number(value || 0)), 'Gasto']}
                      contentStyle={{ backgroundColor: '#1e293b', borderColor: '#334155', color: '#f8fafc', borderRadius: '8px' }}
                      cursor={{ fill: '#334155', opacity: 0.4 }}
                    />
                    <Bar dataKey="expense" fill="#818cf8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="card-token flex flex-col overflow-hidden border border-slate-800 bg-slate-900 p-5">
            <h2 className="mb-4 text-lg font-semibold text-slate-200">Gastos por Dia (Top Recentes)</h2>
            <div className="max-h-64 overflow-y-auto pr-2">
              {data.historyByDay.length === 0 ? (
                <p className="text-sm italic text-slate-400">Nenhum dado encontrado.</p>
              ) : (
                <ul className="space-y-3">
                  {data.historyByDay.map((d, idx) => (
                    <li key={idx} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-800/50 p-3">
                      <span className="text-sm text-slate-300">{d.dateStr}</span>
                      <span className="text-sm font-bold text-red-400">{formatBRL(d.expense)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </DetailsSection>

      <DetailsSection title="Demonstração (dados de exemplo)">
        <DemoCard />
      </DetailsSection>
    </div>
  );
}
