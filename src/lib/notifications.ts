/**
 * Notificações derivadas dos dados existentes (sem tabela nova):
 * - membro que deve parte da casa: "Você deve R$ X para <dono> — pagar até dia 5"
 * - dono: lembrete mensal "Adicionar os valores deste mês" (checklist apartamento)
 * Lógica pura, dinheiro em centavos.
 */

export const HOUSE_DUE_DAY = 5;

export const APARTMENT_ITEMS = [
  { key: "agua", label: "Água", match: ["agua"] },
  { key: "energia", label: "Energia", match: ["energia", "luz"] },
  { key: "internet", label: "Internet", match: ["internet"] },
  { key: "aluguel", label: "Aluguel", match: ["aluguel"] },
  { key: "condominio", label: "Condomínio", match: ["condominio"] },
] as const;

export type ApartmentItemKey = (typeof APARTMENT_ITEMS)[number]["key"];

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function matchApartmentItem(title: string): ApartmentItemKey | null {
  const t = normalize(title);
  for (const item of APARTMENT_ITEMS) {
    if (item.match.some((m) => t.includes(m))) return item.key;
  }
  return null;
}

/** Vencimento padrão da casa: dia 5 do período (YYYY-MM). */
export function houseDueDate(billingPeriod: string): Date {
  const [year, month] = billingPeriod.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, HOUSE_DUE_DAY, 12));
}

export interface PendingShareInput {
  billingPeriod: string;
  amountDueCents: number;
  amountPaidCents: number | null;
}

export interface DebtNotification {
  billingPeriod: string;
  pendingCents: number;
  dueDay: number;
  creditorName: string | null;
  message: string;
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Uma notificação por período com parte pendente > 0.
 * Some sozinha quando tudo é pago (derivada, sem estado salvo).
 */
export function buildDebtNotifications(
  shares: PendingShareInput[],
  creditorName: string | null,
): DebtNotification[] {
  const byPeriod = new Map<string, number>();
  for (const s of shares) {
    const pending = s.amountDueCents - (s.amountPaidCents ?? 0);
    if (pending <= 0) continue;
    byPeriod.set(s.billingPeriod, (byPeriod.get(s.billingPeriod) ?? 0) + pending);
  }
  return [...byPeriod.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([billingPeriod, pendingCents]) => ({
      billingPeriod,
      pendingCents,
      dueDay: HOUSE_DUE_DAY,
      creditorName,
      message: `Você deve ${brl(pendingCents)}${creditorName ? ` para ${creditorName}` : ""} — pagar até dia ${HOUSE_DUE_DAY}`,
    }));
}

export interface ChecklistBillInput {
  title: string;
  totalCents: number;
  /** Competência registrada (YYYY-MM), quando conhecida. */
  billingPeriod?: string;
}

const TITLE_MONTHS: Record<string, string> = {
  jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06",
  jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12",
};

/**
 * Competência citada no título, ex.: "Aluguel — nov/2026" -> "2026-11".
 * Contas antigas foram lançadas com vencimento no mês seguinte e a
 * competência gravada herdou o mês do vencimento; o título é a fonte
 * que distingue a competência real nesses registros.
 */
export function parseTitleCompetence(title: string): string | null {
  const m = normalize(title).match(
    /\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\/(\d{4})\b/,
  );
  if (!m) return null;
  return `${m[2]}-${TITLE_MONTHS[m[1]]}`;
}

/** Competência efetiva da conta: título manda, senão a registrada. */
export function billCompetence(bill: ChecklistBillInput): string | null {
  return parseTitleCompetence(bill.title) ?? bill.billingPeriod ?? null;
}

export interface ChecklistItem {
  key: ApartmentItemKey;
  label: string;
  done: boolean;
  /** Sugestão editável: total do mesmo item no mês anterior (nunca hardcoded). */
  suggestedCents: number | null;
}

export interface MonthlyChecklist {
  billingPeriod: string;
  items: ChecklistItem[];
  missing: ChecklistItem[];
  complete: boolean;
  message: string | null;
}

export function buildMonthlyChecklist(
  billingPeriod: string,
  currentBills: ChecklistBillInput[],
  previousBills: ChecklistBillInput[],
): MonthlyChecklist {
  const current = new Map<ApartmentItemKey, number>();
  for (const b of currentBills) {
    // Conta de competência anterior (ex.: nov vencendo em dez) NÃO
    // completa o checklist do mês corrente.
    const competence = billCompetence(b);
    if (competence && competence !== billingPeriod) continue;
    const key = matchApartmentItem(b.title);
    if (key) current.set(key, (current.get(key) ?? 0) + b.totalCents);
  }
  const previous = new Map<ApartmentItemKey, number>();
  for (const b of previousBills) {
    const key = matchApartmentItem(b.title);
    if (key) previous.set(key, (previous.get(key) ?? 0) + b.totalCents);
  }
  const items: ChecklistItem[] = APARTMENT_ITEMS.map((item) => ({
    key: item.key,
    label: item.label,
    done: current.has(item.key),
    // Água/energia variam: sem sugestão. Fixos: sugere o mês anterior.
    suggestedCents:
      item.key === "agua" || item.key === "energia"
        ? null
        : (previous.get(item.key) ?? null),
  }));
  const missing = items.filter((i) => !i.done);
  return {
    billingPeriod,
    items,
    missing,
    complete: missing.length === 0,
    message:
      missing.length === 0
        ? null
        : `Adicionar os valores deste mês: falta ${missing.map((i) => i.label.toLowerCase()).join(", ")}`,
  };
}

export function previousBillingPeriod(period: string): string {
  const [year, month] = period.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Quem pode registrar pagamento de uma parte: o próprio membro ou o dono da casa. */
export function canRegisterSharePayment(input: {
  actorId: string;
  actorRole: "OWNER" | "MEMBER" | null;
  shareUserId: string;
}): boolean {
  if (!input.actorRole) return false; // não-membro
  if (input.actorId === input.shareUserId) return true;
  return input.actorRole === "OWNER";
}
