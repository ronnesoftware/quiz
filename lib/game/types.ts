export type RoomPlayer = {
  id: string;
  name: string;
};

export type RoomPhase = "lobby" | "question" | "reveal" | "finished";

export type RoomSnapshot = {
  roomId: string;
  code: string;
  phase: RoomPhase;
  quizTitle: string;
  questionCount: number;
  players: RoomPlayer[];
  isAdmin: boolean;
  you: RoomPlayer | null;
};

export type ScoreRow = {
  name: string;
  score: number;
};

export type PlayState = {
  phase: RoomPhase;
  questionIndex: number;
  questionCount: number;
  questionStartedAt: string | null;
  stepSeconds: number | null;
  stepCount: number;
  imageQuestion: boolean;
  imagePoints: number[];
  videoQuestion: boolean;
  videoPoints: number;
  musicQuestion: boolean;
  musicPoints: number;
  musicDurationSeconds: number;
  serverNow: string;
  input: { kind: "choice"; options: string[] } | { kind: "text" } | { kind: "wait" } | null;
  hasAnswered: boolean;
  yourChoice: number | null;
  yourText: string | null;
  yourCorrect: boolean | null;
  yourPoints: number | null;
  you: RoomPlayer | null;
  scores: ScoreRow[];
};

export type ScreenState = {
  phase: RoomPhase;
  questionIndex: number;
  questionCount: number;
  questionStartedAt: string | null;
  stepSeconds: number | null;
  stepCount: number;
  serverNow: string;
  quizTitle: string;
  players: RoomPlayer[];
  prompt: string | null;
  videoId: string | null;
  videoSrc: string | null;
  audioSrc: string | null;
  preloadVideoId: string | null;
  preloadVideoSrc: string | null;
  preloadAudioSrc: string | null;
  imageSrcs: string[];
  imagePoints: number[];
  videoPoints: number;
  musicQuestion: boolean;
  musicPoints: number;
  musicDurationSeconds: number;
  facit: string | null;
  revealStartedAt: string | null;
  scores: ScoreRow[];
};
