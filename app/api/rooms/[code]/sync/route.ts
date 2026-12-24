import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/game/code";
import { syncGame } from "@/lib/game/play";

type RouteContext = { params: Promise<{ code: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const code = normalizeRoomCode((await context.params).code);
  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }
  try {
    const result = await syncGame(code);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ phase: result.phase });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte uppdatera spelet." }, { status: 500 });
  }
}
