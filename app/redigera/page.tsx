import { Suspense } from "react";
import { LoginForm } from "@/components/editor/login-form";
import { QuizList } from "@/components/editor/quiz-list";
import { hasEditorSession } from "@/lib/auth/editor-session";
import { listQuizzes } from "@/lib/editor/store";

export default function EditorPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-5 py-10">
      <Suspense fallback={<p className="text-base">Öppnar redigeraren…</p>}>
        <EditorGate />
      </Suspense>
    </main>
  );
}

async function EditorGate() {
  if (!(await hasEditorSession())) {
    return <LoginForm />;
  }
  const quizzes = await listQuizzes();
  return <QuizList quizzes={quizzes} />;
}
