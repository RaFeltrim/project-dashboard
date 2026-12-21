"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "./LogoutButton";
import { trpc } from "../lib/trpc";

type NavItem = { href: string; label: string; accent?: string };
type NavGroup = { title?: string; items: NavItem[] };

const NAV: NavGroup[] = [
  { items: [{ href: "/", label: "Dashboard Home" }, { href: "/notificacoes", label: "Notificações" }] },
  {
    title: "Motores",
    items: [
      { href: "/motores/mercado-pago", label: "Mercado Pago", accent: "text-blue-400" },
      { href: "/motores/santander", label: "Santander Parse", accent: "text-red-400" },
      { href: "/motores/nubank-rateio", label: "Nubank (Mãe)", accent: "text-purple-400" },
      { href: "/motores/cartao-tia", label: "Cartão Tia", accent: "text-yellow-400" },
    ],
  },
  {
    title: "Gestão",
    items: [
      { href: "/transacoes", label: "Transações" },
      { href: "/gestao/caixinhas", label: "Caixinhas (Cofres)", accent: "text-emerald-400" },
      { href: "/categorias", label: "Categorias" },
      { href: "/fontes", label: "Fontes (Contas)" },
      { href: "/casa", label: "Casa" },
        { href: "/agente-ia", label: "Agente IA" },
    ],
  },
];

function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function Brand() {
  return (
    <div>
      <p className="text-xl font-bold bg-gradient-to-r from-indigo-500 to-purple-500 bg-clip-text text-transparent">
        Finance Hub
      </p>
      <p className="text-xs text-slate-400 mt-1">Automação sem estresse</p>
    </div>
  );
}

export function DashboardShell({
  children,
  userLabel,
  hasSession,
}: {
  children: React.ReactNode;
  userLabel: string;
  hasSession: boolean;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const notifications = trpc.household.notifications.useQuery(undefined, {
    enabled: hasSession,
    staleTime: 60_000,
  });
  const notificationCount = notifications.data?.count ?? 0;

  // Fecha o menu mobile com Escape (troca de rota fecha no clique do link).
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const nav = (
    <nav aria-label="Navegação principal" className="flex-1 space-y-1 overflow-y-auto">
      {NAV.map((group) => (
        <div key={group.title ?? "principal"}>
          {group.title ? (
            <p className="px-3 pt-4 pb-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              {group.title}
            </p>
          ) : null}
          {group.items.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex min-h-[44px] items-center rounded-md px-3 py-2 text-sm transition-colors hover:bg-slate-800 ${
                  active ? "bg-slate-800 font-semibold text-slate-100" : item.accent ?? "text-slate-300"
                }`}
              >
                <span className="flex items-center gap-2">
                  {item.label}
                  {item.href === "/notificacoes" && notificationCount > 0 ? (
                    <span
                      aria-label={`${notificationCount} notificação(ões) pendente(s)`}
                      className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded-full bg-blue-600 px-1 text-xs font-semibold text-white"
                    >
                      {notificationCount}
                    </span>
                  ) : null}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const footer = (
    <div className="pt-4 border-t border-slate-800">
      <div className="px-3 py-2 text-sm text-slate-400 flex justify-between items-center gap-2">
        <span className="min-w-0 truncate">{userLabel}</span>
        {hasSession ? <LogoutButton /> : null}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col md:flex-row">
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:flex focus:min-h-[44px] focus:items-center focus:rounded-md focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-white"
      >
        Pular para o conteúdo
      </a>

      {/* Barra superior mobile (<md): antes a sidebar fixa de 256px comia a tela. */}
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2 md:hidden">
        <Brand />
        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="menu-mobile"
          aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
          onClick={() => setMenuOpen((v) => !v)}
          className="flex h-11 w-11 items-center justify-center rounded-md text-slate-200 hover:bg-slate-800"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            {menuOpen ? (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>
      </header>

      {menuOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/70 md:hidden"
        />
      ) : null}

      {/* Um so menu: drawer no mobile (<md), sidebar fixa no desktop. */}
      <aside
        id="menu-mobile"
        aria-label="Menu"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col space-y-6 border-r border-slate-800 bg-slate-900 p-4 transition-transform md:static md:z-auto md:w-64 md:max-w-none md:shrink-0 md:translate-x-0 ${
          menuOpen ? "translate-x-0 max-md:visible" : "-translate-x-full max-md:invisible"
        }`}
      >
        <Brand />
        {nav}
        {footer}
      </aside>

      <main id="conteudo-principal" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto bg-slate-950 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
