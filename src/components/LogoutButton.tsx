"use client";
import { signOut } from "next-auth/react";

export function LogoutButton() {
  const handleLogout = async () => {
    await signOut({ redirect: false });
    // Hard navigation: força reload completo e limpa o cache do SessionProvider
    window.location.href = "/login";
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md px-3 text-sm text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
    >
      Sair
    </button>
  );
}
