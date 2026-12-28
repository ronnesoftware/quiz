"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LogoutButton } from "@/components/editor/logout-button";

type QuizSummary = {
  id: string;
  title: string;
  questionCount: number;
};

export function QuizList({ quizzes }: { quizzes: QuizSummary[] }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/editor/quizzes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Kunde inte skapa quizet.");
        return;
      }
      setTitle("");
      router.refresh();
    } catch {
      setError("Kunde inte nå servern.");
    } finally {
      setPending(false);
    }
  }

  async function onDelete(quiz: QuizSummary) {
    if (!window.confirm(`Ta bort ”${quiz.title}”?`)) {
      return;
    }
    setError(null);
    const response = await fetch(`/api/editor/quizzes/${quiz.id}`, { method: "DELETE" });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error ?? "Kunde inte ta bort quizet.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight">Quiz</h1>
          <p className="text-base leading-7 text-foreground/80">
            Välj ett quiz eller skapa ett nytt. Avslutade rum tas bort automatiskt efter 15 minuter.
          </p>
        </div>
        <LogoutButton />
      </header>
      <ul className="flex flex-col gap-3">
        {quizzes.map((quiz) => (
          <li key={quiz.id} className="flex items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 text-ink shadow-sm">
            <div>
              <Link href={`/redigera/${quiz.id}`} className="text-base font-semibold underline">
                {quiz.title}
              </Link>
              <p className="text-sm text-muted">
                {quiz.questionCount} {quiz.questionCount === 1 ? "fråga" : "frågor"}
              </p>
            </div>
            <button type="button" onClick={() => void onDelete(quiz)} className="text-sm font-semibold text-danger">
              Ta bort
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={onCreate} className="flex flex-col gap-3 rounded-2xl bg-card p-4 text-ink shadow-lg">
        <h2 className="text-lg font-semibold">Nytt quiz</h2>
        <label className="flex flex-col gap-2 text-sm font-medium">
          Titel
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            className="h-12 rounded-xl border border-line bg-white px-3 text-base text-ink"
          />
        </label>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <button
          type="submit"
          disabled={pending}
          className="h-12 rounded-xl bg-accent font-semibold text-accent-ink disabled:opacity-50"
        >
          {pending ? "Skapar…" : "Skapa quiz"}
        </button>
      </form>
      <Link href="/" className="text-sm font-semibold underline">
        Till startsidan
      </Link>
    </div>
  );
}
