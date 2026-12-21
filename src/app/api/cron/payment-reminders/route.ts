import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cronAuth";
import { prisma } from "../../../../lib/prisma";
import { decimalToCents } from "../../../../lib/ledger/cumulativeBalance";
import {
  buildReminderEmail,
  reminderConfigFromEnv,
  reminderDedupeKey,
  selectDueReminders,
  type ReminderCandidate,
} from "../../../../lib/paymentReminders";
import { GmailService } from "../../../../server/services/gmailService";

export const maxDuration = 60;

/**
 * Lembrete diário de pagamentos do dono da casa (Rafael) por e-mail.
 * Fail-closed: CRON_SECRET obrigatório. Desligado por padrão: só envia com
 * FINANCE_REMINDER_EMAIL_ENABLED=true + FINANCE_REMINDER_EMAIL definidos.
 * Idempotência: ReminderEmailLog (1 e-mail por vencimento por dia).
 * Nunca logar destinatário, valores ou conteúdo.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = reminderConfigFromEnv();
  if (!config.enabled || !config.recipient) {
    return NextResponse.json({ ok: true, sent: 0, reason: "disabled" });
  }

  const now = new Date();
  // Dono(s) de casa: os pagamentos dele são as partes pendentes dele +
  // faturas pendentes dele com vencimento.
  const owners = await prisma.householdMember.findMany({
    where: { role: "OWNER" },
    select: { userId: true },
  });
  const ownerIds = owners.map((o) => o.userId);
  if (ownerIds.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, reason: "no-owner" });
  }

  const [shares, invoices] = await Promise.all([
    prisma.householdBillShare.findMany({
      where: { userId: { in: ownerIds }, paidAt: null },
      select: {
        id: true,
        userId: true,
        amountDue: true,
        amountPaid: true,
        bill: { select: { title: true, dueDate: true } },
      },
    }),
    prisma.invoice.findMany({
      where: { userId: { in: ownerIds }, status: "PENDING", dueDate: { not: null } },
      select: { id: true, userId: true, dueDate: true, totalAmount: true, userAmount: true },
    }),
  ]);

  const candidates: (ReminderCandidate & { userId: string })[] = [
    ...shares.map((s) => ({
      key: `house-share:${s.id}`,
      userId: s.userId,
      label: `Casa — ${s.bill.title} (minha parte)`,
      amountCents: decimalToCents(s.amountDue) - (s.amountPaid ? decimalToCents(s.amountPaid) : 0),
      dueDate: s.bill.dueDate,
    })),
    ...invoices
      .filter((i) => i.dueDate && (i.userAmount ?? i.totalAmount))
      .map((i) => ({
        key: `invoice:${i.id}`,
        userId: i.userId,
        label: "Fatura pendente",
        amountCents: Math.abs(decimalToCents((i.userAmount ?? i.totalAmount)!)),
        dueDate: i.dueDate!,
      })),
  ].filter((c) => c.amountCents > 0);

  const due = selectDueReminders(candidates, now, config.leadDays) as typeof candidates;
  if (due.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, reason: "nothing-due" });
  }

  // Idempotência: só entram os vencimentos ainda não avisados hoje.
  const fresh: typeof due = [];
  for (const c of due) {
    const dedupeKey = reminderDedupeKey(c.key, now);
    const existing = await prisma.reminderEmailLog.findUnique({ where: { dedupeKey } });
    if (!existing) fresh.push(c);
  }
  if (fresh.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, reason: "already-sent-today" });
  }

  const email = buildReminderEmail(fresh, now);
  try {
    await new GmailService().sendEmail(config.recipient, email.subject, email.text);
  } catch {
    // Sem detalhe no log (pode conter destinatário). Flag/scope conferem no PR.
    return NextResponse.json({ ok: false, sent: 0, reason: "send-failed" }, { status: 502 });
  }

  await prisma.reminderEmailLog.createMany({
    data: fresh.map((c) => ({
      userId: c.userId,
      dedupeKey: reminderDedupeKey(c.key, now),
    })),
    skipDuplicates: true,
  });
  return NextResponse.json({ ok: true, sent: fresh.length });
}
