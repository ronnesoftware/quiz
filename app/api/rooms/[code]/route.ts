import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { adminCookieName } from "@/lib/game/storage";
import { normalizeRoomCode } from "@/lib/game/code";
import { getRoomSnapshot } from "@/lib/game/rooms";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ code: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }

  const playerHeader = request.headers.get("x-player-id");
  const playerId = playerHeader && uuidPattern.test(playerHeader) ? playerHeader : null;
  const jar = await cookies();
  const adminToken = jar.get(adminCookieName(code))?.value ?? readBearer(request);

  try {
    const snapshot = await getRoomSnapshot(code, playerId, adminToken);
    if (!snapshot) {
      return NextResponse.json({ error: "Rummet finns inte." }, { status: 404 });
    }
    return NextResponse.json(snapshot);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte hämta rummet." }, { status: 500 });
  }
}

function readBearer(request: Request) {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}
