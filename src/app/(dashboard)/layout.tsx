import { getServerSession } from "next-auth/next";
import { authOptions } from "../../server/auth";
import { DashboardShell } from "../../components/DashboardShell";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession(authOptions);
  return (
    <DashboardShell
      userLabel={session?.user?.name || session?.user?.email || "Usuário"}
      hasSession={!!session}
    >
      {children}
    </DashboardShell>
  );
}
