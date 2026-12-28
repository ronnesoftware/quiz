import type { Viewport } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { TvScreen } from "@/components/admin/tv-screen";
import { normalizeRoomCode } from "@/lib/game/code";
import { getScreen } from "@/lib/game/play";
import { adminCookieName } from "@/lib/game/storage";

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#101826",
};

export default function AdminPage({ params }: PageProps<"/rum/[code]/admin">) {
  return (
    <Suspense fallback={<p className="px-5 py-10 text-base">Öppnar TV-vyn…</p>}>
      <AdminContent params={params} />
    </Suspense>
  );
}

async function AdminContent({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode((await params).code);
  if (!code) {
    return <p className="px-5 py-10">Ogiltig kod.</p>;
  }
  const jar = await cookies();
  const screen = await getScreen(code, jar.get(adminCookieName(code))?.value ?? null);
  if (!screen) {
    return <p className="px-5 py-10">Rummet finns inte.</p>;
  }
  if ("ok" in screen) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-5 py-10">
        <h1 className="text-3xl font-semibold tracking-tight">TV-vyn är låst</h1>
        <p className="text-base leading-7 text-foreground/80">{screen.error}</p>
        <Link href={`/rum/${code}`} className="text-sm font-semibold underline">
          Till rummet
        </Link>
      </main>
    );
  }
  return <TvScreen code={code} initial={screen} />;
}
