"use client";

import { useState } from "react";
import { trpc } from "../lib/trpc";
import { brl } from "../lib/ledger/insight";

/**
 * Agente IA financeiro (por usuário): limite mensal, gasto vs limite e
 * análise sob demanda. Uma coisa por vez, azul atual do dashboard.
 * Atrás de flag no servidor: desligado, mostra só o aviso.
 */
export function FinanceAgentCard() {
  const now = new Date();
  const month = now.getMonth();
  const year = now.getFullYear();
  const utils = trpc.useUtils();
  const status = trpc.financeAgent.status.useQuery();
  const summary = trpc.financeAgent.summary.useQuery(
    { month, year },
    { enabled: status.data?.enabled === true },
  );
  const [limitInput, setLimitInput] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [provider, setProvider] = useState<"gemini" | "groq" | "openrouter" | "openai">("gemini");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [costAck, setCostAck] = useState(false);
  const saveKey = trpc.financeAgent.saveKey.useMutation({
    onSuccess: async (r) => {
      setApiKeyInput("");
      setNotice(`Chave salva (${r.maskedKey}). Ela fica criptografada e só você usa.`);
      await utils.financeAgent.status.invalidate();
    },
    onError: (e) => setNotice(e.message),
  });
  const removeKey = trpc.financeAgent.removeKey.useMutation({
    onSuccess: async () => { setNotice("Chave removida."); await utils.financeAgent.status.invalidate(); },
    onError: (e) => setNotice(e.message),
  });
  const testConnection = trpc.financeAgent.testConnection.useMutation({
    onSuccess: (r) => setNotice(r.ok ? "Conexão ok com o provedor." : "O provedor recusou a chave. Confira e tente de novo."),
    onError: (e) => setNotice(e.message),
  });

  const setLimit = trpc.financeAgent.setLimit.useMutation({
    onSuccess: async () => {
      setNotice("Limite salvo.");
      await Promise.all([utils.financeAgent.status.invalidate(), utils.financeAgent.summary.invalidate()]);
    },
    onError: (e) => setNotice(e.message),
  });
  const analyze = trpc.financeAgent.analyze.useMutation({
    onSuccess: () => utils.financeAgent.status.invalidate(),
    onError: (e) => setNotice(e.message),
  });

  if (status.isLoading) return <p className="text-sm text-slate-400">Carregando…</p>;
  if (!status.data?.enabled) {
    return (
      <section aria-label="Agente IA financeiro" className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
        <h2 className="text-base font-semibold text-slate-100">Agente IA financeiro</h2>
        <p className="text-sm text-slate-400 mt-2">
          Desligado no servidor. Para ligar: FINANCE_AI_AGENT_ENABLED=true na Vercel
          e redeploy — depois você insere sua chave aqui.
        </p>
      </section>
    );
  }

  const s = summary.data;
  const pct = s?.limitUsedPct ?? null;
  const barColor = s?.status === "estourado" ? "bg-red-500" : s?.status === "alerta" ? "bg-amber-400" : "bg-blue-500";

  return (
    <div className="space-y-6 max-w-2xl">
      <section aria-label="Sua chave de IA" className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
        <h2 className="text-base font-semibold text-slate-100">Sua chave de IA</h2>
        <p className="text-sm text-slate-400 mt-1">
          A IA usa a <strong>sua</strong> chave, criptografada e mascarada na tela.
          Ninguém mais usa a sua chave, e você não usa a de ninguém.
        </p>
        <label className="block text-sm text-slate-300 mt-4" htmlFor="ai-provider">Provedor</label>
        <select id="ai-provider" value={provider}
          onChange={(e) => setProvider(e.target.value as typeof provider)}
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 mt-1 min-h-[44px]">
          {status.data.providers.map((p) => (
            <option key={p.id} value={p.id}>{p.label}{p.hasKey ? ` — chave ${p.maskedKey}` : ""}</option>
          ))}
        </select>
        {(() => {
          const current = status.data.providers.find((p) => p.id === provider);
          return current ? (
            <p className="text-xs text-amber-300 mt-2" role="note">
              Custo: {current.costNotice} A conta é sua; o app não compra nada.
              {current.hasKey ? ` Chave cadastrada ${current.maskedKey}.` : " Nenhuma chave cadastrada ainda."}
            </p>
          ) : null;
        })()}
        <label className="block text-sm text-slate-300 mt-4" htmlFor="ai-api-key">Chave de API</label>
        <input id="ai-api-key" type="password" autoComplete="off" placeholder="Cole sua chave aqui"
          value={apiKeyInput} onChange={(e) => setApiKeyInput(e.target.value)}
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 mt-1 w-full min-h-[44px]" />
        <label className="flex gap-2 items-start text-sm text-slate-300 mt-3">
          <input type="checkbox" checked={costAck} onChange={(e) => setCostAck(e.target.checked)} className="mt-1" />
          Entendi o custo acima e quero usar minha chave deste provedor.
        </label>
        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" disabled={saveKey.isPending || !costAck || apiKeyInput.trim().length < 8}
            onClick={() => saveKey.mutate({ provider, apiKey: apiKeyInput.trim(), costAcknowledged: true })}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg min-h-[44px]">
            Salvar chave
          </button>
          <button type="button" disabled={testConnection.isPending}
            onClick={() => testConnection.mutate({ provider })}
            className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-sm font-medium px-4 py-2 rounded-lg min-h-[44px]">
            Testar conexão
          </button>
          <button type="button" disabled={removeKey.isPending}
            onClick={() => removeKey.mutate({ provider })}
            className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-red-300 text-sm font-medium px-4 py-2 rounded-lg min-h-[44px]">
            Remover chave
          </button>
        </div>
      </section>

      <section aria-label="Limite mensal" className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
        <h2 className="text-base font-semibold text-slate-100">1. Seu limite mensal</h2>
        <p className="text-sm text-slate-400 mt-1">
          {status.data.monthlyLimit
            ? `Atual: ${brl(Math.round(status.data.monthlyLimit * 100))} (alerta em ${status.data.alertThresholdPct}%).`
            : "Nenhum limite configurado ainda."}
        </p>
        <form
          className="flex gap-2 mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const value = Number(limitInput.replace(",", "."));
            if (Number.isFinite(value) && value > 0) setLimit.mutate({ monthlyLimit: value, alertThresholdPct: 80 });
            else setNotice("Informe um valor maior que zero.");
          }}
        >
          <label className="sr-only" htmlFor="monthly-limit">Limite mensal em reais</label>
          <input
            id="monthly-limit"
            inputMode="decimal"
            placeholder="Ex.: 3000"
            value={limitInput}
            onChange={(e) => setLimitInput(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 w-40"
          />
          <button type="submit" disabled={setLimit.isPending}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
            Salvar limite
          </button>
        </form>
      </section>

      <section aria-label="Gasto do mês versus limite" className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
        <h2 className="text-base font-semibold text-slate-100">2. Gasto do mês vs limite</h2>
        {s ? (
          <>
            <p className="text-sm text-slate-300 mt-2">
              {s.monthLabel}: despesas {brl(s.expenseCents)}
              {s.limitCents !== null
                ? ` de ${brl(s.limitCents)} (${pct}%) · restam ${brl(s.remainingCents ?? 0)} · projeção ${brl(s.projectedExpenseCents)}`
                : " · defina um limite acima para acompanhar."}
            </p>
            {pct !== null && (
              <div className="h-2 bg-slate-800 rounded-full mt-3" role="progressbar" aria-valuenow={Math.min(pct, 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-2 rounded-full ${barColor}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
            )}
            {s.topCategories.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-slate-400">
                {s.topCategories.map((c) => (
                  <li key={c.name}>· {c.name}: {brl(c.spentCents)} ({c.sharePct}%)</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-400 mt-2">Carregando…</p>
        )}
      </section>

      <section aria-label="Análise do agente" className="bg-slate-900 border border-slate-800 p-6 rounded-xl">
        <h2 className="text-base font-semibold text-slate-100">3. Análise do agente</h2>
        <p className="text-xs text-slate-500 mt-1">
          Usa o provedor e a chave que você salvou acima, só com totais do mês (sem descrições).
          {` Análises IA neste mês: ${status.data.callsUsedThisMonth}/${status.data.callsLimitPerMonth}.`}
          {status.data.providers.find((p) => p.id === provider)?.hasKey
            ? ""
            : " Insira sua chave de API acima para usar a IA; sem ela, análise local, custo zero."}
        </p>
        <button type="button" disabled={analyze.isPending}
          onClick={() => analyze.mutate({ month, year, provider })}
          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg mt-4">
          {analyze.isPending ? "Analisando…" : "Analisar meu mês"}
        </button>
        {analyze.data && (
          <div className="mt-4">
            <p className="text-sm text-slate-100">{analyze.data.analysis.headline}</p>
            <ul className="mt-2 space-y-1 text-sm text-slate-400">
              {analyze.data.analysis.insights.map((i) => <li key={i}>· {i}</li>)}
            </ul>
            {analyze.data.analysis.suggestions.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm text-blue-300">
                {analyze.data.analysis.suggestions.map((i) => <li key={i}>→ {i}</li>)}
              </ul>
            )}
            <p className="text-xs text-slate-500 mt-3">
              Fonte: {analyze.data.analysis.source === "deterministic" ? "análise local determinística" : `${analyze.data.analysis.source} (agregados do seu mês, sua chave)`}
              {analyze.data.needsKey ? " · insira sua chave de API para usar a IA" : ""}
              {analyze.data.quotaExceeded ? " · teto mensal de chamadas IA atingido" : ""}
            </p>
          </div>
        )}
      </section>

      {notice && <p className="text-sm text-blue-300" role="status">{notice}</p>}
    </div>
  );
}
