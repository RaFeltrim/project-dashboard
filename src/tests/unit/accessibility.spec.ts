// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { DashboardShell } from "../../components/DashboardShell";

vi.mock("next/navigation", () => ({ usePathname: () => "/transacoes" }));
vi.mock("../../lib/trpc", () => ({
  trpc: {
    household: {
      notifications: { useQuery: () => ({ data: { count: 2 } }) },
    },
  },
}));
vi.mock("../../components/LogoutButton", () => ({
  LogoutButton: () => React.createElement("button", { type: "button" }, "Sair"),
}));

function luminance(hex: string): number {
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("shell mobile-first acessivel", () => {
  it("tem skip link, hamburguer com aria-expanded e aria-current na rota ativa", () => {
    render(
      React.createElement(
        DashboardShell,
        { userLabel: "Usuário", hasSession: true } as React.ComponentProps<typeof DashboardShell>,
        React.createElement("p", null, "Conteúdo"),
      ),
    );
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" }).getAttribute("href")).toBe("#conteudo-principal");
    const toggle = screen.getByRole("button", { name: "Abrir menu" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Fechar menu" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Transações" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Dashboard Home" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByLabelText("2 notificação(ões) pendente(s)")).toBeTruthy();
  });

  it("texto secundario e foco atingem AA sobre os fundos atuais", () => {
    // slate-400 sobre slate-900/slate-950; indigo-400 (foco) sobre slate-900.
    expect(contrast("#94a3b8", "#0f172a")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#94a3b8", "#020617")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#818cf8", "#0f172a")).toBeGreaterThanOrEqual(4.5);
  });
});
