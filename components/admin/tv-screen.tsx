"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ScoreBoard } from "@/components/game/score-board";
import { Countdown, TimerBar } from "@/components/game/timer-display";
import { JoinQr } from "@/components/lobby/join-qr";
import { useTvMode } from "@/components/tv/use-tv-mode";
import { roomHeaders } from "@/lib/game/client-auth";
import { currentStepNumber, currentStepRemainingMs, deadlineMs, leaderboardReady } from "@/lib/game/scoring";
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
  const readyFor = useRef<string | null>(null);
  const screenRef = useRef(screen);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const clockRef = useRef(clock);
  const [audioReady, setAudioReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [mediaBlocked, setMediaBlocked] = useState(false);
  const [playStartedAt, setPlayStartedAt] = useState<string | null>(null);
  const { tvMode, portrait, rootRef, enterTvMode, exitTvMode } = useTvMode();

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    clockRef.current = clock;
  }, [clock]);

  const hostedVideoSrc = screen.videoSrc || screen.preloadVideoSrc;
  const hostedAudioSrc = screen.audioSrc || screen.preloadAudioSrc;
  const showHostedVideo = screen.phase === "question" && Boolean(screen.videoSrc);
  const videoQuestion = Boolean(screen.videoSrc || screen.videoId);
  const clockStartedAt = screen.questionStartedAt ?? playStartedAt;
  const waitingForMedia =
    screen.phase === "question" &&
    !clockStartedAt &&
    Boolean(screen.videoSrc || screen.audioSrc || screen.videoId);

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

  function primeMedia() {
    void enableAudio();
    const current = screenRef.current;
    if (current.phase === "question" && current.questionStartedAt) {
      return;
    }
    const video = videoRef.current;
    if (video?.getAttribute("src") && video.paused) {
      video.muted = true;
      void video
        .play()
        .then(() => {
          if (video.muted) {
            video.pause();
            video.currentTime = 0;
          }
        })
        .catch(() => {});
    }
    const audio = audioRef.current;
    if (audio?.getAttribute("src") && audio.paused) {
      audio.muted = true;
      void audio
        .play()
        .then(() => {
          if (audio.muted) {
            audio.pause();
            audio.currentTime = 0;
          }
        })
        .catch(() => {});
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
      const samePhase = current.phase === body.phase;
      const startedFromLobby = current.phase === "lobby" && body.phase === "question" && body.questionIndex === 0;
      const startedNext =
        current.phase === "reveal" && body.phase === "question" && body.questionIndex === current.questionIndex + 1;
      const keepStartedAt =
        current.phase === "question" &&
        body.phase === "question" &&
        sameQuestion &&
        Boolean(current.questionStartedAt) &&
        !body.questionStartedAt;
      return {
        ...body,
        questionStartedAt: keepStartedAt ? current.questionStartedAt : body.questionStartedAt,
        imageSrcs:
          sameQuestion && current.imageSrcs.length === body.imageSrcs.length && current.imageSrcs.length > 0
            ? current.imageSrcs
            : body.imageSrcs,
        audioSrc: keepMediaSrc(current.audioSrc, current.preloadAudioSrc, body.audioSrc, sameQuestion, startedFromLobby || startedNext),
        videoSrc: keepMediaSrc(current.videoSrc, current.preloadVideoSrc, body.videoSrc, sameQuestion, startedFromLobby || startedNext),
        preloadAudioSrc:
          samePhase && sameQuestion && current.preloadAudioSrc && body.preloadAudioSrc
            ? current.preloadAudioSrc
            : body.preloadAudioSrc,
        preloadVideoSrc:
          samePhase && sameQuestion && current.preloadVideoSrc && body.preloadVideoSrc
            ? current.preloadVideoSrc
            : body.preloadVideoSrc,
      };
    });
    setError(null);
    if (body.phase !== "question" || body.questionIndex !== screenRef.current.questionIndex) {
      setPlayStartedAt(null);
    }
  }, [code]);

  const reportMediaReady = useCallback(async () => {
    const current = screenRef.current;
    if (current.phase !== "question") {
      return;
    }
    const key = `${current.questionIndex}`;
    if (readyFor.current === key) {
      return;
    }
    readyFor.current = key;
    const currentClock = clockRef.current;
    setPlayStartedAt(new Date(currentClock.server + (Date.now() - currentClock.client)).toISOString());
    const response = await fetch(`/api/rooms/${code}/media-ready`, {
      method: "POST",
      headers: roomHeaders(code),
    });
    if (!response.ok) {
      readyFor.current = null;
      setPlayStartedAt(null);
      return;
    }
    await load();
  }, [code, load]);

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
    const video = videoRef.current;
    if (video && hostedVideoSrc && video.getAttribute("src") !== hostedVideoSrc) {
      video.src = hostedVideoSrc;
      video.load();
    }
    const audio = audioRef.current;
    if (audio && hostedAudioSrc && audio.getAttribute("src") !== hostedAudioSrc) {
      audio.src = hostedAudioSrc;
      audio.load();
    }
  }, [hostedAudioSrc, hostedVideoSrc]);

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
        .on("postgres_changes", { event: "*", schema: "public", table: "players" }, () => {
          void load();
        })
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
    screen.phase === "question" && clockStartedAt && screen.stepSeconds
      ? Math.max(
          0,
          deadlineMs(clockStartedAt, screen.stepSeconds, screen.stepCount || 1) -
            (clock.server + (now - clock.client)),
        )
      : screen.phase === "question" && waitingForMedia && screen.stepSeconds
        ? screen.stepSeconds * (screen.stepCount || 1) * 1000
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

  useEffect(() => {
    if (screen.phase !== "question" || screen.questionStartedAt) {
      return;
    }
    const id = window.setInterval(() => {
      void fetch(`/api/rooms/${code}/sync`, { method: "POST" }).then(() => load());
    }, 500);
    return () => window.clearInterval(id);
  }, [code, load, screen.phase, screen.questionStartedAt]);

  useEffect(() => {
    if (screen.phase !== "question") {
      videoRef.current?.pause();
      audioRef.current?.pause();
      return;
    }
    if (screen.videoId) {
      return;
    }
    const needsVideo = Boolean(screen.videoSrc);
    const needsAudio = Boolean(screen.audioSrc);
    if (!needsVideo && !needsAudio) {
      return;
    }
    let cancelled = false;
    async function startPlayback() {
      try {
        if (needsVideo) {
          const video = videoRef.current;
          if (!video) {
            throw new Error("video");
          }
          await waitForMedia(video);
          if (cancelled) {
            return;
          }
          if (video.currentTime > 0.25) {
            video.currentTime = 0;
          }
          video.muted = false;
          video.volume = 1;
          const playing = waitForPlaying(video);
          await video.play();
          await playing;
        }
        if (needsAudio) {
          const audio = audioRef.current;
          if (!audio) {
            throw new Error("audio");
          }
          await waitForMedia(audio);
          if (cancelled) {
            return;
          }
          if (audio.currentTime > 0.25) {
            audio.currentTime = 0;
          }
          audio.muted = false;
          audio.volume = 1;
          const playing = waitForPlaying(audio);
          await audio.play();
          await playing;
        }
        if (!cancelled) {
          setMediaBlocked(false);
          await reportMediaReady();
        }
      } catch {
        if (!cancelled) {
          setMediaBlocked(true);
        }
      }
    }
    void startPlayback();
    return () => {
      cancelled = true;
    };
  }, [reportMediaReady, screen.audioSrc, screen.phase, screen.questionIndex, screen.videoId, screen.videoSrc]);

  const serverNow = clock.server + (now - clock.client);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !screen.videoSrc || !clockStartedAt || video.paused) {
      return;
    }
    const elapsed = Math.max(0, (serverNow - new Date(clockStartedAt).getTime()) / 1000);
    if (Number.isFinite(video.duration) && video.currentTime >= video.duration - 0.05) {
      video.pause();
      return;
    }
    if (elapsed - video.currentTime > 0.8) {
      const duration = Number.isFinite(video.duration) ? video.duration : elapsed;
      video.currentTime = Math.min(elapsed, Math.max(duration - 0.05, 0));
    }
  }, [clockStartedAt, screen.videoSrc, serverNow]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !screen.audioSrc || !clockStartedAt || audio.paused) {
      return;
    }
    const durationSeconds = screen.musicDurationSeconds || 1;
    const elapsed = Math.max(0, (serverNow - new Date(clockStartedAt).getTime()) / 1000);
    if (audio.currentTime >= durationSeconds - 0.05) {
      audio.pause();
      return;
    }
    if (elapsed - audio.currentTime > 0.8) {
      audio.currentTime = Math.min(elapsed, Math.max(durationSeconds - 0.05, 0));
    }
  }, [clockStartedAt, screen.audioSrc, screen.musicDurationSeconds, serverNow]);

  async function playBlockedMedia() {
    try {
      if (screen.videoSrc && videoRef.current) {
        videoRef.current.muted = false;
        videoRef.current.volume = 1;
        await videoRef.current.play();
      }
      if (screen.audioSrc && audioRef.current) {
        audioRef.current.muted = false;
        audioRef.current.volume = 1;
        await audioRef.current.play();
      }
      setMediaBlocked(false);
      await reportMediaReady();
    } catch {
      setMediaBlocked(true);
    }
  }

  async function onNext() {
    primeMedia();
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

  async function onStart() {
    primeMedia();
    setStarting(true);
    setError(null);
    try {
      const response = await fetch(`/api/rooms/${code}/start`, {
        method: "POST",
        headers: roomHeaders(code),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Kunde inte starta spelet.");
        return;
      }
      await load();
    } catch {
      setError("Kunde inte nå servern.");
    } finally {
      setStarting(false);
    }
  }

  const showLeaderboard = screen.phase === "reveal" && leaderboardReady(screen.revealStartedAt, serverNow);
  const imageQuestion = screen.imageSrcs.length > 0;
  const musicQuestion = screen.musicQuestion;
  const musicProgress =
    musicQuestion && remaining !== null && screen.stepSeconds
      ? remaining / (screen.stepSeconds * 1000)
      : 0;
  const videoProgress =
    videoQuestion && remaining !== null && screen.stepSeconds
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
  const mediaQuestion = videoQuestion || (musicQuestion && screen.phase === "question");
  const showMediaBlocked = mediaBlocked && screen.phase === "question" && !clockStartedAt;

  return (
    <div
      ref={rootRef}
      onPointerDown={() => primeMedia()}
      className={`fixed inset-0 z-10 overflow-hidden text-foreground ${
        tvMode
          ? "flex items-center justify-center bg-black"
          : "stage-bg flex flex-col"
      }`}
    >
      <div
        className={
          tvMode
            ? "stage-bg relative flex h-[min(100dvh,calc(100vw*9/16))] w-[min(100vw,calc(100dvh*16/9))] flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            : "flex h-full min-h-0 w-full flex-col overflow-hidden"
        }
      >
      <div
        className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${
          mediaQuestion && screen.phase === "question" && videoQuestion ? "" : tvMode ? "px-4 py-3" : "px-6 py-4"
        }`}
      >
        <video
          ref={videoRef}
          className={
            showHostedVideo
              ? "hosted-video absolute inset-0 z-0 h-full w-full object-cover"
              : "pointer-events-none absolute h-px w-px opacity-0"
          }
          playsInline
          preload="auto"
          controls={false}
          disablePictureInPicture
          disableRemotePlayback
          controlsList="nodownload nofullscreen noremoteplayback"
          onContextMenu={(event) => event.preventDefault()}
        />
        <audio ref={audioRef} preload="auto" playsInline className="hidden" />
        {screen.phase === "lobby" ? (
          <LobbyStage code={code} quizTitle={screen.quizTitle} players={screen.players} tvMode={tvMode} />
        ) : screen.phase === "finished" ? (
          <ScoreBoard scores={screen.scores} title="Slutresultat" compact={tvMode} celebrate />
        ) : screen.phase === "reveal" && showLeaderboard ? (
          <ScoreBoard scores={screen.scores} title="Ställningen" compact={tvMode} />
        ) : screen.phase === "reveal" ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6">
            {screen.prompt ? (
              <p className={`font-display max-w-5xl shrink-0 text-center font-semibold tracking-tight ${tvMode ? "text-2xl" : "text-3xl sm:text-4xl"}`}>
                {screen.prompt}
              </p>
            ) : null}
            <p className={`max-w-5xl rounded-[1.6rem] border border-white/10 bg-card px-8 py-6 text-center font-semibold text-ink shadow-[0_18px_50px_#00000040] ${tvMode ? "text-4xl" : "text-5xl sm:text-7xl"}`}>
              {screen.facit}
            </p>
          </div>
        ) : videoQuestion ? (
          <div className="relative z-10 min-h-0 flex-1 overflow-hidden">
            {screen.videoId ? (
              <iframe
                className="absolute inset-0 h-full w-full bg-black"
                src={`https://www.youtube-nocookie.com/embed/${screen.videoId}?autoplay=1&rel=0&modestbranding=1`}
                title="Frågevideon"
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                onLoad={() => {
                  void reportMediaReady();
                }}
              />
            ) : null}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-4 pb-12 pt-4">
              <p className={`font-display mx-auto max-w-6xl text-center font-semibold tracking-tight text-foreground drop-shadow ${tvMode ? "text-xl" : "text-3xl sm:text-4xl"}`}>
                {screen.prompt || "Fråga"}
              </p>
            </div>
            {waitingForMedia ? (
              <p className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/70 px-5 py-2 text-lg font-semibold text-foreground">
                {showMediaBlocked ? "" : "Startar videon…"}
              </p>
            ) : null}
            {showMediaBlocked && screen.videoSrc ? (
              <button
                type="button"
                onClick={() => void playBlockedMedia()}
                className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent px-5 py-2 text-lg font-semibold text-accent-ink sm:px-6 sm:py-3 sm:text-2xl"
              >
                Spela videon
              </button>
            ) : null}
            {remaining !== null ? (
              <div
                className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-4 pb-4 pt-12 ${tvMode ? "gap-1" : "gap-2"}`}
                suppressHydrationWarning
              >
                <div className={`mx-auto flex w-full max-w-3xl flex-col ${tvMode ? "gap-1" : "gap-2"}`}>
                  <div className={`flex items-baseline justify-between gap-4 font-semibold text-foreground ${tvMode ? "text-base" : "text-xl sm:text-2xl"}`}>
                    <span>{screen.videoPoints} poäng</span>
                    <span className="text-foreground/80">Tid kvar att svara</span>
                  </div>
                  <TimerBar
                    progress={videoProgress}
                    remainingMs={remaining}
                    className={tvMode ? "h-3" : "h-5"}
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <p className={`font-display mx-auto max-w-6xl shrink-0 text-center font-semibold tracking-tight ${tvMode ? "text-xl" : "text-3xl sm:text-4xl"}`}>
              {screen.prompt || "Fråga"}
            </p>
            <div className="flex min-h-0 w-full flex-1 items-stretch justify-center py-2">
              {musicQuestion && screen.phase === "question" ? (
                <MusicStage
                  waiting={waitingForMedia}
                  blocked={showMediaBlocked}
                  onPlay={() => void playBlockedMedia()}
                />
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
                <TimerBar
                  progress={stepProgress}
                  remainingMs={stepRemaining}
                  className={tvMode ? "h-3" : "h-5"}
                />
              </div>
            ) : musicQuestion && remaining !== null ? (
              <div className={`mx-auto flex w-full max-w-3xl shrink-0 flex-col ${tvMode ? "gap-1" : "gap-2"}`} suppressHydrationWarning>
                <div className={`flex items-baseline justify-between gap-4 font-semibold ${tvMode ? "text-base" : "text-xl sm:text-2xl"}`}>
                  <span>{screen.musicPoints} poäng</span>
                  <span className="text-foreground/80">Tid kvar att svara</span>
                </div>
                <TimerBar
                  progress={musicProgress}
                  remainingMs={remaining}
                  className={tvMode ? "h-3" : "h-5"}
                />
              </div>
            ) : remaining !== null ? (
              <Countdown
                remainingMs={remaining}
                accent
                className={`shrink-0 text-center ${tvMode ? "text-4xl" : "text-6xl sm:text-7xl"}`}
              />
            ) : musicQuestion && waitingForMedia ? (
              <p className="shrink-0 text-center text-lg font-semibold text-foreground/80">Startar ljudet…</p>
            ) : null}
          </>
        )}
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 border-t border-foreground/20 text-sm text-foreground/80 ${tvMode ? "px-4 py-2" : "px-6 py-3"}`}>
        <span>
          {screen.phase === "lobby"
            ? "Lobby"
            : screen.phase === "finished"
              ? "Slut"
              : `Fråga ${Math.min(screen.questionIndex + 1, screen.questionCount)} av ${screen.questionCount}`}
        </span>
        {error ? (
          <span className="text-danger">{error}</span>
        ) : screen.phase === "lobby" ? (
          <span className="text-foreground/70">Sätt på TV-läget innan du startar</span>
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
          {screen.phase === "lobby" ? (
            <>
              <a
                href={`/rum/${code}`}
                className="rounded-full bg-card px-3 py-2 font-semibold text-ink"
              >
                Till lobbyn
              </a>
              <button
                type="button"
                disabled={starting || screen.questionCount === 0}
                onClick={() => void onStart()}
                className="rounded-full bg-accent px-4 py-2 font-semibold text-accent-ink disabled:opacity-40"
              >
                {starting ? "Startar…" : "Starta spelet"}
              </button>
            </>
          ) : screen.phase === "reveal" && showLeaderboard ? (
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

function keepMediaSrc(
  currentSrc: string | null,
  preloadSrc: string | null,
  nextSrc: string | null,
  sameQuestion: boolean,
  reusePreload: boolean,
) {
  if (!nextSrc) {
    return nextSrc;
  }
  if (sameQuestion && currentSrc) {
    return currentSrc;
  }
  if (reusePreload && preloadSrc) {
    return preloadSrc;
  }
  return nextSrc;
}

function waitForPlaying(media: HTMLMediaElement) {
  if (!media.paused && media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error("media"));
    };
    const cleanup = () => {
      media.removeEventListener("playing", finish);
      media.removeEventListener("error", fail);
    };
    media.addEventListener("playing", finish);
    media.addEventListener("error", fail);
  });
}

function waitForMedia(media: HTMLMediaElement) {
  if (media.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error("media"));
    };
    const cleanup = () => {
      media.removeEventListener("canplay", finish);
      media.removeEventListener("loadeddata", finish);
      media.removeEventListener("error", fail);
    };
    media.addEventListener("canplay", finish);
    media.addEventListener("loadeddata", finish);
    media.addEventListener("error", fail);
  });
}

function LobbyStage({
  code,
  quizTitle,
  players,
  tvMode,
}: {
  code: string;
  quizTitle: string;
  players: { id: string; name: string }[];
  tvMode: boolean;
}) {
  return (
    <div className={`flex min-h-0 flex-1 gap-4 overflow-hidden ${tvMode ? "flex-row items-center" : "flex-col sm:flex-row sm:items-center"}`}>
      <div className="flex shrink-0 flex-col items-center justify-center gap-3">
        <p className="text-sm font-semibold tracking-[0.2em] text-accent uppercase">{quizTitle}</p>
        <h1 className={`font-display text-center font-semibold tracking-tight ${tvMode ? "text-3xl" : "text-4xl"}`}>Scanna för att gå med</h1>
        <JoinQr code={code} large={tvMode} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden rounded-[1.6rem] border border-white/10 bg-card p-4 text-ink shadow-[0_18px_50px_#00000040]">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">Med i rummet</h2>
          <p className="text-sm font-semibold text-muted">{players.length} spelare</p>
        </div>
        {players.length === 0 ? (
          <p className="rounded-2xl border border-line bg-white px-4 py-8 text-center text-lg text-muted">
            Ingen har gått med än.
          </p>
        ) : (
          <ul className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-hidden sm:grid-cols-2">
            {players.map((player) => (
              <li key={player.id} className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-xl font-semibold">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm text-accent">
                  {player.name.slice(0, 1).toUpperCase()}
                </span>
                {player.name}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function MusicStage({
  waiting,
  blocked,
  onPlay,
}: {
  waiting: boolean;
  blocked: boolean;
  onPlay: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 overflow-hidden">
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <div className="flex aspect-square h-[min(100%,16rem)] w-auto max-h-full max-w-full flex-col items-center justify-center gap-4 rounded-full border border-white/10 bg-card text-ink shadow-[0_18px_50px_#00000040]">
          <MusicIcon />
          <div className="music-eq flex items-end gap-1.5 text-accent" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>
      {blocked ? (
        <button
          type="button"
          onClick={onPlay}
          className="shrink-0 rounded-full bg-accent px-5 py-2 text-lg font-semibold text-accent-ink sm:px-6 sm:py-3 sm:text-2xl"
        >
          Spela ljudet
        </button>
      ) : (
        <p className="shrink-0 text-lg font-semibold text-foreground/80 sm:text-2xl">
          {waiting ? "Startar ljudet…" : "Lyssna på låten"}
        </p>
      )}
    </div>
  );
}

function MusicIcon() {
  return (
    <svg viewBox="0 0 64 64" className="h-[38%] w-[38%]" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M26 44.5V16.8L50 12v27.2"
      />
      <circle cx="20.5" cy="45.5" r="6.2" fill="currentColor" />
      <circle cx="44.5" cy="40.2" r="6.2" fill="currentColor" />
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
