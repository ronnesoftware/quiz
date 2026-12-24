import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { PlayerRound } from "@/components/player/player-round";
import { normalizeRoomCode } from "@/lib/game/code";
import { getPlayState } from "@/lib/game/play";
import { playerCookieName } from "@/lib/game/storage";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default function PlayPage({ params }: PageProps<"/rum/[code]/spela">) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 py-10">
      <Suspense fallback={<p className="text-base">Öppnar frågan…</p>}>
        <PlayContent params={params} />
      </Suspense>
    </main>
  );
}

async function PlayContent({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) {
    return <p>Ogiltig kod.</p>;
  }
  const jar = await cookies();
  const playerHeader = jar.get(playerCookieName(code))?.value ?? null;
  const playerId = playerHeader && uuidPattern.test(playerHeader) ? playerHeader : null;
  const state = await getPlayState(code, playerId);
  if (!state) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Rummet finns inte</h1>
        <Link href="/" className="text-sm font-semibold underline">
          Till startsidan
        </Link>
      </div>
    );
  }
  return <PlayerRound code={code} initial={state} />;
}
