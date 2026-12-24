import "server-only";

import { cookies } from "next/headers";
import { adminCookieName, playerCookieName } from "@/lib/game/storage";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function readRoomAccess(request: Request, code: string) {
  const jar = await cookies();
  const playerHeader = request.headers.get("x-player-id");
  const playerCookie = jar.get(playerCookieName(code))?.value ?? null;
  const playerId =
    playerHeader && uuidPattern.test(playerHeader)
      ? playerHeader
      : playerCookie && uuidPattern.test(playerCookie)
        ? playerCookie
        : null;
  return {
    playerId,
    adminToken: jar.get(adminCookieName(code))?.value ?? readBearer(request),
  };
}

function readBearer(request: Request) {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  return token || null;
}
