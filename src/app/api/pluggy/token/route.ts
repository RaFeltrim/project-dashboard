import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../../server/auth";
import { createConnectToken } from "../../../../lib/integrations/pluggy";

export async function GET() {
  try {
    // Connect token só para usuário logado (antes qualquer um cunhava um).
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const token = await createConnectToken();
    return NextResponse.json({ accessToken: token });
  } catch (error) {
    console.error("[Pluggy Token Error]:", error);
    return NextResponse.json({ error: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
