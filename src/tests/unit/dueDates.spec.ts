import { describe, expect, it } from "vitest";
import { computeDueInfo, nextMonthlyOccurrence, sortByNextDue } from "../../lib/ledger/dueDates";

const ref = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe("nextMonthlyOccurrence", () => {
  it("retorna o dia no mesmo mês quando ainda não passou", () => {
    expect(nextMonthlyOccurrence(17, ref("2026-12-16")).toISOString().slice(0, 10)).toBe("2026-12-17");
  });

  it("inclui o próprio dia (vence hoje)", () => {
    expect(nextMonthlyOccurrence(17, ref("2026-12-17")).toISOString().slice(0, 10)).toBe("2026-12-17");
  });

  it("empurra para o mês seguinte quando já passou", () => {
    expect(nextMonthlyOccurrence(13, ref("2026-12-16")).toISOString().slice(0, 10)).toBe("2027-01-13");
  });

  it("clampa dia 31 em fevereiro (ano não bissexto)", () => {
    expect(nextMonthlyOccurrence(31, ref("2026-02-01")).toISOString().slice(0, 10)).toBe("2026-02-28");
  });

  it("clampa dia 31 em fevereiro bissexto", () => {
    expect(nextMonthlyOccurrence(31, ref("2028-02-01")).toISOString().slice(0, 10)).toBe("2028-02-29");
  });

  it("clampa dia 31 em mês de 30 dias", () => {
    expect(nextMonthlyOccurrence(31, ref("2026-04-01")).toISOString().slice(0, 10)).toBe("2026-04-30");
  });

  it("vira o ano em dezembro", () => {
    expect(nextMonthlyOccurrence(5, ref("2026-12-20")).toISOString().slice(0, 10)).toBe("2027-01-05");
  });

  it("depois do clamp de fevereiro, volta ao dia 31 em março", () => {
    expect(nextMonthlyOccurrence(31, ref("2026-03-01")).toISOString().slice(0, 10)).toBe("2026-03-31");
  });
});

describe("computeDueInfo", () => {
  it("calcula fechamento, vencimento e dias restantes", () => {
    const info = computeDueInfo({ closingDay: 10, dueDay: 17 }, ref("2026-12-16"));
    expect(info).toEqual({
      nextClosingDate: "2027-01-10",
      daysToClosing: 25,
      nextDueDate: "2026-12-17",
      daysToDue: 1,
    });
  });

  it("sem dias configurados retorna nulls", () => {
    expect(computeDueInfo({}, ref("2026-12-16"))).toEqual({
      nextClosingDate: null,
      daysToClosing: null,
      nextDueDate: null,
      daysToDue: null,
    });
  });

  it("vencimento hoje = 0 dias", () => {
    expect(computeDueInfo({ dueDay: 16 }, ref("2026-12-16")).daysToDue).toBe(0);
  });
});

describe("sortByNextDue", () => {
  it("ordena por vencimento mais próximo, sem dueDay por último", () => {
    const sorted = sortByNextDue(
      [
        { name: "sem vencimento", dueDay: null },
        { name: "longe", dueDay: 28 },
        { name: "perto", dueDay: 17 },
      ],
      ref("2026-12-16"),
    );
    expect(sorted.map((s) => s.name)).toEqual(["perto", "longe", "sem vencimento"]);
    expect(sorted[0].dueInfo.daysToDue).toBe(1);
  });
});
