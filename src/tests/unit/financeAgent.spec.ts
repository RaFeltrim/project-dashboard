import { describe, expect, it } from "vitest";
import {
  buildAgentPrompt,
  deterministicAnalysis,
  isFinanceAgentEnabled,
  isGeminiAllowed,
  isGeminiCostAcknowledged,
  monthlyCallLimit,
  parseAgentAnalysis,
  summarizeMonth,
} from "../../lib/ai/financeAgent";

const tx = [
  { amountCents: 500000, categoryName: null },
  { amountCents: -120000, categoryName: "Mercado" },
  { amountCents: -80000, categoryName: "Mercado" },
  { amountCents: -50000, categoryName: "Transporte" },
];

describe("flag e teto de custo", () => {
  it("desligado por padrão; só liga com 'true'", () => {
    expect(isFinanceAgentEnabled({})).toBe(false);
    expect(isFinanceAgentEnabled({ FINANCE_AI_AGENT_ENABLED: "1" })).toBe(false);
    expect(isFinanceAgentEnabled({ FINANCE_AI_AGENT_ENABLED: "true" })).toBe(true);
  });
  it("teto padrão 20, inválido volta ao padrão, máximo 500", () => {
    expect(monthlyCallLimit({})).toBe(20);
    expect(monthlyCallLimit({ FINANCE_AI_MONTHLY_CALL_LIMIT: "abc" })).toBe(20);
    expect(monthlyCallLimit({ FINANCE_AI_MONTHLY_CALL_LIMIT: "5" })).toBe(5);
    expect(monthlyCallLimit({ FINANCE_AI_MONTHLY_CALL_LIMIT: "9999" })).toBe(500);
  });
});

describe("gate de custo do Gemini", () => {
  it("sem ack explícito, Gemini nunca é chamado (análise local)", () => {
    expect(isGeminiCostAcknowledged({})).toBe(false);
    expect(isGeminiCostAcknowledged({ FINANCE_AI_GEMINI_COST_ACK: "1" })).toBe(false);
    expect(
      isGeminiAllowed({
        FINANCE_AI_AGENT_ENABLED: "true",
        GEMINI_API_KEY: "ficticia",
      }),
    ).toBe(false);
  });
  it("só libera com flag + ack + chave", () => {
    expect(
      isGeminiAllowed({
        FINANCE_AI_AGENT_ENABLED: "true",
        FINANCE_AI_GEMINI_COST_ACK: "true",
        GEMINI_API_KEY: "ficticia",
      }),
    ).toBe(true);
    expect(
      isGeminiAllowed({
        FINANCE_AI_AGENT_ENABLED: "true",
        FINANCE_AI_GEMINI_COST_ACK: "true",
      }),
    ).toBe(false);
  });
});

describe("summarizeMonth (gasto vs limite)", () => {
  it("agrega receitas/despesas/top categorias e status ok", () => {
    const s = summarizeMonth({
      monthLabel: "Dezembro/2026", transactions: tx,
      limitCents: 500000, daysElapsed: 15, daysInMonth: 30,
    });
    expect(s.incomeCents).toBe(500000);
    expect(s.expenseCents).toBe(250000);
    expect(s.limitUsedPct).toBe(50);
    expect(s.remainingCents).toBe(250000);
    expect(s.status).toBe("ok");
    expect(s.projectedExpenseCents).toBe(500000);
    expect(s.topCategories[0]).toEqual({ name: "Mercado", spentCents: 200000, sharePct: 80 });
  });
  it("alerta no limiar e estourado acima de 100%", () => {
    const alerta = summarizeMonth({
      monthLabel: "Dezembro/2026", transactions: tx,
      limitCents: 300000, alertThresholdPct: 80, daysElapsed: 15, daysInMonth: 30,
    });
    expect(alerta.status).toBe("alerta"); // 83%
    const estourado = summarizeMonth({
      monthLabel: "Dezembro/2026", transactions: tx,
      limitCents: 200000, daysElapsed: 15, daysInMonth: 30,
    });
    expect(estourado.status).toBe("estourado");
    expect(estourado.remainingCents).toBe(-50000);
  });
  it("sem limite: status sem-limite e campos nulos", () => {
    const s = summarizeMonth({
      monthLabel: "Dezembro/2026", transactions: tx,
      limitCents: null, daysElapsed: 15, daysInMonth: 30,
    });
    expect(s.status).toBe("sem-limite");
    expect(s.limitUsedPct).toBeNull();
    expect(s.remainingCents).toBeNull();
  });
});

describe("análise determinística e prompt", () => {
  const s = summarizeMonth({
    monthLabel: "Dezembro/2026", transactions: tx,
    limitCents: 300000, daysElapsed: 15, daysInMonth: 30,
  });
  it("fallback local cita limite e maior categoria", () => {
    const a = deterministicAnalysis(s);
    expect(a.source).toBe("deterministic");
    expect(a.headline).toContain("83%");
    expect(a.insights.join(" ")).toContain("Mercado");
  });
  it("prompt contém só agregados (sem descrições/ids)", () => {
    const p = buildAgentPrompt(s);
    expect(p.user).toContain("Mercado");
    expect(p.user).not.toContain("userId");
    expect(p.system).toContain("apenas os números agregados");
  });
  it("valida resposta do modelo e rejeita lixo", () => {
    expect(parseAgentAnalysis({ headline: "Ok", insights: ["a"], suggestions: [] })?.source).toBe("gemini");
    expect(parseAgentAnalysis({ headline: "", insights: [], suggestions: [] })).toBeNull();
    expect(parseAgentAnalysis("texto")).toBeNull();
    expect(parseAgentAnalysis(null)).toBeNull();
  });
});
