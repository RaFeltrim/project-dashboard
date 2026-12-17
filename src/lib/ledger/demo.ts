/**
 * Demo pública sanitizada (issue #4, reuso executive-qa-view).
 * Seed 100% fictícia e determinística + sanitização de qualquer payload:
 * nenhum nome, documento, contato ou segredo real atravessa.
 */
export interface DemoTransaction {
  description: string;
  amountCents: number;
  category: string;
  dayOffset: number; // dias a partir do 1º do mês demo
}
export interface DemoDataset {
  ownerName: string;
  accounts: { name: string; holderName: string; dueDay: number }[];
  people: { name: string; balanceCents: number }[];
  transactions: DemoTransaction[];
}

/** Determinístico: mesma seed -> mesmo dataset (PRNG mulberry32). */
export function buildDemoDataset(seed = 42): DemoDataset {
  let state = seed >>> 0;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const categories = ["Mercado", "Transporte", "Lazer", "Moradia", "Saúde"];
  const descriptions: Record<string, string[]> = {
    Mercado: ["Mercado Exemplo", "Feira Fictícia"],
    Transporte: ["Ônibus Exemplo", "Combustível Demo"],
    Lazer: ["Cinema Exemplo", "Streaming Demo"],
    Moradia: ["Aluguel Exemplo", "Energia Demo"],
    Saúde: ["Farmácia Exemplo"],
  };
  const transactions: DemoTransaction[] = [
    { description: "Salário Exemplo", amountCents: 650000, category: "Receita", dayOffset: 4 },
  ];
  for (let i = 0; i < 24; i++) {
    const category = categories[Math.floor(rand() * categories.length)];
    const options = descriptions[category];
    transactions.push({
      description: options[Math.floor(rand() * options.length)],
      amountCents: -(1000 + Math.floor(rand() * 40000)),
      category,
      dayOffset: Math.floor(rand() * 28),
    });
  }
  return {
    ownerName: "Usuária Exemplo",
    accounts: [
      { name: "Cartão Exemplo", holderName: "Titular Fictício", dueDay: 10 },
      { name: "Conta Demo", holderName: "Titular Fictício", dueDay: 15 },
    ],
    people: [
      { name: "Pessoa Exemplo A", balanceCents: 12500 },
      { name: "Pessoa Exemplo B", balanceCents: -8000 },
    ],
    transactions: transactions.sort((a, b) => a.dayOffset - b.dayOffset),
  };
}

const SECRET_KEY_RE = /(password|senha|token|secret|api[-_]?key|authorization|cookie|session|pix|cpf|cnpj|email|phone|telefone|rawcontent|parseddata)/i;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.]+/g;
const CPF_RE = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const LONG_DIGITS_RE = /\b\d{11,}\b/g;

/** Remove segredos/identificadores de qualquer estrutura, em profundidade. */
export function sanitizeForDemo<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(EMAIL_RE, "[email removido]").replace(CPF_RE, "[cpf removido]").replace(LONG_DIGITS_RE, "[número removido]") as T;
  }
  if (Array.isArray(value)) return value.map((v) => sanitizeForDemo(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_RE.test(key)) continue;
      out[key] = sanitizeForDemo(v);
    }
    return out as T;
  }
  return value;
}
