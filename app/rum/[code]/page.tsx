import type { Viewport } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { Lobby } from "@/components/lobby/lobby";
import { normalizeRoomCode } from "@/lib/game/code";
import { getRoomSnapshot } from "@/lib/game/rooms";
import { adminCookieName, playerCookieName } from "@/lib/game/storage";

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#101826",
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function RoomPage({ params }: PageProps<"/rum/[code]">) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 py-10">
      <Suspense fallback={<p className="text-base">Öppnar rummet…</p>}>
        <RoomContent params={params} />
      </Suspense>
    </main>
  );
}

async function RoomContent({ params }: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await params;
  const code = normalizeRoomCode(rawCode);

  if (!code) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Ogiltig kod</h1>
        <p className="text-base leading-7 text-foreground/80">Koden ska vara 4 tecken, utan I, O, 0 och 1.</p>
        <Link href="/" className="text-sm font-semibold underline">
          Till startsidan
        </Link>
      </div>
    );
  }

  const jar = await cookies();
  const playerHeader = jar.get(playerCookieName(code))?.value ?? null;
  const playerId = playerHeader && uuidPattern.test(playerHeader) ? playerHeader : null;
  const adminToken = jar.get(adminCookieName(code))?.value ?? null;
  const snapshot = await getRoomSnapshot(code, playerId, adminToken);

  if (!snapshot) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Rummet finns inte</h1>
        <p className="text-base leading-7 text-foreground/80">Kontrollera koden och försök igen.</p>
        <Link href="/" className="text-sm font-semibold underline">
          Till startsidan
        </Link>
      </div>
    );
  }

  return <Lobby initial={snapshot} />;
}
