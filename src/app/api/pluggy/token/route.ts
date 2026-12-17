import { NextResponse } from "next/server";
import { createConnectToken } from "../../../../lib/integrations/pluggy";

export async function GET() {
  try {
    const token = await createConnectToken();
    return NextResponse.json({ accessToken: token });
  } catch (error) {
    console.error("[Pluggy Token Error]:", error);
    return NextResponse.json({ error: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
