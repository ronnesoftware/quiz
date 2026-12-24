import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/game/code";
import { joinRoom } from "@/lib/game/rooms";
import { playerCookieName } from "@/lib/game/storage";

export async function POST(request: Request) {
  let code: string | null = null;
  let name = "";

  try {
    const body = (await request.json()) as { code?: unknown; name?: unknown };
    code = typeof body.code === "string" ? normalizeRoomCode(body.code) : null;
    name = typeof body.name === "string" ? body.name : "";
  } catch {
    return NextResponse.json({ error: "Ogiltig förfrågan." }, { status: 400 });
  }

  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }

  try {
    const result = await joinRoom(code, name);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const response = NextResponse.json({ player: result.player });
    response.cookies.set(playerCookieName(code), result.player.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      secure: process.env.NODE_ENV === "production",
    });
    return response;
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte gå med i rummet." }, { status: 500 });
  }
}
