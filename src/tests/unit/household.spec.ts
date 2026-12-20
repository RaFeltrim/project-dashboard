import { describe, expect, it } from "vitest";
import {
  isValidBillingPeriod,
  splitEqualCents,
  summarizeShares,
} from "../../lib/household";

describe("splitEqualCents (rateio da casa)", () => {
  it("divide 50/50 exato", () => {
    expect(splitEqualCents(100000, 2)).toEqual([50000, 50000]);
  });
  it("resto de centavo não some: soma sempre fecha o total", () => {
    const parts = splitEqualCents(100001, 2);
    expect(parts).toEqual([50001, 50000]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100001);
    expect(splitEqualCents(100, 3).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("rejeita entrada inválida", () => {
    expect(() => splitEqualCents(-1, 2)).toThrow();
    expect(() => splitEqualCents(100, 0)).toThrow();
    expect(() => splitEqualCents(10.5, 2)).toThrow();
  });
});

describe("summarizeShares", () => {
  it("total/pago/pendente e fullyPaid", () => {
    const s = summarizeShares([
      { userId: "a", amountDueCents: 50000, amountPaidCents: 50000 },
      { userId: "b", amountDueCents: 50000, amountPaidCents: null },
    ]);
    expect(s).toEqual({
      totalCents: 100000,
      paidCents: 50000,
      pendingCents: 50000,
      fullyPaid: false,
    });
  });
  it("vazio não é fullyPaid", () => {
    expect(summarizeShares([]).fullyPaid).toBe(false);
  });
});

describe("isValidBillingPeriod", () => {
  it("aceita YYYY-MM válido e rejeita o resto", () => {
    expect(isValidBillingPeriod("2026-12")).toBe(true);
    expect(isValidBillingPeriod("2026-13")).toBe(false);
    expect(isValidBillingPeriod("12/2026")).toBe(false);
  });
});
