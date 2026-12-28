"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { JoinQr } from "@/components/lobby/join-qr";
import { useTvMode } from "@/components/tv/use-tv-mode";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { roomHeaders } from "@/lib/game/client-auth";
import { adminStorageKey, playerStorageKey } from "@/lib/game/storage";
import type { RoomSnapshot } from "@/lib/game/types";

export function Lobby({ initial }: { initial: RoomSnapshot }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(initial);
  const [name, setName] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [starting, setStarting] = useState(false);
  const { tvMode, portrait, rootRef, enterTvMode, exitTvMode } = useTvMode();
  const code = initial.code;

  const load = useCallback(async () => {
    const playerId = localStorage.getItem(playerStorageKey(code));
    const adminToken = localStorage.getItem(adminStorageKey(code));
    const headers = new Headers();
    if (playerId) {
      headers.set("x-player-id", playerId);
    }
    if (adminToken) {
      headers.set("authorization", `Bearer ${adminToken}`);
    }

    const response = await fetch(`/api/rooms/${code}`, { headers });
    if (!response.ok) {
      return;
    }

    const body = (await response.json()) as RoomSnapshot;
    setSnapshot(body);
  }, [code]);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    const channel = supabase
      .channel(`rum-${code}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms", filter: `code=eq.${code}` },
        () => {
          void load();
        },
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, () => {
        void load();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [code, load]);

  useEffect(() => {
    if (snapshot.phase === "lobby") {
      return;
    }
    if (snapshot.isAdmin) {
      router.replace(`/rum/${code}/admin`);
      return;
    }
    if (snapshot.you) {
      router.replace(`/rum/${code}/spela`);
    }
  }, [code, router, snapshot.isAdmin, snapshot.phase, snapshot.you]);

  async function onStart() {
    setStarting(true);
    setJoinError(null);
    try {
      const response = await fetch(`/api/rooms/${code}/start`, {
        method: "POST",
        headers: roomHeaders(code),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setJoinError(body.error ?? "Kunde inte starta spelet.");
        return;
      }
      router.push(`/rum/${code}/admin`);
    } catch {
      setJoinError("Kunde inte nå servern.");
    } finally {
      setStarting(false);
    }
  }

  async function onJoin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoining(true);
    setJoinError(null);

    try {
      const response = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, name }),
      });
      const body = (await response.json()) as { player?: { id: string }; error?: string };

      if (!response.ok || !body.player) {
        setJoinError(body.error ?? "Kunde inte gå med.");
        return;
      }

      localStorage.setItem(playerStorageKey(code), body.player.id);
      setName("");
      await load();
    } catch {
      setJoinError("Kunde inte nå servern.");
    } finally {
      setJoining(false);
    }
  }

  if (!snapshot.isAdmin && !snapshot.you) {
    return (
      <form onSubmit={onJoin} className="flex flex-col gap-4 rounded-[1.6rem] border border-white/10 bg-card p-5 text-ink shadow-[0_18px_50px_#00000040]">
        <header className="flex flex-col gap-2">
          <p className="text-sm font-semibold tracking-[0.22em] text-muted">Rum {snapshot.code}</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Välj namn</h1>
          <p className="text-base leading-7 text-muted">Namnet syns i lobbyn för de andra.</p>
        </header>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Ditt namn
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={20}
            autoComplete="nickname"
            className="h-12 rounded-xl border border-line bg-white px-3 text-base text-ink"
          />
        </label>
        {joinError ? <p className="text-sm text-danger">{joinError}</p> : null}
        <button
          type="submit"
          disabled={joining}
          className="h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-50"
        >
          {joining ? "Går med…" : "Gå med"}
        </button>
      </form>
    );
  }

  const lobbyTv = tvMode && snapshot.isAdmin;

  return (
    <div
      ref={rootRef}
      className={
        lobbyTv
          ? "fixed inset-0 z-20 flex items-center justify-center overflow-hidden bg-black text-foreground"
          : "flex flex-col gap-6"
      }
    >
      {lobbyTv ? (
        <>
          <div className="stage-bg relative flex h-[min(100dvh,calc(100vw*9/16))] w-[min(100vw,calc(100dvh*16/9))] flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="flex min-h-0 flex-1 flex-row items-center gap-4 overflow-hidden px-4 py-3">
              <div className="flex shrink-0 flex-col items-center justify-center gap-2">
                <p className="text-sm font-semibold tracking-[0.2em] text-accent uppercase">{snapshot.quizTitle}</p>
                <h1 className="font-display text-center text-3xl font-semibold tracking-tight">Scanna för att gå med</h1>
                <JoinQr code={code} large />
              </div>
              <PlayerList players={snapshot.players} compact />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-foreground/20 px-4 py-2 text-sm">
              <span>Lobby</span>
              {joinError ? <span className="text-danger">{joinError}</span> : <span>Starta spelet när TV-läget är igång</span>}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void exitTvMode()}
                  className="rounded-full bg-card px-3 py-2 font-semibold text-ink"
                >
                  Avsluta TV-läge
                </button>
                <button
                  type="button"
                  disabled={starting || snapshot.questionCount === 0}
                  onClick={() => void onStart()}
                  className="rounded-full bg-accent px-4 py-2 font-semibold text-accent-ink disabled:opacity-40"
                >
                  {starting ? "Startar…" : "Starta spelet"}
                </button>
              </div>
            </div>
          </div>
          {portrait ? (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/85 px-8 text-center">
              <p className="text-3xl font-semibold">Rotera telefonen</p>
              <p className="max-w-sm text-base leading-7 text-foreground/80">
                Håll telefonen liggande så fyller lobbyn 16:9 och ser bra ut när du castar till Apple TV.
              </p>
              <button
                type="button"
                onClick={() => void exitTvMode()}
                className="rounded-full bg-card px-5 py-3 text-base font-semibold text-ink"
              >
                Avsluta TV-läge
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold tracking-wide text-foreground/70">{snapshot.quizTitle}</p>
          <p className="rounded-full border border-white/10 bg-card px-3 py-1.5 text-sm font-semibold tracking-[0.28em] text-ink shadow-sm">
            {snapshot.code}
          </p>
        </div>
        <h1 className="font-display text-4xl font-semibold tracking-tight">Lobby</h1>
        <p className="text-base leading-7 text-foreground/80">
          {snapshot.isAdmin
            ? "Låt de andra scanna QR-koden. Öppna TV-vyn och sätt på TV-läget innan du startar spelet."
            : `Du är med som ${snapshot.you?.name}. Vänta på att spelet startar.`}
        </p>
      </header>
      {snapshot.isAdmin ? (
        <section className="flex flex-col items-center gap-3 rounded-[1.6rem] border border-white/10 bg-card p-5 text-ink shadow-[0_18px_50px_#00000040]">
          <h2 className="font-display text-xl font-semibold tracking-tight">Scanna för att gå med</h2>
          <JoinQr code={code} />
        </section>
      ) : null}
      <PlayerList players={snapshot.players} />
      {snapshot.isAdmin ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void enterTvMode()}
            className="h-12 rounded-2xl border border-foreground/20 bg-foreground/8 font-semibold"
          >
            TV-läge
          </button>
          <button
            type="button"
            onClick={() => router.push(`/rum/${code}/admin`)}
            className="h-12 rounded-2xl bg-accent font-semibold text-accent-ink"
          >
            Öppna TV-vyn
          </button>
          <p className="text-sm leading-6 text-foreground/80">
            Spelet startar först när du trycker Starta spelet i TV-vyn.
          </p>
          {snapshot.questionCount === 0 ? (
            <p className="text-sm leading-6 text-foreground/80">Quizet har inga frågor än.</p>
          ) : null}
          {joinError ? <p className="text-sm text-danger">{joinError}</p> : null}
        </div>
      ) : null}
      <Link href="/" className="text-sm font-semibold underline">
        Till startsidan
      </Link>
        </>
      )}
    </div>
  );
}

function PlayerList({
  players,
  compact = false,
}: {
  players: { id: string; name: string }[];
  compact?: boolean;
}) {
  return (
    <section
      className={`flex min-h-0 flex-1 flex-col gap-4 rounded-[1.6rem] border border-white/10 bg-card text-ink shadow-[0_18px_50px_#00000040] ${
        compact ? "overflow-hidden p-4" : "p-5"
      }`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl font-semibold tracking-tight">Med i rummet</h2>
        <p className="text-sm font-semibold text-muted">{players.length} spelare</p>
      </div>
      {players.length === 0 ? (
        <p className="rounded-2xl border border-line bg-white px-4 py-8 text-center text-lg text-muted">
          Ingen har gått med än.
        </p>
      ) : (
        <ul aria-live="polite" className={`flex flex-col gap-3 ${compact ? "min-h-0 overflow-hidden" : ""}`}>
          {players.map((player) => (
            <li
              key={player.id}
              className={`flex items-center gap-3 rounded-2xl border border-line bg-white px-4 font-semibold ${
                compact ? "py-3 text-lg" : "py-4 text-xl"
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-sm text-accent">
                {player.name.slice(0, 1).toUpperCase()}
              </span>
              {player.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
