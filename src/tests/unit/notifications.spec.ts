import { describe, expect, it } from "vitest";
import {
  buildDebtNotifications,
  buildMonthlyChecklist,
  canRegisterSharePayment,
  houseDueDate,
  parseTitleCompetence,
  previousBillingPeriod,
} from "../../lib/notifications";
import { splitEqualCentsBalanced } from "../../lib/household";
import {
  buildMonthlyLaunchEmail,
  buildReminderEmail,
  decideMonthlyLaunch,
  monthlyLaunchDedupeKey,
  monthlyLaunchPeriod,
  reminderConfigFromEnv,
  reminderDedupeKey,
  selectDueReminders,
} from "../../lib/paymentReminders";

describe("buildDebtNotifications (membro que deve)", () => {
  it("soma partes pendentes do período e avisa vencimento dia 5", () => {
    const n = buildDebtNotifications(
      [
        { billingPeriod: "2027-01", amountDueCents: 10000, amountPaidCents: null },
        { billingPeriod: "2027-01", amountDueCents: 5001, amountPaidCents: 1 },
        { billingPeriod: "2026-12", amountDueCents: 7000, amountPaidCents: 7000 },
      ],
      "Rafael",
    );
    expect(n).toHaveLength(1);
    expect(n[0].pendingCents).toBe(15000);
    expect(n[0].dueDay).toBe(5);
    expect(n[0].message).toContain("para Rafael");
    expect(n[0].message).toContain("dia 5");
  });
  it("some quando tudo pago", () => {
    expect(
      buildDebtNotifications(
        [{ billingPeriod: "2027-01", amountDueCents: 100, amountPaidCents: 100 }],
        "Rafael",
      ),
    ).toEqual([]);
  });
  it("houseDueDate é dia 5 do período", () => {
    expect(houseDueDate("2027-01").getUTCDate()).toBe(5);
    expect(previousBillingPeriod("2027-01")).toBe("2026-12");
  });
});

describe("buildMonthlyChecklist (lembrete do dono)", () => {
  const previous = [
    { title: "Aluguel", totalCents: 200000 },
    { title: "Condomínio", totalCents: 25000 },
    { title: "Internet", totalCents: 9000 },
    { title: "Água", totalCents: 5000 },
    { title: "Energia", totalCents: 30000 },
  ];
  it("incompleto: lista o que falta, sugere fixos do mês anterior, água/energia sem sugestão", () => {
    const c = buildMonthlyChecklist(
      "2027-01",
      [{ title: "Aluguel — jan/2027", totalCents: 200000 }],
      previous,
    );
    expect(c.complete).toBe(false);
    expect(c.missing.map((i) => i.key)).toEqual(["agua", "energia", "internet", "condominio"]);
    expect(c.items.find((i) => i.key === "condominio")?.suggestedCents).toBe(25000);
    expect(c.items.find((i) => i.key === "agua")?.suggestedCents).toBeNull();
    expect(c.message).toContain("Adicionar os valores deste mês");
  });
  it("completo: sem lembrete", () => {
    const c = buildMonthlyChecklist("2027-01", previous, previous);
    expect(c.complete).toBe(true);
    expect(c.message).toBeNull();
  });
  it("conta de novembro vencendo em dezembro não completa dezembro nem janeiro", () => {
    const novembro = [
      { title: "Aluguel — nov/2026", totalCents: 200000, billingPeriod: "2026-12" },
      { title: "Condomínio — nov/2026", totalCents: 25000, billingPeriod: "2026-12" },
      { title: "Água — nov/2026", totalCents: 5000, billingPeriod: "2026-12" },
      { title: "Energia — nov/2026", totalCents: 30000, billingPeriod: "2026-12" },
      { title: "Internet — nov/2026", totalCents: 9000, billingPeriod: "2026-12" },
    ];
    const dezembro = buildMonthlyChecklist("2026-12", novembro, []);
    expect(dezembro.complete).toBe(false);
    expect(dezembro.missing).toHaveLength(5);
    const janeiro = buildMonthlyChecklist("2027-01", [], novembro);
    expect(janeiro.complete).toBe(false);
    expect(janeiro.missing.map((i) => i.key)).toEqual([
      "agua",
      "energia",
      "internet",
      "aluguel",
      "condominio",
    ]);
    expect(janeiro.message).toContain("Adicionar os valores deste mês");
  });
  it("competência do título é reconhecida; sem mês no título, null", () => {
    expect(parseTitleCompetence("Aluguel — nov/2026")).toBe("2026-11");
    expect(parseTitleCompetence("Energia — jan/2027")).toBe("2027-01");
    expect(parseTitleCompetence("Aluguel")).toBeNull();
  });
  it("contas do próprio mês completam item a item até sumir o lembrete", () => {
    const janeiro = [
      { title: "Aluguel — jan/2027", totalCents: 200000, billingPeriod: "2027-01" },
      { title: "Condomínio — jan/2027", totalCents: 25000, billingPeriod: "2027-01" },
      { title: "Internet — jan/2027", totalCents: 9000, billingPeriod: "2027-01" },
    ];
    const parcial = buildMonthlyChecklist("2027-01", janeiro, previous);
    expect(parcial.missing.map((i) => i.key)).toEqual(["agua", "energia"]);
    const completo = buildMonthlyChecklist(
      "2027-01",
      [
        ...janeiro,
        { title: "Água — jan/2027", totalCents: 5500, billingPeriod: "2027-01" },
        { title: "Energia — jan/2027", totalCents: 31000, billingPeriod: "2027-01" },
      ],
      previous,
    );
    expect(completo.complete).toBe(true);
    expect(completo.message).toBeNull();
  });
});

