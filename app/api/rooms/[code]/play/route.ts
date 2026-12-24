import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/game/code";
import { getPlayState } from "@/lib/game/play";
import { readRoomAccess } from "@/lib/game/request-access";

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(request: Request, context: RouteContext) {
  const code = normalizeRoomCode((await context.params).code);
  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }
  const { playerId } = await readRoomAccess(request, code);
  try {
    const state = await getPlayState(code, playerId);
    if (!state) {
      return NextResponse.json({ error: "Rummet finns inte." }, { status: 404 });
    }
    return NextResponse.json(state);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte hämta frågan." }, { status: 500 });
  }
}
