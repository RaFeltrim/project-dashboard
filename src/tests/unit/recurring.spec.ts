import { describe, expect, it } from "vitest";
import {
  projectOccurrences,
  remainingInstallments,
  upcomingDebits,
  type RecurringChargeLike,
} from "../../lib/ledger/recurring";

const ref = (iso: string) => new Date(`${iso}T12:00:00Z`);

function charge(overrides: Partial<RecurringChargeLike> = {}): RecurringChargeLike {
  return {
    id: "c1",
    description: "Assinatura fictícia",
    amountCents: 4990,
    dayOfMonth: 10,
    active: true,
    startsAt: ref("2026-01-01"),
    ...overrides,
  };
}

describe("projectOccurrences", () => {
  it("projeta os próximos meses incluindo hoje", () => {
    expect(projectOccurrences(charge(), ref("2026-12-10"), 3)).toEqual([
      "2026-12-10",
      "2027-01-10",
      "2027-02-10",
    ]);
  });

  it("vira o ano", () => {
    expect(projectOccurrences(charge({ dayOfMonth: 5 }), ref("2026-12-20"), 2)).toEqual([
      "2027-01-05",
      "2027-02-05",
    ]);
  });

  it("clampa dia 31 em meses curtos e volta ao 31 sem deriva", () => {
    expect(projectOccurrences(charge({ dayOfMonth: 31 }), ref("2026-01-15"), 4)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("clampa dia 31 em fevereiro bissexto", () => {
    expect(projectOccurrences(charge({ dayOfMonth: 31 }), ref("2028-02-01"), 1)).toEqual([
      "2028-02-29",
    ]);
  });

  it("respeita startsAt futuro", () => {
    const future = charge({ dayOfMonth: 10, startsAt: ref("2027-03-15") });
    expect(projectOccurrences(future, ref("2026-12-01"), 2)).toEqual([
      "2027-04-10",
      "2027-05-10",
    ]);
  });

  it("respeita endsAt", () => {
    const ending = charge({ endsAt: ref("2027-01-10") });
    expect(projectOccurrences(ending, ref("2026-12-01"), 6)).toEqual([
      "2026-12-10",
      "2027-01-10",
    ]);
  });

  it("limita às parcelas restantes", () => {
    const installment = charge({
      isInstallment: true,
      installmentIndex: 11,
      installmentTotal: 12,
    });
    expect(remainingInstallments(installment)).toBe(2);
    expect(projectOccurrences(installment, ref("2026-12-01"), 6)).toHaveLength(2);
  });

  it("inativa ou quitada não projeta", () => {
    expect(projectOccurrences(charge({ active: false }), ref("2026-12-01"))).toEqual([]);
    const paid = charge({ isInstallment: true, installmentIndex: 13, installmentTotal: 12 });
    expect(projectOccurrences(paid, ref("2026-12-01"))).toEqual([]);
  });
});

describe("upcomingDebits", () => {
  it("filtra pela janela, ordena e marca alerta", () => {
    const charges = [
      charge({ id: "a", description: "Longe", dayOfMonth: 25 }),
      charge({ id: "b", description: "Perto", dayOfMonth: 18 }),
      charge({ id: "c", description: "Fora da janela", dayOfMonth: 10 }),
    ];
    const debits = upcomingDebits(charges, ref("2026-12-16"), 14, 3);
    expect(debits.map((d) => d.chargeId)).toEqual(["b", "a"]);
    expect(debits[0]).toMatchObject({ date: "2026-12-18", daysUntil: 2, alert: true });
    expect(debits[1]).toMatchObject({ date: "2026-12-25", daysUntil: 9, alert: false });
  });

  it("débito hoje tem daysUntil 0 e alerta", () => {
    const [debit] = upcomingDebits([charge({ dayOfMonth: 16 })], ref("2026-12-16"), 30, 3);
    expect(debit).toMatchObject({ daysUntil: 0, alert: true });
  });

  it("inclui duas ocorrências em janela de 45 dias com rótulo de parcela", () => {
    const installment = charge({
      isInstallment: true,
      installmentIndex: 3,
      installmentTotal: 12,
      dayOfMonth: 20,
    });
    const debits = upcomingDebits([installment], ref("2026-12-16"), 45, 3);
    expect(debits.map((d) => d.installmentLabel)).toEqual(["3/12", "4/12"]);
    expect(debits.map((d) => d.date)).toEqual(["2026-12-20", "2027-01-20"]);
  });

  it("janela configurável menor exclui débito distante", () => {
    expect(upcomingDebits([charge({ dayOfMonth: 25 })], ref("2026-12-16"), 7)).toEqual([]);
  });
});
