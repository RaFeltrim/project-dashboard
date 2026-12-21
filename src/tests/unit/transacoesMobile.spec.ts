// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import TransacoesPage from "../../app/(dashboard)/transacoes/page";

/**
 * Transações mobile (~390px): lista em cards sem rolagem horizontal;
 * a tabela larga (min-w) só aparece no desktop (hidden md:block).
 */

const items = [
  {
    id: "t1",
    occurredAt: new Date(2026, 11, 20),
    rawDescription: "Mercado do bairro",
    amount: -123.45,
    motor: "SANTANDER",
  },
  {
    id: "t2",
    occurredAt: new Date(2026, 11, 19),
    rawDescription: "Salário",
    amount: 3000,
    motor: "MANUAL",
  },
];

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { id: "u1" } } }),
}));
vi.mock("../../lib/trpc", () => ({
  trpc: {
    transaction: {
      getAll: { useQuery: () => ({ data: { items }, refetch: vi.fn(), isLoading: false }) },
      delete: { useMutation: () => ({ mutate: vi.fn() }) },
    },
  },
}));

describe("transações mobile-first", () => {
  it("lista em cards com data, descrição, valor e motor; tabela só desktop", () => {
    const { container } = render(React.createElement(TransacoesPage));

    const list = screen.getByRole("list", { name: "Transações" });
    expect(list.className).toContain("md:hidden");
    const cards = within(list).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("Mercado do bairro")).toBeTruthy();
    expect(within(cards[0]).getByText(/123,45/)).toBeTruthy();
    expect(within(cards[0]).getByText(/20\/12\/2026 · SANTANDER/)).toBeTruthy();
    const excluir = within(cards[0]).getByRole("button", { name: /Excluir transação Mercado/ });
    expect(excluir.className).toContain("min-h-[44px]");

    // Tabela larga não pode forçar overflow no mobile.
    const table = container.querySelector("table");
    expect(table).toBeTruthy();
    const wrapper = table?.closest("div.hidden");
    expect(wrapper?.className).toContain("md:block");

    // Ordenação acessível no mobile sem depender da tabela.
    expect(screen.getByLabelText("Ordenar por")).toBeTruthy();
  });
});
