import { NextResponse } from "next/server";
import { editorGuard } from "@/lib/editor/guard";
import { deleteQuiz, getQuiz, isUuid, renameQuiz } from "@/lib/editor/store";

type RouteContext = {
  params: Promise<{ quizId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  const { quizId } = await context.params;
  if (!isUuid(quizId)) {
    return NextResponse.json({ error: "Quizet finns inte." }, { status: 404 });
  }
  try {
    const quiz = await getQuiz(quizId);
    if (!quiz) {
      return NextResponse.json({ error: "Quizet finns inte." }, { status: 404 });
    }
    return NextResponse.json({ quiz });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte hämta quizet." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  const { quizId } = await context.params;
  if (!isUuid(quizId)) {
    return NextResponse.json({ error: "Quizet finns inte." }, { status: 404 });
  }
  try {
    const body = (await request.json()) as { title?: unknown };
    const result = await renameQuiz(quizId, typeof body.title === "string" ? body.title : "");
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte byta titel." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  const { quizId } = await context.params;
  if (!isUuid(quizId)) {
    return NextResponse.json({ error: "Quizet finns inte." }, { status: 404 });
  }
  try {
    const result = await deleteQuiz(quizId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte ta bort quizet." }, { status: 500 });
  }
}
