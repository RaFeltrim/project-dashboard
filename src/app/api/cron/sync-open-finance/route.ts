import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getItem } from "../../../../lib/integrations/pluggy";
import { CRON_MAX_PLUGGY_ITEMS, CRON_TIME_BUDGET_MS } from "../../../../lib/limits";
import { getPluggyClient, getAccounts, getTransactions, getInvestments } from "../../../../lib/integrations/pluggy";
import { isAuthorizedCronRequest } from "../../../../lib/cronAuth";

const prisma = new PrismaClient();

// Vercel Cron Functions max duration
export const maxDuration = 60; 

export async function GET(req: NextRequest) {
  try {
    if (!isAuthorizedCronRequest(req.headers.get("authorization"))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Teto por execução + orçamento de tempo (maxDuration 60s):
    // o que não couber fica para a próxima rodada do cron.
    const pluggyItems = await prisma.pluggyItem.findMany({
      orderBy: { createdAt: "asc" },
      take: CRON_MAX_PLUGGY_ITEMS,
    });
    const syncLogs: string[] = [];
    const deadline = Date.now() + CRON_TIME_BUDGET_MS;
    let partial = false;

    for (const dbItem of pluggyItems) {
      if (Date.now() >= deadline) { partial = true; break; }
      try {
        // Verificar status no Pluggy
        const pluggyItemData = await getItem(dbItem.pluggyItemId);
        
        if (pluggyItemData.status !== "UPDATED") {
          await prisma.pluggyItem.update({
            where: { id: dbItem.id },
            data: { status: pluggyItemData.status }
          });
          syncLogs.push(`Item ${dbItem.name} pulado. Status atual: ${pluggyItemData.status}`);
          continue;
        }
        // 1. Atualizar contas (Saldos Correntes)
        const accounts = await getAccounts(dbItem.pluggyItemId);
        let totalBalance = 0;

        for (const acc of accounts.results) {
          totalBalance += acc.balance;
          await prisma.pluggyAccount.upsert({
            where: { accountId: acc.id },
            update: { balance: acc.balance, name: acc.name },
            create: {
              pluggyItemId: dbItem.id,
              accountId: acc.id,
              name: acc.name,
              type: acc.type,
              subtype: acc.subtype,
              balance: acc.balance,
              currency: acc.currencyCode,
            }
          });
        }

        // 2. Atualizar investimentos (Caixinhas)
        const investments = await getInvestments(dbItem.pluggyItemId);
        for (const inv of investments.results) {
          totalBalance += inv.balance;
          await prisma.pluggyInvestment.upsert({
            where: { investmentId: inv.id },
            update: { balance: inv.balance },
            create: {
              pluggyItemId: dbItem.id,
              investmentId: inv.id,
              name: inv.name,
              type: inv.type,
              balance: inv.balance,
              currency: inv.currencyCode,
            }
          });
        }

        // 3. Atualizar o MercadoPagoConfig mock legacy para fins de manter o gráfico rodando (Retrocompatibilidade)
        // Isso permite que o dashboard puxe o totalBalance sem quebrar
        await prisma.mercadoPagoConfig.upsert({
          where: { userId: dbItem.userId },
          update: { balance: totalBalance, lastSyncAt: new Date() },
          create: {
            userId: dbItem.userId,
            accessToken: "OPEN_FINANCE_SYNCED", // Token fake, apenas indicando open finance
            balance: totalBalance,
            lastSyncAt: new Date()
          }
        });

        syncLogs.push(`Item ${dbItem.name} sincronizado. Saldo+Invest: ${totalBalance}`);

      } catch (err) {
        console.error(`Erro ao sincronizar Item ${dbItem.pluggyItemId}:`, err);
        syncLogs.push(`Erro no Item ${dbItem.name}: ${(err instanceof Error ? err.message : String(err))}`);
      }
    }

    return NextResponse.json({ success: true, partial, logs: syncLogs });

  } catch (error) {
    console.error("[cron/sync-open-finance] Error:", error);
    return NextResponse.json({ error: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
