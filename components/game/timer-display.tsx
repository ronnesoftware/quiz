import { isTimerUrgent } from "@/lib/game/scoring";

export function Countdown({
  remainingMs,
  className = "",
  accent = false,
}: {
  remainingMs: number;
  className?: string;
  accent?: boolean;
}) {
  const urgent = isTimerUrgent(remainingMs);
  return (
    <p
      className={`font-semibold tabular-nums ${
        urgent ? "animate-timer-urgent text-danger" : accent ? "text-accent" : ""
      } ${className}`}
      suppressHydrationWarning
    >
      {Math.ceil(remainingMs / 1000)}
    </p>
  );
}

export function TimerBar({
  progress,
  remainingMs,
  className = "",
}: {
  progress: number;
  remainingMs: number;
  className?: string;
}) {
  const urgent = isTimerUrgent(remainingMs);
  return (
    <div
      className={`overflow-hidden rounded-full ${urgent ? "bg-danger/35" : "bg-foreground/20"} ${className}`}
      suppressHydrationWarning
    >
      <div
        className={`h-full rounded-full transition-[width] duration-200 ${
          urgent ? "animate-timer-bar bg-danger" : "bg-accent"
        }`}
        style={{ width: `${Math.max(0, Math.min(100, progress * 100))}%` }}
      />
    </div>
  );
}
