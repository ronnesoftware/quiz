import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { parseQuestionBody, type QuestionType } from "@/lib/game/question-content";
import { deleteExpiredFinishedRooms } from "@/lib/game/rooms";
import type { EditorQuestion, EditorQuiz } from "@/lib/editor/types";

export type { EditorQuestion, EditorQuiz };

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string) {
  return uuidPattern.test(value);
}

export async function listQuizzes() {
  await deleteExpiredFinishedRooms();
  const admin = createAdminClient();
  const result = await admin
    .from("quizzes")
    .select("id, title, questions(count)")
    .neq("title", "healthcheck")
    .order("created_at");

  if (result.error) {
    throw result.error;
  }

  return (result.data ?? []).map((quiz) => {
    const countRow = quiz.questions as { count: number }[] | { count: number } | null;
    const questionCount = Array.isArray(countRow) ? (countRow[0]?.count ?? 0) : (countRow?.count ?? 0);
    return { id: quiz.id as string, title: quiz.title as string, questionCount };
  });
}

export async function createQuiz(title: string) {
  const trimmed = cleanTitle(title);
  if (typeof trimmed !== "string") {
    return trimmed;
  }
  const admin = createAdminClient();
  const result = await admin.from("quizzes").insert({ title: trimmed }).select("id, title").single();
  if (result.error || !result.data) {
    throw result.error ?? new Error("Kunde inte skapa quizet.");
  }
  return { ok: true as const, quiz: { id: result.data.id as string, title: result.data.title as string, questionCount: 0 } };
}

export async function getQuiz(quizId: string): Promise<EditorQuiz | null> {
  const admin = createAdminClient();
  const quiz = await admin.from("quizzes").select("id, title").eq("id", quizId).maybeSingle();
  if (quiz.error) {
    throw quiz.error;
  }
  if (!quiz.data || quiz.data.title === "healthcheck") {
    return null;
  }
  const questions = await admin
    .from("questions")
    .select("id, position, type, step_seconds, content")
    .eq("quiz_id", quizId)
    .order("position");
  if (questions.error) {
    throw questions.error;
  }
  return {
    id: quiz.data.id,
    title: quiz.data.title,
    questions: (questions.data ?? []).map(mapQuestion),
  };
}

export async function renameQuiz(quizId: string, title: string) {
  const trimmed = cleanTitle(title);
  if (typeof trimmed !== "string") {
    return trimmed;
  }
  const admin = createAdminClient();
  const result = await admin.from("quizzes").update({ title: trimmed }).eq("id", quizId).select("id").maybeSingle();
  if (result.error) {
    throw result.error;
  }
  if (!result.data) {
    return { ok: false as const, status: 404, error: "Quizet finns inte." };
  }
  return { ok: true as const };
}

export async function deleteQuiz(quizId: string) {
  await deleteExpiredFinishedRooms();
  const admin = createAdminClient();
  const result = await admin.from("quizzes").delete().eq("id", quizId);
  if (result.error?.code === "23503") {
    const rooms = await admin.from("rooms").select("phase").eq("quiz_id", quizId);
    if (rooms.error) {
      throw rooms.error;
    }
    const ongoing = (rooms.data ?? []).some((room) => room.phase !== "finished");
    return {
      ok: false as const,
      status: 400,
      error: ongoing
        ? "Quizet används av ett pågående rum."
        : "Quizet används av ett nyss avslutat rum. Rummet tas bort automatiskt efter 15 minuter.",
    };
  }
  if (result.error) {
    throw result.error;
  }
  return { ok: true as const };
}

export async function createQuestion(quizId: string, body: unknown) {
  const parsed = parseQuestionBody(body);
  if (!parsed.ok) {
    return { ok: false as const, status: 400, error: parsed.error };
  }
  const admin = createAdminClient();
  const existing = await admin.from("questions").select("position").eq("quiz_id", quizId).order("position");
  if (existing.error) {
    throw existing.error;
  }
  const position = (existing.data ?? []).reduce((max, row) => Math.max(max, row.position as number), -1) + 1;
  const inserted = await admin
    .from("questions")
    .insert({
      quiz_id: quizId,
      position,
      type: parsed.value.type,
      step_seconds: parsed.value.stepSeconds,
      content: parsed.value.content,
    })
    .select("id, position, type, step_seconds, content")
    .single();
  if (inserted.error || !inserted.data) {
    throw inserted.error ?? new Error("Kunde inte spara frågan.");
  }
  return { ok: true as const, question: mapQuestion(inserted.data) };
}

