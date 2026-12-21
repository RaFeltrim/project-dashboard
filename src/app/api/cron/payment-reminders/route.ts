import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "../../../../lib/cronAuth";
import { prisma } from "../../../../lib/prisma";
import { decimalToCents } from "../../../../lib/ledger/cumulativeBalance";
import {
  buildMonthlyLaunchEmail,
  buildReminderEmail,
  decideMonthlyLaunch,
  monthlyLaunchDedupeKey,
  monthlyLaunchPeriod,
  reminderConfigFromEnv,
  reminderDedupeKey,
  selectDueReminders,
  type ReminderCandidate,
} from "../../../../lib/paymentReminders";
import { buildMonthlyChecklist } from "../../../../lib/notifications";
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
    select: { userId: true, householdId: true },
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
  const fresh: typeof due = [];
  for (const c of due) {
    const dedupeKey = reminderDedupeKey(c.key, now);
    const existing = await prisma.reminderEmailLog.findUnique({ where: { dedupeKey } });
    if (!existing) fresh.push(c);
  }

  let sent = 0;
  if (fresh.length > 0) {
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
    sent = fresh.length;
  }

  // Dia 1 (America/Sao_Paulo): e-mail pedindo os lançamentos do
  // apartamento do mês, só se faltar item do checklist. Idempotente
  // por mês via ReminderEmailLog; destinatário só o da env (dono).
  let monthlyLaunch: string = "not-day-1";
  const period = monthlyLaunchPeriod(now);
  if (period) {
    const bills = await prisma.householdBill.findMany({
      where: {
        householdId: { in: owners.map((o) => o.householdId) },
        billingPeriod: period,
      },
      select: { title: true, totalAmount: true, billingPeriod: true },
    });
    const checklist = buildMonthlyChecklist(
      period,
      bills.map((b) => ({
        title: b.title,
        totalCents: decimalToCents(b.totalAmount),
        billingPeriod: b.billingPeriod,
      })),
      [],
    );
    const dedupeKey = monthlyLaunchDedupeKey(period);
    const existing = await prisma.reminderEmailLog.findUnique({ where: { dedupeKey } });
    const decision = decideMonthlyLaunch({
      now,
      missingLabels: checklist.missing.map((i) => i.label),
      alreadySent: Boolean(existing),
      config,
    });
    if (decision.send) {
      const email = buildMonthlyLaunchEmail(
        decision.period,
        checklist.missing.map((i) => i.label),
        process.env.FINANCE_APP_URL,
      );
      try {
        await new GmailService().sendEmail(config.recipient, email.subject, email.text);
      } catch {
        return NextResponse.json(
          { ok: false, sent, reason: "send-failed" },
          { status: 502 },
        );
      }
      await prisma.reminderEmailLog.createMany({
        data: [{ userId: owners[0].userId, dedupeKey }],
        skipDuplicates: true,
      });
      monthlyLaunch = "sent";
    } else {
      monthlyLaunch = decision.reason;
    }
  }

  return NextResponse.json({ ok: true, sent, monthlyLaunch });
}
