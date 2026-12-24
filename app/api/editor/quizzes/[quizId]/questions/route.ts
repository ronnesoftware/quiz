import { NextResponse } from "next/server";
import { editorGuard } from "@/lib/editor/guard";
import { createQuestion, isUuid } from "@/lib/editor/store";

type RouteContext = {
  params: Promise<{ quizId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  const { quizId } = await context.params;
  if (!isUuid(quizId)) {
    return NextResponse.json({ error: "Quizet finns inte." }, { status: 404 });
  }
  try {
    const result = await createQuestion(quizId, await request.json());
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ question: result.question });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte spara frågan." }, { status: 500 });
  }
}
