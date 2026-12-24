"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
      <form onSubmit={onJoin} className="flex flex-col gap-4 rounded-3xl bg-card p-5 text-ink shadow-lg">
        <header className="flex flex-col gap-2">
          <p className="text-sm font-semibold tracking-wide text-muted">Rum {snapshot.code}</p>
          <h1 className="text-3xl font-semibold tracking-tight">Välj namn</h1>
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

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold tracking-wide text-foreground/70">{snapshot.quizTitle}</p>
          <p className="rounded-xl bg-card px-3 py-1.5 text-sm font-semibold tracking-[0.18em] text-ink shadow-sm">
            {snapshot.code}
          </p>
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Lobby</h1>
        <p className="text-base leading-7 text-foreground/80">
          {snapshot.isAdmin
            ? "Säg koden högt. De andra skriver in den på startsidan."
            : `Du är med som ${snapshot.you?.name}. Vänta på att spelet startar.`}
        </p>
      </header>
      <section className="flex flex-col gap-4 rounded-3xl bg-card p-5 text-ink shadow-lg">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl font-semibold tracking-tight">Med i rummet</h2>
          <p className="text-sm font-semibold text-muted">
            {snapshot.players.length} spelare
          </p>
        </div>
        {snapshot.players.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-4 py-8 text-center text-lg text-muted">
            Ingen har gått med än.
          </p>
        ) : (
          <ul aria-live="polite" className="flex flex-col gap-3">
            {snapshot.players.map((player, index) => (
              <li
                key={player.id}
                className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-4 text-xl font-semibold"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm text-accent-ink">
                  {index + 1}
                </span>
                {player.name}
              </li>
            ))}
          </ul>
        )}
      </section>
      {snapshot.isAdmin ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={starting || snapshot.questionCount === 0}
            onClick={() => void onStart()}
            className="h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-40"
          >
            {starting ? "Startar…" : "Starta spelet"}
          </button>
          {snapshot.questionCount === 0 ? (
            <p className="text-sm leading-6 text-foreground/80">Quizet har inga frågor än.</p>
          ) : null}
          {joinError ? <p className="text-sm text-danger">{joinError}</p> : null}
        </div>
      ) : null}
      <Link href="/" className="text-sm font-semibold underline">
        Till startsidan
      </Link>
    </div>
  );
}
