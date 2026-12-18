import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { getItem } from "../../../../lib/integrations/pluggy";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../../server/auth";
import { getPluggyClient } from "../../../../lib/integrations/pluggy";

const prisma = new PrismaClient();

export async function POST(req: NextRequest) {
  try {
    // Ownership vem da sessão, nunca do body: aceitar userId do cliente
    // permitia vincular um item Pluggy à conta de outro usuário (IDOR).
    const session = await getServerSession(authOptions);
    const userId = session?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { itemId } = await req.json();

    if (!itemId || typeof itemId !== "string") {
      return NextResponse.json({ error: "Missing itemId" }, { status: 400 });
    }

    // Item já vinculado a outro usuário não pode ser tomado/retornado.
    const existing = await prisma.pluggyItem.findUnique({
      where: { pluggyItemId: itemId },
    });
    if (existing && existing.userId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Obter detalhes do item no Pluggy
    const item = await getItem(itemId);

    // Salvar no banco
    const dbItem = await prisma.pluggyItem.upsert({
      where: { pluggyItemId: itemId },
      update: {
        status: item.status,
      },
      create: {
        userId,
        pluggyItemId: itemId,
        connectorId: item.connector?.id,
        name: item.connector?.name || "Banco Desconhecido",
        status: item.status,
      }
    });

    return NextResponse.json({ success: true, item: dbItem });
  } catch (error) {
    console.error("[Pluggy Save Item Error]:", error);
    return NextResponse.json({ error: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
