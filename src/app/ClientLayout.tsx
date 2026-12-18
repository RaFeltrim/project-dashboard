"use client";

import { usePathname } from "next/navigation";

/**
 * Layout raiz sem sidebar: o menu vive só em (dashboard)/layout.tsx.
 * Antes os dois renderizavam sidebar (duplicada) e /login precisava de exceção.
 */
export function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthRoute = pathname === "/login" || pathname?.startsWith("/login/");
  if (isAuthRoute) {
    return (
      <body className="bg-slate-950 text-slate-100 antialiased min-h-screen">
        <main className="min-h-screen">{children}</main>
      </body>
    );
  }
  return (
    <body className="bg-slate-950 text-slate-100 antialiased h-screen flex overflow-hidden">
      {children}
    </body>
  );
}