describe("canRegisterSharePayment", () => {
  it("dono registra a do outro; membro só a própria; não-membro nunca", () => {
    expect(canRegisterSharePayment({ actorId: "dono", actorRole: "OWNER", shareUserId: "outro" })).toBe(true);
    expect(canRegisterSharePayment({ actorId: "membro", actorRole: "MEMBER", shareUserId: "membro" })).toBe(true);
    expect(canRegisterSharePayment({ actorId: "membro", actorRole: "MEMBER", shareUserId: "dono" })).toBe(false);
    expect(canRegisterSharePayment({ actorId: "fora", actorRole: null, shareUserId: "fora" })).toBe(false);
  });
});

describe("splitEqualCentsBalanced (centavo do mês)", () => {
  it("duas contas ímpares: metades do conjunto diferem no máximo 1 centavo", () => {
    // Água 54,67 e Energia 308,35 (valores fictícios de teste do rateio).
    const totals = [0, 0];
    for (const total of [5467, 30835]) {
      const parts = splitEqualCentsBalanced(total, totals);
      expect(parts[0] + parts[1]).toBe(total);
      totals[0] += parts[0];
      totals[1] += parts[1];
    }
    expect(Math.abs(totals[0] - totals[1])).toBeLessThanOrEqual(1);
    expect(totals[0] + totals[1]).toBe(5467 + 30835);
  });
  it("empate determinístico vai para o primeiro", () => {
    expect(splitEqualCentsBalanced(101, [0, 0])).toEqual([51, 50]);
    expect(splitEqualCentsBalanced(101, [51, 50])).toEqual([50, 51]);
  });
});

