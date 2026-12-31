"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { roomHeaders } from "@/lib/game/client-auth";
import { currentStepNumber, currentStepRemainingMs, deadlineMs } from "@/lib/game/scoring";
import { ScoreBoard } from "@/components/game/score-board";
import { Countdown, TimerBar } from "@/components/game/timer-display";
import type { PlayState } from "@/lib/game/types";

export function PlayerRound({ code, initial }: { code: string; initial: PlayState }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<number | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [clock, setClock] = useState(() => ({
    server: new Date(initial.serverNow).getTime(),
    client: Date.now(),
  }));
  const syncedFor = useRef<string | null>(null);
  const questionIndexRef = useRef(initial.questionIndex);
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/rooms/${code}/play`, { headers: roomHeaders(code) });
    if (!response.ok) {
      return;
    }
    const body = (await response.json()) as PlayState;
    if (body.questionIndex !== questionIndexRef.current) {
      questionIndexRef.current = body.questionIndex;
      setDraft("");
      setError(null);
      setPendingChoice(null);
      setPendingText(null);
    } else if (body.hasAnswered) {
      setPendingChoice(null);
      setPendingText(null);
    }
    setClock({ server: new Date(body.serverNow).getTime(), client: Date.now() });
    setState((current) => {
      const keepStartedAt =
        current.phase === "question" &&
        body.phase === "question" &&
        body.questionIndex === current.questionIndex &&
        Boolean(current.questionStartedAt) &&
        !body.questionStartedAt;
      const next = keepStartedAt ? { ...body, questionStartedAt: current.questionStartedAt } : body;
      if (
        next.questionIndex === current.questionIndex &&
        current.hasAnswered &&
        !next.hasAnswered &&
        next.phase === "question"
      ) {
        return {
          ...next,
          hasAnswered: true,
          yourChoice: current.yourChoice,
          yourText: current.yourText,
        };
      }
      return next;
    });
  }, [code]);

  useEffect(() => {
    if (state.phase === "lobby") {
      router.replace(`/rum/${code}`);
    }
  }, [code, router, state.phase]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    let remove = () => {};
    void import("@/lib/supabase/browser").then(({ getBrowserSupabase }) => {
      if (!active) {
        return;
      }
      const channel = getBrowserSupabase()
        .channel(`spel-${code}`)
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
    state.phase === "question" && state.questionStartedAt && state.stepSeconds
      ? Math.max(
          0,
          deadlineMs(state.questionStartedAt, state.stepSeconds, state.stepCount || 1) -
            (clock.server + (now - clock.client)),
        )
      : state.phase === "question" && !state.questionStartedAt && state.stepSeconds && (state.musicQuestion || state.videoQuestion)
        ? state.stepSeconds * (state.stepCount || 1) * 1000
        : null;

  useEffect(() => {
    if (state.phase !== "question" || remaining === null || remaining > 0) {
      return;
    }
    const key = `${state.questionIndex}:${state.questionStartedAt}`;
    if (syncedFor.current === key) {
      return;
    }
    syncedFor.current = key;
    void fetch(`/api/rooms/${code}/sync`, { method: "POST" }).then(() => load());
  }, [code, load, remaining, state.phase, state.questionIndex, state.questionStartedAt]);

  useEffect(() => {
    if (state.phase !== "question" || state.questionStartedAt) {
      return;
    }
    const id = window.setInterval(() => {
      void fetch(`/api/rooms/${code}/sync`, { method: "POST" }).then(() => load());
    }, 500);
    return () => window.clearInterval(id);
  }, [code, load, state.phase, state.questionStartedAt]);

  function unlockPending() {
    setPendingChoice(null);
    setPendingText(null);
  }

  async function choose(choice: number) {
    if (submittingRef.current || state.hasAnswered || pendingChoice !== null || pendingText !== null) {
      return;
    }
    submittingRef.current = true;
    setPendingChoice(choice);
    setSending(true);
    setError(null);
    try {
      const headers = roomHeaders(code);
      headers.set("content-type", "application/json");
      const response = await fetch(`/api/rooms/${code}/answer`, {
        method: "POST",
        headers,
        body: JSON.stringify({ choice }),
      });
      const body = (await response.json()) as { accepted?: boolean; error?: string; reason?: string };
      if (!response.ok) {
        unlockPending();
        setError(body.error ?? "Kunde inte skicka svaret.");
        return;
      }
      if (body.accepted === false && body.reason === "closed") {
        unlockPending();
        setError("Tiden är ute.");
        return;
      }
      void load();
    } catch {
      unlockPending();
      setError("Kunde inte nå servern.");
    } finally {
      submittingRef.current = false;
      setSending(false);
    }
  }

  async function sendText(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (submittingRef.current || state.hasAnswered || pendingChoice !== null || pendingText !== null || text.length === 0) {
      return;
    }
    submittingRef.current = true;
    setPendingText(text);
    setSending(true);
    setError(null);
    try {
      const headers = roomHeaders(code);
      headers.set("content-type", "application/json");
      const response = await fetch(`/api/rooms/${code}/answer`, {
        method: "POST",
        headers,
        body: JSON.stringify({ text }),
      });
      const body = (await response.json()) as { accepted?: boolean; error?: string; reason?: string };
      if (!response.ok) {
        unlockPending();
        setError(body.error ?? "Kunde inte skicka svaret.");
        return;
      }
      if (body.accepted === false && body.reason === "closed") {
        unlockPending();
        setError("Tiden är ute.");
        return;
      }
      void load();
    } catch {
      unlockPending();
      setError("Kunde inte nå servern.");
    } finally {
      submittingRef.current = false;
      setSending(false);
    }
  }

  if (!state.you) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Välj namn först</h1>
        <Link href={`/rum/${code}`} className="text-sm font-semibold underline">
          Till rummet
        </Link>
      </div>
    );
  }

  if (state.phase === "finished") {
    return <ScoreBoard scores={state.scores} title="Slutresultat" compact celebrate />;
  }

  if (state.input?.kind === "wait") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Titta på TV:n</h1>
        <p className="text-base text-foreground/80">Frågan går inte att svara på just nu.</p>
      </div>
    );
  }

  const answered = state.hasAnswered || pendingChoice !== null || pendingText !== null;
  const waitingForStart = state.phase === "question" && !state.questionStartedAt;
  const locked = waitingForStart || state.phase === "reveal" || answered || remaining === 0;
  const shownChoice = pendingChoice ?? state.yourChoice;
  const shownText = pendingText ?? state.yourText;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold tracking-wide text-foreground/70">
          Fråga {state.questionIndex + 1} av {state.questionCount}
        </p>
        {remaining !== null && !state.imageQuestion && !state.musicQuestion && !state.videoQuestion ? (
          <Countdown remainingMs={remaining} className="text-2xl" />
        ) : null}
      </div>
      {state.phase === "question" && remaining !== null && state.imageQuestion && state.questionStartedAt && state.stepSeconds ? (
        <ImageTimer
          startedAt={state.questionStartedAt}
          stepSeconds={state.stepSeconds}
          stepCount={state.stepCount}
          imagePoints={state.imagePoints}
          nowMs={clock.server + (now - clock.client)}
        />
      ) : null}
      {state.phase === "question" && remaining !== null && state.musicQuestion && state.stepSeconds ? (
        <MusicTimer
          remainingMs={remaining}
          durationSeconds={state.stepSeconds}
          audioSeconds={state.musicDurationSeconds}
          startedAt={state.questionStartedAt}
          nowMs={clock.server + (now - clock.client)}
          points={state.musicPoints}
        />
      ) : null}
      {state.phase === "question" && remaining !== null && state.videoQuestion && state.stepSeconds ? (
        <VideoTimer remainingMs={remaining} durationSeconds={state.stepSeconds} points={state.videoPoints} />
      ) : null}
      {waitingForStart ? (
        <p className="text-center text-base font-semibold text-foreground/80">Frågan startar när ljudet eller videon är igång.</p>
      ) : null}
      {state.phase === "reveal" ? <AnswerResult correct={state.yourCorrect} points={state.yourPoints} answered={state.hasAnswered} /> : null}
      {state.input?.kind === "choice" ? (
        <div className="flex flex-col gap-3">
          {state.input.options.map((option, index) => {
            const selected = shownChoice === index;
            return (
              <button
                key={`${index}-${option}`}
                type="button"
                disabled={locked || sending}
                onClick={() => void choose(index)}
                className={`min-h-16 rounded-2xl border px-4 text-left text-xl font-semibold shadow-sm ${
                  selected ? "border-accent bg-accent text-accent-ink" : "border-line bg-card text-ink"
                } disabled:opacity-60`}
              >
                {option}
              </button>
            );
          })}
        </div>
      ) : null}
      {state.input?.kind === "text" ? (
        <form onSubmit={(event) => void sendText(event)} className="flex flex-col gap-3">
          <label className="flex flex-col gap-2 text-sm font-medium">
            Ditt svar
            <input
              value={answered ? (shownText ?? "") : draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={80}
              disabled={locked || sending}
              autoComplete="off"
              className="h-14 rounded-2xl border border-line bg-card px-4 text-xl text-ink shadow-sm"
            />
          </label>
          {answered || state.phase === "reveal" ? null : (
            <button
              type="submit"
              disabled={sending || waitingForStart || remaining === 0 || draft.trim().length === 0}
              className="h-14 rounded-2xl bg-accent text-xl font-semibold text-accent-ink disabled:opacity-50"
            >
              Svara
            </button>
          )}
        </form>
      ) : null}
      {state.phase === "question" && answered ? <p className="text-base">Svaret är låst.</p> : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

function AnswerResult({
  correct,
  points,
  answered,
}: {
  correct: boolean | null;
  points: number | null;
  answered: boolean;
}) {
  const ok = Boolean(correct);
  const missed = !answered;
  return (
    <div
      className={`rounded-3xl px-5 py-6 text-center shadow-lg ${
        ok
          ? "animate-result-ok bg-success text-success-ink"
          : missed
            ? "animate-result-bad bg-card text-ink"
            : "animate-result-bad bg-danger text-danger-ink"
      }`}
    >
      <p className="font-display text-4xl font-semibold">{ok ? "Rätt!" : answered ? "Fel" : "Inget svar"}</p>
      <p className="mt-1 text-lg font-semibold">{ok ? `${points ?? 0} poäng` : "0 poäng"}</p>
    </div>
  );
}

function VideoTimer({
  remainingMs,
  durationSeconds,
  points,
}: {
  remainingMs: number;
  durationSeconds: number;
  points: number;
}) {
  const progress = remainingMs / (durationSeconds * 1000);
  return (
    <div className="flex flex-col gap-2" suppressHydrationWarning>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">Tid att svara</p>
        <p className="text-lg font-semibold text-accent">{points} poäng</p>
      </div>
      <TimerBar progress={progress} remainingMs={remainingMs} className="h-4" />
    </div>
  );
}

function MusicTimer({
  remainingMs,
  durationSeconds,
  audioSeconds,
  startedAt,
  nowMs,
  points,
}: {
  remainingMs: number;
  durationSeconds: number;
  audioSeconds: number;
  startedAt: string | null;
  nowMs: number;
  points: number;
}) {
  const progress = remainingMs / (durationSeconds * 1000);
  const elapsedSeconds = startedAt ? Math.max(0, (nowMs - new Date(startedAt).getTime()) / 1000) : 0;
  const audioPlaying = Boolean(startedAt) && elapsedSeconds < audioSeconds;
  return (
    <div className="flex flex-col gap-2" suppressHydrationWarning>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{audioPlaying ? "Musiken spelas" : "Tid att svara"}</p>
        <p className="text-lg font-semibold text-accent">{points} poäng</p>
      </div>
      <TimerBar progress={progress} remainingMs={remainingMs} className="h-4" />
    </div>
  );
}

function ImageTimer({
  startedAt,
  stepSeconds,
  stepCount,
  imagePoints,
  nowMs,
}: {
  startedAt: string;
  stepSeconds: number;
  stepCount: number;
  imagePoints: number[];
  nowMs: number;
}) {
  const step = currentStepNumber(startedAt, stepSeconds, stepCount, nowMs);
  const remaining = currentStepRemainingMs(startedAt, stepSeconds, stepCount, nowMs);
  const progress = remaining / (stepSeconds * 1000);
  const currentPoints = imagePoints[step - 1] ?? 0;

  return (
    <div className="flex flex-col gap-2" suppressHydrationWarning>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">
          Bild {step} av {stepCount}
        </p>
        <p className="text-lg font-semibold text-accent">{currentPoints} poäng</p>
      </div>
      <TimerBar progress={progress} remainingMs={remaining} className="h-4" />
      <div className="flex flex-wrap gap-2">
        {imagePoints.map((points, index) => (
          <span
            key={`${index}-${points}`}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              index === step - 1 ? "bg-accent text-accent-ink" : "bg-card text-ink"
            }`}
          >
            Bild {index + 1}: {points} p
          </span>
        ))}
      </div>
    </div>
  );
}
