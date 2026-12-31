import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/game/code";
import { markMediaReady } from "@/lib/game/play";
import { readRoomAccess } from "@/lib/game/request-access";

type RouteContext = { params: Promise<{ code: string }> };

export async function POST(request: Request, context: RouteContext) {
  const code = normalizeRoomCode((await context.params).code);
  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }
  const { adminToken } = await readRoomAccess(request, code);
  try {
    const result = await markMediaReady(code, adminToken);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte starta frågetiden." }, { status: 500 });
  }
}
