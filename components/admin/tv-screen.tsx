"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { roomHeaders } from "@/lib/game/client-auth";
import { currentStepNumber, currentStepRemainingMs, deadlineMs } from "@/lib/game/scoring";
import type { ScreenState } from "@/lib/game/types";

export function TvScreen({ code, initial }: { code: string; initial: ScreenState }) {
  const [screen, setScreen] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [clock, setClock] = useState(() => ({
    server: new Date(initial.serverNow).getTime(),
    client: Date.now(),
  }));
  const syncedFor = useRef<string | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [tvMode, setTvMode] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const nativeFullscreen = useRef(false);

  async function enableAudio() {
    try {
      const context = new AudioContext();
      await context.resume();
      const buffer = context.createBuffer(1, 1, 22050);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start(0);
      setAudioReady(true);
    } catch {
      setAudioReady(false);
    }
  }

  const load = useCallback(async () => {
    const response = await fetch(`/api/rooms/${code}/screen`, { headers: roomHeaders(code) });
    const body = (await response.json()) as ScreenState & { error?: string };
    if (!response.ok) {
      setError(body.error ?? "Kunde inte hämta TV-vyn.");
      return;
    }
    setClock({ server: new Date(body.serverNow).getTime(), client: Date.now() });
    setScreen((current) => {
      const sameQuestion = current.questionIndex === body.questionIndex;
      return {
        ...body,
        imageSrcs:
          sameQuestion && current.imageSrcs.length === body.imageSrcs.length && current.imageSrcs.length > 0
            ? current.imageSrcs
            : body.imageSrcs,
        audioSrc: sameQuestion && current.audioSrc && body.audioSrc ? current.audioSrc : body.audioSrc,
      };
    });
    setError(null);
  }, [code]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    for (const src of screen.imageSrcs) {
      const image = new Image();
      image.decoding = "async";
      image.src = src;
    }
  }, [screen.imageSrcs]);

  useEffect(() => {
    const media = window.matchMedia("(orientation: portrait)");
    const sync = () => setPortrait(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    function onFullscreenChange() {
      if (nativeFullscreen.current && !fullscreenElement()) {
        nativeFullscreen.current = false;
        setTvMode(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        nativeFullscreen.current = false;
        setTvMode(false);
        void exitDocumentFullscreen();
      }
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  async function enterTvMode() {
    setTvMode(true);
    const node = rootRef.current ?? document.documentElement;
    try {
      await requestNodeFullscreen(node);
    } catch {
      try {
        await requestNodeFullscreen(document.documentElement);
      } catch {
        // iOS Safari often blocks element fullscreen; CSS TV mode still applies.
      }
    }
    nativeFullscreen.current = Boolean(fullscreenElement());
    try {
      await (
        window.screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> }
      ).lock?.("landscape");
    } catch {
      // Orientation lock is unavailable on many phones, including iOS Safari.
    }
  }

  async function exitTvMode() {
    setTvMode(false);
    nativeFullscreen.current = false;
    try {
      await exitDocumentFullscreen();
    } catch {
      // Already left fullscreen, or the browser never entered it.
    }
    try {
      (window.screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.();
    } catch {
      // Ignore unlock failures on browsers without orientation lock.
    }
  }

  useEffect(() => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) {
      return;
    }
    let active = true;
    let remove = () => {};
    void import("@/lib/supabase/browser").then(({ getBrowserSupabase }) => {
      if (!active) {
        return;
      }
      const channel = getBrowserSupabase()
        .channel(`tv-${code}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "rooms", filter: `code=eq.${code}` },
          () => {
            void load();
          },
        )
        .subscribe();
      remove = () => {
        void getBrowserSupabase().removeChannel(channel);
      };
    });
    return () => {
      active = false;
      remove();
    };
  }, [code, load]);

  const remaining =
    screen.phase === "question" && screen.questionStartedAt && screen.stepSeconds
      ? Math.max(
          0,
          deadlineMs(screen.questionStartedAt, screen.stepSeconds, screen.stepCount || 1) -
            (clock.server + (now - clock.client)),
        )
      : null;

  useEffect(() => {
    if (screen.phase !== "question" || remaining === null || remaining > 0) {
      return;
    }
    const key = `${screen.questionIndex}:${screen.questionStartedAt}`;
    if (syncedFor.current === key) {
      return;
    }
    syncedFor.current = key;
    void fetch(`/api/rooms/${code}/sync`, { method: "POST" }).then(() => load());
  }, [code, load, remaining, screen.phase, screen.questionIndex, screen.questionStartedAt]);

  async function onNext() {
    setError(null);
    const response = await fetch(`/api/rooms/${code}/next`, {
      method: "POST",
      headers: roomHeaders(code),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error ?? "Kunde inte gå vidare.");
      return;
    }
    await load();
  }

  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);
  const serverNow = clock.server + (now - clock.client);
  const imageQuestion = screen.imageSrcs.length > 0;
  const musicQuestion = screen.musicQuestion;
  const musicProgress =
    musicQuestion && remaining !== null && screen.stepSeconds
      ? remaining / (screen.stepSeconds * 1000)
      : 0;
  const visibleCount =
    screen.phase === "question" && screen.questionStartedAt && screen.stepSeconds
      ? currentStepNumber(screen.questionStartedAt, screen.stepSeconds, screen.imageSrcs.length || 1, serverNow)
      : 0;
  const stepRemaining =
    screen.phase === "question" && screen.questionStartedAt && screen.stepSeconds && imageQuestion
      ? currentStepRemainingMs(
          screen.questionStartedAt,
          screen.stepSeconds,
          screen.imageSrcs.length || 1,
          serverNow,
        )
      : null;
  const stepProgress =
    stepRemaining !== null && screen.stepSeconds ? stepRemaining / (screen.stepSeconds * 1000) : 0;

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 z-10 overflow-hidden text-foreground ${
        tvMode
          ? "flex items-center justify-center bg-black"
          : "flex flex-col bg-[radial-gradient(circle_at_12%_8%,#ff6a2a66,transparent_28%),radial-gradient(circle_at_88%_0%,#2dd4bf55,transparent_26%),linear-gradient(180deg,#3d1d96_0%,#1f4f96_58%,#163868_100%)]"
      }`}
    >
      <div
        className={
          tvMode
            ? "relative flex h-[min(100dvh,calc(100vw*9/16))] w-[min(100vw,calc(100dvh*16/9))] flex-col overflow-hidden bg-[radial-gradient(circle_at_12%_8%,#ff6a2a66,transparent_28%),radial-gradient(circle_at_88%_0%,#2dd4bf55,transparent_26%),linear-gradient(180deg,#3d1d96_0%,#1f4f96_58%,#163868_100%)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            : "flex h-full min-h-0 w-full flex-col overflow-hidden"
        }
      >
      <div className={`flex min-h-0 flex-1 flex-col overflow-hidden ${tvMode ? "px-4 py-3" : "px-6 py-4"}`}>
        {screen.phase === "finished" ? (
          <Finished scores={screen.scores} />
        ) : screen.phase === "reveal" ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
            {screen.prompt ? (
              <p className={`max-w-5xl shrink-0 text-center font-semibold tracking-tight ${tvMode ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
                {screen.prompt}
              </p>
            ) : null}
            <p className={`max-w-5xl rounded-3xl bg-card px-8 py-6 text-center font-semibold text-accent shadow-lg ${tvMode ? "text-4xl" : "text-5xl sm:text-7xl"}`}>
              {screen.facit}
            </p>
          </div>
        ) : (
          <>
            <p className={`mx-auto max-w-6xl shrink-0 text-center font-semibold tracking-tight ${tvMode ? "text-xl" : "text-3xl sm:text-4xl"}`}>
              {screen.prompt || "Fråga"}
            </p>
            <div className="flex min-h-0 w-full flex-1 items-stretch justify-center py-2">
              {musicQuestion && screen.phase === "question" ? (
                <MusicStage
                  src={screen.audioSrc}
                  startedAt={screen.questionStartedAt}
                  durationSeconds={screen.musicDurationSeconds || 1}
                  nowMs={serverNow}
                  audioReady={audioReady}
                />
              ) : screen.videoSrc ? (
                <div className="flex h-full w-full max-w-6xl items-center justify-center overflow-hidden rounded-3xl bg-card p-3 shadow-lg">
                  <video
                    key={screen.videoSrc}
                    className="max-h-full max-w-full rounded-2xl bg-black"
                    src={screen.videoSrc}
                    autoPlay
                    playsInline
                    controls
                  />
                </div>
              ) : screen.videoId ? (
                <div className="flex h-full w-full max-w-6xl items-center justify-center">
                  <div className="aspect-video h-full max-h-full w-auto max-w-full overflow-hidden rounded-3xl bg-card p-3 shadow-lg">
                    <iframe
                      className="h-full w-full rounded-2xl bg-black"
                      src={`https://www.youtube-nocookie.com/embed/${screen.videoId}?autoplay=1&rel=0&modestbranding=1`}
                      title="Frågevideon"
                      allow="autoplay; encrypted-media; picture-in-picture"
                      referrerPolicy="strict-origin-when-cross-origin"
                    />
                  </div>
                </div>
              ) : imageQuestion ? (
                <ImageStrip
                  srcs={screen.imageSrcs}
                  points={screen.imagePoints}
                  visibleCount={visibleCount}
                  activeIndex={visibleCount - 1}
                  compact={tvMode}
                />
              ) : (
                <p className="max-w-3xl self-center rounded-3xl bg-card px-6 py-5 text-center text-2xl text-ink shadow-lg">
                  Den här frågetypen visas fullt ut i nästa steg.
                </p>
              )}
            </div>
            {imageQuestion && stepRemaining !== null ? (
              <div className={`mx-auto flex w-full max-w-3xl shrink-0 flex-col ${tvMode ? "gap-1" : "gap-2"}`} suppressHydrationWarning>
                <div className={`flex items-baseline justify-between gap-4 font-semibold ${tvMode ? "text-base" : "text-xl sm:text-2xl"}`}>
                  <span>
                    Bild {visibleCount} · {screen.imagePoints[visibleCount - 1] ?? 0} poäng
                  </span>
                  <span className="text-foreground/80">Tid kvar på bilden</span>
                </div>
                <div className={`overflow-hidden rounded-full bg-foreground/20 ${tvMode ? "h-3" : "h-5"}`}>
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-200"
                    style={{ width: `${Math.max(0, Math.min(100, stepProgress * 100))}%` }}
                  />
                </div>
              </div>
            ) : musicQuestion && remaining !== null ? (
              <div className={`mx-auto flex w-full max-w-3xl shrink-0 flex-col ${tvMode ? "gap-1" : "gap-2"}`} suppressHydrationWarning>
                <div className={`flex items-baseline justify-between gap-4 font-semibold ${tvMode ? "text-base" : "text-xl sm:text-2xl"}`}>
                  <span>{screen.musicPoints} poäng</span>
                  <span className="text-foreground/80">Tid kvar att svara</span>
                </div>
                <div className={`overflow-hidden rounded-full bg-foreground/20 ${tvMode ? "h-3" : "h-5"}`}>
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-200"
                    style={{ width: `${Math.max(0, Math.min(100, musicProgress * 100))}%` }}
                  />
                </div>
              </div>
            ) : seconds !== null ? (
              <p className={`shrink-0 text-center font-semibold tabular-nums text-accent ${tvMode ? "text-4xl" : "text-6xl sm:text-7xl"}`} suppressHydrationWarning>
                {seconds}
              </p>
            ) : null}
          </>
        )}
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 border-t border-foreground/20 text-sm text-foreground/80 ${tvMode ? "px-4 py-2" : "px-6 py-3"}`}>
        <span>
          {screen.phase === "finished"
            ? "Slut"
            : `Fråga ${Math.min(screen.questionIndex + 1, screen.questionCount)} av ${screen.questionCount}`}
        </span>
        {error ? (
          <span className="text-danger">{error}</span>
        ) : audioReady ? (
          <span />
        ) : (
          <button type="button" onClick={() => void enableAudio()} className="font-semibold underline">
            Aktivera ljud
          </button>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void (tvMode ? exitTvMode() : enterTvMode())}
            className="rounded-full bg-card px-3 py-2 font-semibold text-ink"
          >
            {tvMode ? "Avsluta TV-läge" : "TV-läge"}
          </button>
          {screen.phase === "reveal" ? (
            <button
              type="button"
              onClick={() => void onNext()}
              className="rounded-full bg-accent px-4 py-2 font-semibold text-accent-ink"
            >
              Nästa fråga
            </button>
          ) : (
            <span className="rounded-xl bg-card px-3 py-1 font-semibold tracking-[0.18em] text-ink">{code}</span>
          )}
        </div>
      </div>
      </div>
      {tvMode && portrait ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/85 px-8 text-center">
          <p className="text-3xl font-semibold">Rotera telefonen</p>
          <p className="max-w-sm text-base leading-7 text-foreground/80">
            Håll telefonen liggande så fyller frågan 16:9 och ser bra ut när du castar till Apple TV.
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
    </div>
  );
}

function fullscreenElement() {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

async function requestNodeFullscreen(node: HTMLElement) {
  const el = node as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  if (el.requestFullscreen) {
    await el.requestFullscreen();
    return;
  }
  if (el.webkitRequestFullscreen) {
    await el.webkitRequestFullscreen();
  }
}

async function exitDocumentFullscreen() {
  const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
  if (!fullscreenElement()) {
    return;
  }
  if (document.exitFullscreen) {
    await document.exitFullscreen();
    return;
  }
  await doc.webkitExitFullscreen?.();
}

function MusicStage({
  src,
  startedAt,
  durationSeconds,
  nowMs,
  audioReady,
}: {
  src: string | null;
  startedAt: string | null;
  durationSeconds: number;
  nowMs: number;
  audioReady: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [blocked, setBlocked] = useState(false);

  function seekToClock(audio: HTMLAudioElement) {
    if (!startedAt) {
      return;
    }
    const elapsed = Math.max(0, (nowMs - new Date(startedAt).getTime()) / 1000);
    if (Number.isFinite(elapsed)) {
      audio.currentTime = Math.min(elapsed, Math.max(durationSeconds - 0.05, 0));
    }
    return elapsed;
  }

  async function playClip() {
    const audio = audioRef.current;
    if (!audio || !src || !startedAt) {
      return;
    }
    const elapsed = seekToClock(audio) ?? 0;
    if (elapsed >= durationSeconds) {
      audio.pause();
      setBlocked(false);
      return;
    }
    audio.muted = false;
    audio.volume = 1;
    try {
      await audio.play();
      setBlocked(false);
    } catch {
      setBlocked(true);
    }
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (!src || !startedAt) {
      audio.pause();
      return;
    }
    audio.muted = false;
    audio.volume = 1;
    const elapsed = Math.max(0, (Date.now() - new Date(startedAt).getTime()) / 1000);
    if (Number.isFinite(elapsed)) {
      audio.currentTime = Math.min(elapsed, Math.max(durationSeconds - 0.05, 0));
    }
    if (elapsed >= durationSeconds) {
      audio.pause();
      return;
    }
    let cancelled = false;
    void audio.play().then(
      () => {
        if (!cancelled) {
          setBlocked(false);
        }
      },
      () => {
        if (!cancelled) {
          setBlocked(true);
        }
      },
    );
    return () => {
      cancelled = true;
      audio.pause();
    };
  }, [audioReady, durationSeconds, src, startedAt]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src || !startedAt || audio.paused) {
      return;
    }
    const elapsed = Math.max(0, (nowMs - new Date(startedAt).getTime()) / 1000);
    if (elapsed >= durationSeconds) {
      audio.pause();
      return;
    }
    if (Math.abs(audio.currentTime - elapsed) > 0.8) {
      audio.currentTime = Math.min(elapsed, Math.max(durationSeconds - 0.05, 0));
    }
  }, [durationSeconds, nowMs, src, startedAt]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 overflow-hidden">
      {src ? <audio ref={audioRef} src={src} preload="auto" playsInline /> : null}
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <div className="flex aspect-square h-[min(100%,16rem)] w-auto max-h-full max-w-full items-center justify-center rounded-full bg-card text-ink shadow-lg">
          <MusicIcon />
        </div>
      </div>
      {blocked ? (
        <button
          type="button"
          onClick={() => void playClip()}
          className="shrink-0 rounded-full bg-accent px-5 py-2 text-lg font-semibold text-accent-ink sm:px-6 sm:py-3 sm:text-2xl"
        >
          Spela ljudet
        </button>
      ) : (
        <p className="shrink-0 text-lg font-semibold text-foreground/80 sm:text-2xl">Lyssna på låten</p>
      )}
    </div>
  );
}

function MusicIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-1/2 w-1/2" aria-hidden="true">
      <path
        fill="currentColor"
        d="M26 10v30.2A10 10 0 1 0 32 50V22.5l18-4.2V36a10 10 0 1 0 6 9.2V8.8L26 10Zm0 40a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm24-4.8a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z"
      />
    </svg>
  );
}

function ImageStrip({
  srcs,
  points,
  visibleCount,
  activeIndex,
  compact = false,
}: {
  srcs: string[];
  points: number[];
  visibleCount: number;
  activeIndex: number;
  compact?: boolean;
}) {
  const visibleSrcs = srcs.slice(0, Math.max(visibleCount, 0));
  const columns = visibleSrcs.length <= 1 ? 1 : 2;
  const rows = Math.max(1, Math.ceil(visibleSrcs.length / columns));

  return (
    <div
      className="grid h-full min-h-0 w-full max-w-6xl gap-3"
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
      }}
    >
      {visibleSrcs.map((src, index) => (
        <figure
          key={`${index}-${src}`}
          className={`flex h-full min-h-0 w-full flex-col gap-1 ${
            index === visibleSrcs.length - 1 && visibleSrcs.length > 1 ? "animate-image-in" : ""
          }`}
        >
          <img
            src={src}
            alt=""
            decoding="async"
            className="h-full min-h-0 w-full flex-1 rounded-3xl object-contain"
          />
          <figcaption
            className={`shrink-0 text-center font-semibold ${compact ? "text-base" : "text-xl sm:text-2xl"} ${
              index === activeIndex ? "text-accent" : "text-foreground"
            }`}
          >
            {points[index] ?? 0} p
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function Finished({ scores }: { scores: { name: string; score: number }[] }) {
  return (
    <div className="flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-4 self-center overflow-hidden">
      <h1 className="shrink-0 text-center text-5xl font-semibold">Slutresultat</h1>
      <ol className={`grid min-h-0 flex-1 gap-2 ${scores.length > 8 ? "grid-cols-2" : "grid-cols-1"}`}>
        {scores.map((row, index) => (
          <li
            key={row.name}
            className="flex items-baseline justify-between rounded-2xl bg-card px-5 py-3 text-3xl text-ink shadow-sm"
          >
            <span>
              {index + 1}. {row.name}
            </span>
            <span className="tabular-nums">{row.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
