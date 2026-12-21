/**
 * Lembrete de pagamento por e-mail (cron diário).
 * Desligado por padrão: só envia com FINANCE_REMINDER_EMAIL_ENABLED=true
 * e FINANCE_REMINDER_EMAIL definido. Sem isso, o cron é no-op e a
 * notificação no app continua funcionando.
 */

export interface ReminderCandidate {
  /** Chave estável do vencimento (idempotência por dia). */
  key: string;
  label: string;
  amountCents: number;
  dueDate: Date;
}

export interface ReminderConfig {
  enabled: boolean;
  recipient: string | null;
  /** Dias antes do vencimento para avisar (ex.: [3, 0] = D-3 e no dia). */
  leadDays: number[];
}

export function reminderConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): ReminderConfig {
  const leadRaw = env.FINANCE_REMINDER_LEAD_DAYS ?? "3,0";
  const leadDays = leadRaw
    .split(",")
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isInteger(v) && v >= 0 && v <= 30);
  return {
    enabled: env.FINANCE_REMINDER_EMAIL_ENABLED === "true",
    recipient: env.FINANCE_REMINDER_EMAIL?.trim() || null,
    leadDays: leadDays.length ? [...new Set(leadDays)] : [3, 0],
  };
}

function startOfDayUtc(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Dias inteiros de `now` até o vencimento (0 = vence hoje, negativo = vencido). */
export function daysUntil(dueDate: Date, now: Date): number {
  return Math.round((startOfDayUtc(dueDate) - startOfDayUtc(now)) / 86_400_000);
}

/** Vencimentos que entram na janela de aviso hoje (D-N configurado ou vencido há <= 7 dias). */
export function selectDueReminders(
  candidates: ReminderCandidate[],
  now: Date,
  leadDays: number[],
): ReminderCandidate[] {
  return candidates.filter((c) => {
    const d = daysUntil(c.dueDate, now);
    return leadDays.includes(d) || (d < 0 && d >= -7);
  });
}

/** Chave de idempotência: mesmo vencimento não gera 2 e-mails no mesmo dia. */
export function reminderDedupeKey(candidateKey: string, now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return `${candidateKey}:${day}`;
}

export function buildReminderEmail(reminders: ReminderCandidate[], now: Date) {
  const brl = (cents: number) =>
    (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const lines = reminders.map((r) => {
    const d = daysUntil(r.dueDate, now);
    const when =
      d === 0 ? "vence hoje" : d > 0 ? `vence em ${d} dia(s)` : `venceu há ${-d} dia(s)`;
    const date = r.dueDate.toLocaleDateString("pt-BR", { timeZone: "UTC" });
    return `- ${r.label}: ${brl(r.amountCents)} — ${when} (${date})`;
  });
  return {
    subject: `Finance Hub: ${reminders.length} pagamento(s) vencendo`,
    text: ["Pagamentos pendentes para você:", "", ...lines, "", "Abra o Finance Hub para conferir."].join("\n"),
  };
}

/** Data civil em America/Sao_Paulo (cron 11h UTC = 08h BRT, mesmo dia). */
export function saoPauloDateParts(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

/** Competência (YYYY-MM) se hoje é dia 1 em São Paulo; senão null. */
export function monthlyLaunchPeriod(now: Date): string | null {
  const { year, month, day } = saoPauloDateParts(now);
  if (day !== 1) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Idempotência mensal: 1 e-mail de lançamento por mês, chave distinta dos vencimentos. */
export function monthlyLaunchDedupeKey(period: string): string {
  return `monthly-launch:${period}`;
}

export type MonthlyLaunchDecision =
  | { send: true; period: string }
  | { send: false; reason: "disabled" | "not-day-1" | "checklist-complete" | "already-sent" };

/**
 * Dia 1: pede os lançamentos do apartamento do mês. Se o checklist já
 * estiver completo (lançou tudo antes), não incomoda. Destinatário é só
 * o da env (dono configurado); nenhum membro recebe e-mail.
 */
export function decideMonthlyLaunch(input: {
  now: Date;
  missingLabels: string[];
  alreadySent: boolean;
  config: ReminderConfig;
}): MonthlyLaunchDecision {
  if (!input.config.enabled || !input.config.recipient) return { send: false, reason: "disabled" };
  const period = monthlyLaunchPeriod(input.now);
  if (!period) return { send: false, reason: "not-day-1" };
  if (input.missingLabels.length === 0) return { send: false, reason: "checklist-complete" };
  if (input.alreadySent) return { send: false, reason: "already-sent" };
  return { send: true, period };
}

export function buildMonthlyLaunchEmail(period: string, missingLabels: string[], appUrl?: string | null) {
  const [year, month] = period.split("-");
  const link = appUrl ? `${appUrl.replace(/\/$/, "")}/notificacoes` : "/notificacoes";
  return {
    subject: `Finance Hub: lançamentos do apartamento de ${month}/${year}`,
    text: [
      "Você precisa fazer os lançamentos do apartamento este mês.",
      "",
      `Falta lançar: ${missingLabels.join(", ")}.`,
      "",
      `Abra as notificações para lançar: ${link}`,
    ].join("\n"),
  };
}
