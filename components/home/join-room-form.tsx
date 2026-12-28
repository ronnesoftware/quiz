"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { normalizeRoomCode } from "@/lib/game/code";

export function JoinRoomForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      setError("Koden ska vara 4 tecken, utan I, O, 0 och 1.");
      return;
    }
    router.push(`/rum/${normalized}`);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-[1.6rem] border border-white/10 bg-card p-5 text-ink shadow-[0_18px_50px_#00000040]">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-2xl font-semibold">Gå med i rum</h2>
        <p className="text-sm leading-6 text-muted">Skriv koden du fått av den som skapade rummet.</p>
      </div>
      <label className="flex flex-col gap-2 text-sm font-medium">
        Rumskod
        <input
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
            setError(null);
          }}
          maxLength={4}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          className="h-16 rounded-2xl border border-line bg-white px-3 text-center text-3xl font-semibold tracking-[0.35em] text-ink"
        />
      </label>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <button type="submit" className="h-14 rounded-2xl bg-accent text-lg font-semibold text-accent-ink">
        Gå med
      </button>
    </form>
  );
}