describe("lembrete por e-mail (só para o dono configurado)", () => {
  const now = new Date("2027-01-02T12:00:00Z");
  const candidates = [
    { key: "house-share:a", label: "Casa — Aluguel (minha parte)", amountCents: 10000, dueDate: new Date("2027-01-05T12:00:00Z") },
    { key: "house-share:b", label: "Casa — Água (minha parte)", amountCents: 2500, dueDate: new Date("2027-01-02T12:00:00Z") },
    { key: "invoice:c", label: "Fatura pendente", amountCents: 50000, dueDate: new Date("2027-01-20T12:00:00Z") },
  ];
  it("janela D-3 e no dia; fora da janela não entra", () => {
    const due = selectDueReminders(candidates, now, [3, 0]);
    expect(due.map((d) => d.key)).toEqual(["house-share:a", "house-share:b"]);
  });
  it("idempotência: mesma chave no mesmo dia, muda no dia seguinte", () => {
    expect(reminderDedupeKey("house-share:a", now)).toBe("house-share:a:2027-01-02");
    expect(reminderDedupeKey("house-share:a", new Date("2027-01-03T12:00:00Z"))).not.toBe(
      reminderDedupeKey("house-share:a", now),
    );
  });
  it("flag desligada por padrão e destinatário só vem da env (nunca de membro)", () => {
    expect(reminderConfigFromEnv({}).enabled).toBe(false);
    expect(reminderConfigFromEnv({}).recipient).toBeNull();
    const cfg = reminderConfigFromEnv({
      FINANCE_REMINDER_EMAIL_ENABLED: "true",
      FINANCE_REMINDER_EMAIL: "dono@example.com",
    });
    expect(cfg.enabled).toBe(true);
    // O único destinatário possível é o da env; nenhum e-mail de membro
    // (ex.: login fictício de outro membro) entra na configuração.
    expect(cfg.recipient).toBe("dono@example.com");
    expect(cfg.leadDays).toEqual([3, 0]);
  });
  it("e-mail lista o que vence, valor e data", () => {
    const email = buildReminderEmail(selectDueReminders(candidates, now, [3, 0]), now);
    expect(email.text).toContain("Aluguel");
    expect(email.text).toContain("vence em 3 dia(s)");
    expect(email.text).toContain("vence hoje");
  });
});

describe("e-mail mensal dia 1 (lançamentos do apartamento)", () => {
  const config = reminderConfigFromEnv({
    FINANCE_REMINDER_EMAIL_ENABLED: "true",
    FINANCE_REMINDER_EMAIL: "dono@example.com",
  });
  const missing = ["Água", "Energia", "Internet", "Aluguel", "Condomínio"];
  it("dia 1 às 08h BRT (11h UTC) envia; dia 2 não", () => {
    const dia1 = new Date("2027-01-01T11:00:00Z");
    expect(monthlyLaunchPeriod(dia1)).toBe("2027-01");
    expect(decideMonthlyLaunch({ now: dia1, missingLabels: missing, alreadySent: false, config }))
      .toEqual({ send: true, period: "2027-01" });
    const dia2 = new Date("2027-01-02T11:00:00Z");
    expect(monthlyLaunchPeriod(dia2)).toBeNull();
    expect(decideMonthlyLaunch({ now: dia2, missingLabels: missing, alreadySent: false, config }))
      .toEqual({ send: false, reason: "not-day-1" });
  });
  it("fronteira de fuso: 01/01 02h UTC ainda é 31/12 em São Paulo", () => {
    expect(monthlyLaunchPeriod(new Date("2027-01-01T02:00:00Z"))).toBeNull();
    expect(monthlyLaunchPeriod(new Date("2027-01-01T03:00:00Z"))).toBe("2027-01");
  });
  it("idempotência: já enviado no mês não repete; chave distinta dos vencimentos", () => {
    const dia1 = new Date("2027-01-01T11:00:00Z");
    expect(decideMonthlyLaunch({ now: dia1, missingLabels: missing, alreadySent: true, config }))
      .toEqual({ send: false, reason: "already-sent" });
    expect(monthlyLaunchDedupeKey("2027-01")).toBe("monthly-launch:2027-01");
    expect(monthlyLaunchDedupeKey("2027-01")).not.toContain("house-share");
  });
  it("checklist completo não incomoda; flag desligada não envia", () => {
    const dia1 = new Date("2027-01-01T11:00:00Z");
    expect(decideMonthlyLaunch({ now: dia1, missingLabels: [], alreadySent: false, config }))
      .toEqual({ send: false, reason: "checklist-complete" });
    expect(decideMonthlyLaunch({ now: dia1, missingLabels: missing, alreadySent: false, config: reminderConfigFromEnv({}) }))
      .toEqual({ send: false, reason: "disabled" });
  });
  it("e-mail lista o que falta, link de notificações, destinatário só da env", () => {
    const email = buildMonthlyLaunchEmail("2027-01", ["Água", "Energia"], "https://app.example.com/");
    expect(email.subject).toContain("01/2027");
    expect(email.text).toContain("lançamentos do apartamento este mês");
    expect(email.text).toContain("Água, Energia");
    expect(email.text).toContain("https://app.example.com/notificacoes");
    // Nenhum membro é destinatário: a config só conhece o e-mail da env.
    expect(config.recipient).toBe("dono@example.com");
  });
});
