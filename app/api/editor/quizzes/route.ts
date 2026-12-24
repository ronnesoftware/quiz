import { NextResponse } from "next/server";
import { editorGuard } from "@/lib/editor/guard";
import { createQuiz, listQuizzes } from "@/lib/editor/store";

export async function GET() {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  try {
    return NextResponse.json({ quizzes: await listQuizzes() });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte hämta quizzen." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }
  try {
    const body = (await request.json()) as { title?: unknown };
    const title = typeof body.title === "string" ? body.title : "";
    const result = await createQuiz(title);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ quiz: result.quiz });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte skapa quizet." }, { status: 500 });
  }
}
