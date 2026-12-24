import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/components/editor/login-form";
import { QuizEditor } from "@/components/editor/quiz-editor";
import { hasEditorSession } from "@/lib/auth/editor-session";
import { getQuiz, isUuid } from "@/lib/editor/store";

export default function EditQuizPage({ params }: PageProps<"/redigera/[quizId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10">
      <Suspense fallback={<p className="text-base">Öppnar quizet…</p>}>
        <EditQuizContent params={params} />
      </Suspense>
    </main>
  );
}

async function EditQuizContent({ params }: { params: Promise<{ quizId: string }> }) {
  if (!(await hasEditorSession())) {
    return <LoginForm />;
  }
  const { quizId } = await params;
  if (!isUuid(quizId)) {
    return <MissingQuiz />;
  }
  const quiz = await getQuiz(quizId);
  if (!quiz) {
    return <MissingQuiz />;
  }
  return <QuizEditor key={quiz.id} quiz={quiz} />;
}

function MissingQuiz() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">Quizet finns inte</h1>
      <Link href="/redigera" className="text-sm font-semibold underline">
        Alla quiz
      </Link>
    </div>
  );
}
