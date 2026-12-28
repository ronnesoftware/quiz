"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminStorageKey } from "@/lib/game/storage";

type QuizOption = {
  id: string;
  title: string;
};

export function CreateRoomForm({ quizzes }: { quizzes: QuizOption[] }) {
  const router = useRouter();
  const [quizId, setQuizId] = useState(quizzes[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(quizId ? { quizId } : {}),
      });
      const body = (await response.json()) as { code?: string; adminToken?: string; error?: string };

      if (!response.ok || !body.code || !body.adminToken) {
        setError(body.error ?? "Kunde inte skapa rummet.");
        return;
      }

      localStorage.setItem(adminStorageKey(body.code), body.adminToken);
      router.push(`/rum/${body.code}`);
    } catch {
      setError("Kunde inte nå servern.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-[1.6rem] border border-white/10 bg-card p-5 text-ink shadow-[0_18px_50px_#00000040]">
      {quizzes.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">Quiz</legend>
          {quizzes.map((quiz) => (
            <label
              key={quiz.id}
              className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 ${
                quizId === quiz.id ? "border-accent bg-accent/10" : "border-line bg-white"
              }`}
            >
              <input
                type="radio"
                name="quiz"
                value={quiz.id}
                checked={quizId === quiz.id}
                onChange={() => setQuizId(quiz.id)}
              />
              <span className="text-base font-semibold">{quiz.title}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm leading-6 text-muted">
          Ett tomt quiz med namnet Demo skapas. Starta är avstängt tills det finns frågor.
        </p>
      )}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="h-14 rounded-2xl bg-accent text-lg font-semibold text-accent-ink disabled:opacity-50"
      >
        {pending ? "Skapar rum…" : "Skapa rum"}
      </button>
    </form>
  );
}
