import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/game/code";
import { getScreen } from "@/lib/game/play";
import { readRoomAccess } from "@/lib/game/request-access";

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(request: Request, context: RouteContext) {
  const code = normalizeRoomCode((await context.params).code);
  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }
  const { adminToken } = await readRoomAccess(request, code);
  try {
    const screen = await getScreen(code, adminToken);
    if (!screen) {
      return NextResponse.json({ error: "Rummet finns inte." }, { status: 404 });
    }
    if ("ok" in screen) {
      return NextResponse.json({ error: screen.error }, { status: screen.status });
    }
    return NextResponse.json(screen);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte hämta TV-vyn." }, { status: 500 });
  }
}
