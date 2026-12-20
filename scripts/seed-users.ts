import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

/**
 * Seed seguro de usuários + household (casa).
 *
 * Regras:
 * - Nenhuma senha/e-mail literal no código; tudo via env (cofre/Vercel).
 * - GUSTAVO_EMAIL + GUSTAVO_PASSWORD criam/atualizam o Gustavo.
 * - ADMIN_PASSWORD é OPCIONAL: só redefine a senha do Rafael se vier
 *   definida — rodar o seed do Gustavo nunca reseta o Rafael à toa.
 * - Senhas com mínimo de 12 caracteres. Nada de senha em log.
 * - Se Rafael e Gustavo existirem, garante o household ligando os dois
 *   (Rafael OWNER, Gustavo MEMBER), idempotente.
 *
 * Uso (valores só no ambiente, nunca no chat/código):
 *   GUSTAVO_EMAIL=... GUSTAVO_PASSWORD=... npx tsx scripts/seed-users.ts
 */
const prisma = new PrismaClient();

function requireStrongPassword(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Defina ${name} no ambiente.`);
  if (value.length < 12) throw new Error(`${name} precisa de pelo menos 12 caracteres.`);
  return value;
}

async function main() {
  const gustavoEmail = process.env.GUSTAVO_EMAIL?.trim().toLowerCase();
  if (!gustavoEmail || !gustavoEmail.includes("@")) {
    throw new Error("Defina GUSTAVO_EMAIL (e-mail real do Gustavo) no ambiente.");
  }
  const gustavoPassword = requireStrongPassword(
    "GUSTAVO_PASSWORD",
    process.env.GUSTAVO_PASSWORD,
  );
  const adminPassword = process.env.ADMIN_PASSWORD
    ? requireStrongPassword("ADMIN_PASSWORD", process.env.ADMIN_PASSWORD)
    : null;

  // Rafael: só mexe se ADMIN_PASSWORD vier definida explicitamente.
  let rafael = await prisma.user.findUnique({
    where: { email: "rafael@financehub.local" },
    select: { id: true, name: true },
  });
  if (adminPassword) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    rafael = await prisma.user.upsert({
      where: { email: "rafael@financehub.local" },
      update: { passwordHash, name: "Rafael Feltrim", role: UserRole.ADMIN },
      create: {
        email: "rafael@financehub.local",
        name: "Rafael Feltrim",
        passwordHash,
        role: UserRole.ADMIN,
      },
      select: { id: true, name: true },
    });
    console.log("Rafael criado/atualizado (senha redefinida via env).");
  } else {
    console.log(
      rafael
        ? "Rafael já existe; senha NÃO alterada (ADMIN_PASSWORD ausente)."
        : "Rafael não existe e ADMIN_PASSWORD ausente: nada criado para ele.",
    );
  }

  const gustavoHash = await bcrypt.hash(gustavoPassword, 12);
  const gustavo = await prisma.user.upsert({
    where: { email: gustavoEmail },
    update: { passwordHash: gustavoHash, name: "Gustavo Contiero" },
    create: {
      email: gustavoEmail,
      name: "Gustavo Contiero",
      passwordHash: gustavoHash,
      role: UserRole.USER,
    },
    select: { id: true, name: true },
  });
  console.log("Gustavo criado/atualizado (login próprio).");

  // Household ligando os dois, se o Rafael já existir.
  if (rafael) {
    const existing = await prisma.householdMember.findFirst({
      where: { userId: rafael.id },
      select: { householdId: true },
    });
    const householdId =
      existing?.householdId ??
      (
        await prisma.household.create({
          data: {
            name: "Casa",
            members: { create: { userId: rafael.id, role: "OWNER" } },
          },
          select: { id: true },
        })
      ).id;
    await prisma.householdMember.upsert({
      where: { householdId_userId: { householdId, userId: gustavo.id } },
      create: { householdId, userId: gustavo.id, role: "MEMBER" },
      update: {},
    });
    console.log("Household garantido: Rafael (dono) + Gustavo (membro).");
  } else {
    console.log("Household não criado: crie o Rafael primeiro.");
  }

  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e instanceof Error ? e.message : "Erro no seed de usuários.");
  await prisma.$disconnect();
  process.exit(1);
});
