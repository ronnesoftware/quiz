import { NextResponse } from "next/server";
import { editorGuard } from "@/lib/editor/guard";
import { deleteQuestion, isUuid, moveQuestion, updateQuestion } from "@/lib/editor/store";

type RouteContext = {
  params: Promise<{ quizId: string; questionId: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  const { quizId, questionId } = await context.params;
  if (!isUuid(quizId) || !isUuid(questionId)) {
    return NextResponse.json({ error: "Frågan finns inte." }, { status: 404 });
  }
  try {
    const body = (await request.json()) as { move?: unknown };
    if (body.move === "up" || body.move === "down") {
      const moved = await moveQuestion(quizId, questionId, body.move);
      if (!moved.ok) {
        return NextResponse.json({ error: moved.error }, { status: moved.status });
      }
      return NextResponse.json({ ok: true });
    }
    const updated = await updateQuestion(quizId, questionId, body);
    if (!updated.ok) {
      return NextResponse.json({ error: updated.error }, { status: updated.status });
    }
    return NextResponse.json({ question: updated.question });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte spara frågan." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  const { quizId, questionId } = await context.params;
  if (!isUuid(quizId) || !isUuid(questionId)) {
    return NextResponse.json({ error: "Frågan finns inte." }, { status: 404 });
  }
  try {
    const result = await deleteQuestion(quizId, questionId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte ta bort frågan." }, { status: 500 });
  }
}
