import { FinanceAgentCard } from "../../../components/FinanceAgentCard";

export default function AgenteIaPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Agente IA financeiro</h1>
        <p className="text-sm text-slate-400 mt-1">
          Analisa só os seus gastos do mês contra o seu limite mensal.
        </p>
      </div>
      <FinanceAgentCard />
    </div>
  );
}
