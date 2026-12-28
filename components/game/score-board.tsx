import { WinnerConfetti } from "@/components/game/winner-confetti";

export function ScoreBoard({
  scores,
  title,
  compact = false,
  celebrate = false,
}: {
  scores: { name: string; score: number }[];
  title: string;
  compact?: boolean;
  celebrate?: boolean;
}) {
  const winningScore = scores[0]?.score;
  const showCelebration = celebrate && scores.length > 0;

  return (
    <div className="relative flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-4 self-center overflow-hidden">
      {showCelebration ? <WinnerConfetti /> : null}
      <h1 className={`font-display shrink-0 text-center font-semibold tracking-tight ${compact ? "text-3xl" : "text-5xl"}`}>
        {title}
      </h1>
      <ol className={`grid min-h-0 flex-1 content-start gap-2 overflow-hidden ${scores.length > 8 ? "grid-cols-2" : "grid-cols-1"}`}>
        {scores.map((row, index) => {
          const winner = showCelebration && row.score === winningScore;
          return (
            <li
              key={row.name}
              className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-ink shadow-sm ${
                index === 0
                  ? "bg-accent text-accent-ink"
                  : index === 1
                    ? "bg-[#ece4d4]"
                    : index === 2
                      ? "bg-[#e7d3c0]"
                      : "bg-card"
              } ${winner ? "animate-winner" : ""} ${compact ? "text-xl" : "text-3xl"}`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-semibold ${
                  index === 0 ? "bg-ink text-accent" : "bg-ink/10 text-ink"
                }`}
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{row.name}</span>
              <span className="tabular-nums font-semibold">{row.score}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