export async function updateQuestion(quizId: string, questionId: string, body: unknown) {
  const parsed = parseQuestionBody(body);
  if (!parsed.ok) {
    return { ok: false as const, status: 400, error: parsed.error };
  }
  const admin = createAdminClient();
  const updated = await admin
    .from("questions")
    .update({
      type: parsed.value.type,
      step_seconds: parsed.value.stepSeconds,
      content: parsed.value.content,
    })
    .eq("id", questionId)
    .eq("quiz_id", quizId)
    .select("id, position, type, step_seconds, content")
    .maybeSingle();
  if (updated.error) {
    throw updated.error;
  }
  if (!updated.data) {
    return { ok: false as const, status: 404, error: "Frågan finns inte." };
  }
  return { ok: true as const, question: mapQuestion(updated.data) };
}

export async function deleteQuestion(quizId: string, questionId: string) {
  const admin = createAdminClient();
  const existing = await admin.from("questions").select("id, position").eq("quiz_id", quizId).order("position");
  if (existing.error) {
    throw existing.error;
  }
  const rows = existing.data ?? [];
  if (!rows.some((row) => row.id === questionId)) {
    return { ok: false as const, status: 404, error: "Frågan finns inte." };
  }
  const removed = await admin.from("questions").delete().eq("id", questionId).eq("quiz_id", quizId);
  if (removed.error) {
    throw removed.error;
  }
  const remaining = rows.filter((row) => row.id !== questionId);
  for (let index = 0; index < remaining.length; index += 1) {
    if (remaining[index].position !== index) {
      const shifted = await admin.from("questions").update({ position: index }).eq("id", remaining[index].id);
      if (shifted.error) {
        throw shifted.error;
      }
    }
  }
  return { ok: true as const };
}

export async function moveQuestion(quizId: string, questionId: string, direction: "up" | "down") {
  const admin = createAdminClient();
  const existing = await admin.from("questions").select("id, position").eq("quiz_id", quizId).order("position");
  if (existing.error) {
    throw existing.error;
  }
  const rows = existing.data ?? [];
  const index = rows.findIndex((row) => row.id === questionId);
  const target = direction === "up" ? index - 1 : index + 1;
  if (index < 0) {
    return { ok: false as const, status: 404, error: "Frågan finns inte." };
  }
  if (target < 0 || target >= rows.length) {
    return { ok: true as const };
  }
  const current = rows[index];
  const other = rows[target];
  const temp = rows.reduce((max, row) => Math.max(max, row.position as number), 0) + 1;
  const first = await admin.from("questions").update({ position: temp }).eq("id", current.id);
  if (first.error) {
    throw first.error;
  }
  const second = await admin.from("questions").update({ position: current.position }).eq("id", other.id);
  if (second.error) {
    throw second.error;
  }
  const third = await admin.from("questions").update({ position: other.position }).eq("id", current.id);
  if (third.error) {
    throw third.error;
  }
  return { ok: true as const };
}

function mapQuestion(row: {
  id: string;
  position: number;
  type: string;
  step_seconds: number;
  content: unknown;
}): EditorQuestion {
  return {
    id: row.id,
    position: row.position,
    type: row.type as QuestionType,
    stepSeconds: row.step_seconds,
    content: (row.content ?? {}) as Record<string, unknown>,
  };
}

function cleanTitle(title: string): string | { ok: false; status: number; error: string } {
  const trimmed = title.trim();
  if (trimmed.length < 1 || trimmed.length > 80) {
    return { ok: false, status: 400, error: "Titeln ska vara 1–80 tecken." };
  }
  if (trimmed.toLowerCase() === "healthcheck") {
    return { ok: false, status: 400, error: "Välj en annan titel." };
  }
  return trimmed;
}
