"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LogoutButton } from "@/components/editor/logout-button";
import { QuestionForm, type QuestionDraft } from "@/components/editor/question-form";
import { questionTypeLabels } from "@/lib/game/question-content";
import type { EditorQuestion, EditorQuiz } from "@/lib/editor/types";

export function QuizEditor({ quiz }: { quiz: EditorQuiz }) {
  const router = useRouter();
  const [title, setTitle] = useState(quiz.title);
  const [draft, setDraft] = useState<QuestionDraft>(emptyDraft);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function saveTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const response = await fetch(`/api/editor/quizzes/${quiz.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error ?? "Kunde inte byta titel.");
      return;
    }
    router.refresh();
  }

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const payload = draftPayload(draft);
    const url = draft.id
      ? `/api/editor/quizzes/${quiz.id}/questions/${draft.id}`
      : `/api/editor/quizzes/${quiz.id}/questions`;
    try {
      const response = await fetch(url, {
        method: draft.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Kunde inte spara frågan.");
        return;
      }
      setDraft(emptyDraft());
      router.refresh();
    } catch {
      setError("Kunde inte nå servern.");
    } finally {
      setPending(false);
    }
  }

  async function move(question: EditorQuestion, direction: "up" | "down") {
    setError(null);
    const response = await fetch(`/api/editor/quizzes/${quiz.id}/questions/${question.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ move: direction }),
    });
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Kunde inte flytta frågan.");
      return;
    }
    router.refresh();
  }

  async function remove(question: EditorQuestion) {
    const prompt = typeof question.content.prompt === "string" ? question.content.prompt : "frågan";
    if (!window.confirm(`Ta bort ”${prompt}”?`)) {
      return;
    }
    setError(null);
    const response = await fetch(`/api/editor/quizzes/${quiz.id}/questions/${question.id}`, { method: "DELETE" });
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Kunde inte ta bort frågan.");
      return;
    }
    if (draft.id === question.id) {
      setDraft(emptyDraft());
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold tracking-wide text-foreground/70">Redigera</p>
          <h1 className="text-3xl font-semibold tracking-tight">{quiz.title}</h1>
        </div>
        <LogoutButton />
      </header>
      <form onSubmit={saveTitle} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-2 text-sm font-medium">
          Titel
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            className="h-12 rounded-xl border border-line bg-card px-3 text-base text-ink"
          />
        </label>
        <button type="submit" className="h-12 rounded-xl border border-foreground/30 bg-foreground/10 px-4 font-semibold">
          Spara titel
        </button>
      </form>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Frågor</h2>
        {quiz.questions.length === 0 ? <p className="text-sm text-foreground/80">Inga frågor än.</p> : null}
        <ul className="flex flex-col gap-3">
          {quiz.questions.map((question, index) => (
            <li key={question.id} className="rounded-2xl bg-card px-4 py-3 text-ink shadow-sm">
              <p className="text-sm font-semibold text-muted">
                {index + 1}. {questionTypeLabels[question.type]} · {question.stepSeconds} s
                {question.type === "musik"
                  ? ` · ${Number(question.content.answerSeconds) || 0} s efter ljudet · ${Number(question.content.points) || 0} p`
                  : ""}
              </p>
              <p className="mt-1 text-base">{questionSummary(question)}</p>
              <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
                <button type="button" onClick={() => setDraft(draftFromQuestion(question))} className="underline">
                  Ändra
                </button>
                <button type="button" disabled={index === 0} onClick={() => void move(question, "up")} className="underline disabled:opacity-40">
                  Upp
                </button>
                <button
                  type="button"
                  disabled={index === quiz.questions.length - 1}
                  onClick={() => void move(question, "down")}
                  className="underline disabled:opacity-40"
                >
                  Ner
                </button>
                <button type="button" onClick={() => void remove(question)} className="text-danger underline">
                  Ta bort
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <QuestionForm
        draft={draft}
        pending={pending}
        error={error}
        onChange={setDraft}
        onSubmit={saveQuestion}
        onCancel={() => {
          setDraft(emptyDraft());
          setError(null);
        }}
      />
      <Link href="/redigera" className="text-sm font-semibold underline">
        Alla quiz
      </Link>
    </div>
  );
}

function questionSummary(question: EditorQuestion) {
  const prompt = textValue(question.content.prompt);
  const mode =
    question.content.answerMode === "alternativ" || question.content.answerMode === "fritext"
      ? question.content.answerMode
      : question.type === "video_alternativ"
        ? "alternativ"
        : "fritext";
  if (mode === "alternativ") {
    const options = stringList(question.content.options);
    return `${prompt} Rätt: ${options[Number(question.content.correctIndex)] ?? ""}`;
  }
  return `${prompt} Facit: ${textValue(question.content.facit)}`;
}

export function emptyDraft(): QuestionDraft {
  return {
    id: null,
    type: "video_alternativ",
    stepSeconds: "15",
    prompt: "",
    videoUrl: "",
    audioUrl: "",
    audioDuration: "",
    answerSeconds: "10",
    musicPoints: "10",
    options: ["", "", "", ""],
    correctIndex: 0,
    images: ["", "", "", "", ""],
    imagePoints: ["10", "8", "6", "4", "2"],
    clues: ["", "", "", "", ""],
    answerMode: "alternativ",
    acceptedText: "",
    facit: "",
  };
}

function draftFromQuestion(question: EditorQuestion): QuestionDraft {
  const content = question.content;
  return {
    id: question.id,
    type: question.type,
    stepSeconds: String(question.stepSeconds),
    prompt: textValue(content.prompt),
    videoUrl: textValue(content.videoUrl),
    audioUrl: textValue(content.audioUrl),
    audioDuration: Number.isInteger(Number(content.durationSeconds))
      ? String(content.durationSeconds)
      : String(question.stepSeconds),
    answerSeconds: Number.isInteger(Number(content.answerSeconds)) ? String(content.answerSeconds) : "10",
    musicPoints: Number.isInteger(Number(content.points)) ? String(content.points) : "10",
    options: padded(stringList(content.options), 4),
    correctIndex: Number.isInteger(Number(content.correctIndex)) ? Number(content.correctIndex) : 0,
    images: padded(stringList(content.images), 5),
    imagePoints: paddedPoints(content.imagePoints),
    clues: padded(stringList(content.clues), 5),
    answerMode:
      content.answerMode === "alternativ" || content.answerMode === "fritext"
        ? content.answerMode
        : question.type === "video_alternativ"
          ? "alternativ"
          : "fritext",
    acceptedText: stringList(content.acceptedAnswers).join("\n"),
    facit: textValue(content.facit),
  };
}

function draftPayload(draft: QuestionDraft) {
  return {
    type: draft.type,
    stepSeconds: Number(draft.stepSeconds),
    prompt: draft.prompt,
    videoUrl: draft.videoUrl,
    audioUrl: draft.audioUrl,
    durationSeconds: Number(draft.audioDuration),
    answerSeconds: Number(draft.answerSeconds),
    points: Number(draft.musicPoints),
    options: draft.options,
    correctIndex: draft.correctIndex,
    images: keptImages(draft).map((item) => item.image),
    imagePoints: keptImages(draft).map((item) => Number(item.points)),
    clues: draft.clues.map((clue) => clue.trim()).filter(Boolean),
    answerMode: draft.answerMode,
    acceptedAnswers: draft.acceptedText
      .split("\n")
      .map((answer) => answer.trim())
      .filter(Boolean),
    facit: draft.facit,
  };
}

function textValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function padded(values: string[], length: number) {
  return Array.from({ length }, (_, index) => values[index] ?? "");
}

function paddedPoints(value: unknown) {
  const defaults = ["10", "8", "6", "4", "2"];
  if (!Array.isArray(value)) {
    return defaults;
  }
  return defaults.map((fallback, index) => {
    const points = Number(value[index]);
    return Number.isInteger(points) ? String(points) : fallback;
  });
}

function keptImages(draft: QuestionDraft) {
  return draft.images
    .map((image, index) => ({ image: image.trim(), points: draft.imagePoints[index] ?? "0" }))
    .filter((item) => item.image);
}
