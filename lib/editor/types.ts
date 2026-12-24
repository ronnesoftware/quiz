import type { QuestionType } from "@/lib/game/question-content";

export type EditorQuestion = {
  id: string;
  position: number;
  type: QuestionType;
  stepSeconds: number;
  content: Record<string, unknown>;
};

export type EditorQuiz = {
  id: string;
  title: string;
  questions: EditorQuestion[];
};
