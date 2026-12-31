import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { adminTokensMatch } from "@/lib/auth/admin-token";
import {
  currentStepNumber,
  deadlineMs,
  imagePointsOf,
  leaderboardReady,
  mediaHoldMs,
  musicDurationOf,
  musicPointsOf,
  pointsForStep,
  videoPointsOf,
  revealStartedAtOf,
} from "@/lib/game/scoring";
import { answerModeOf, isAcceptedAnswer, youtubeVideoId } from "@/lib/game/question-content";
import { deleteExpiredFinishedRooms } from "@/lib/game/rooms";
import { isStoredAudio, isStoredVideo } from "@/lib/media/ref";
import { signedMediaUrl } from "@/lib/media/server";
import type { PlayState, RoomPhase, ScreenState } from "@/lib/game/types";

type Failure = { ok: false; status: number; error: string };

type QuestionRow = {
  id: string;
  position: number;
  type: string;
  step_seconds: number;
  content: Record<string, unknown>;
};

type RoomRow = {
  id: string;
  code: string;
  quiz_id: string;
  phase: RoomPhase;
  question_index: number;
  question_started_at: string | null;
  player_view: unknown;
  updated_at: string;
};

export async function startGame(code: string, adminToken: string | null): Promise<{ ok: true } | Failure> {
  const room = await loadRoom(code);
  if (!room) {
    return { ok: false, status: 404, error: "Rummet finns inte." };
  }
  if (!(await isAdmin(room.id, adminToken))) {
    return { ok: false, status: 403, error: "Bara admin kan starta spelet." };
  }
  if (room.phase !== "lobby") {
    return { ok: true };
  }

  const questions = await loadQuestions(room.quiz_id);
  if (questions.length === 0) {
    return { ok: false, status: 400, error: "Quizet har inga frågor än." };
  }

  const startedAt = questionHoldsTimer(questions[0] ?? null) ? null : new Date().toISOString();
  const admin = createAdminClient();
  const updated = await admin
    .from("rooms")
    .update({
      phase: "question",
      question_index: 0,
      question_started_at: startedAt,
      player_view: playerView("question", 0, questions, startedAt),
    })
    .eq("id", room.id)
    .eq("phase", "lobby");

  if (updated.error) {
    throw updated.error;
  }
  return { ok: true };
}

export async function markMediaReady(
  code: string,
  adminToken: string | null,
): Promise<{ ok: true } | Failure> {
  const loaded = await loadRoom(code);
  if (!loaded) {
    return { ok: false, status: 404, error: "Rummet finns inte." };
  }
  if (!(await isAdmin(loaded.id, adminToken))) {
    return { ok: false, status: 403, error: "Bara admin kan starta frågetiden." };
  }
  const room = await syncIfDue(loaded);
  if (room.phase !== "question" || room.question_started_at) {
    return { ok: true };
  }
  await beginQuestionClock(room);
  return { ok: true };
}

export async function syncGame(code: string): Promise<{ ok: true; phase: RoomPhase } | Failure> {
  const room = await loadRoom(code);
  if (!room) {
    return { ok: false, status: 404, error: "Rummet finns inte." };
  }
  const current = await syncIfDue(room);
  return { ok: true, phase: current.phase };
}

export async function nextQuestion(code: string, adminToken: string | null): Promise<{ ok: true } | Failure> {
  const loaded = await loadRoom(code);
  if (!loaded) {
    return { ok: false, status: 404, error: "Rummet finns inte." };
  }
  const room = await syncIfDue(loaded);
  if (!(await isAdmin(room.id, adminToken))) {
    return { ok: false, status: 403, error: "Bara admin kan gå vidare." };
  }
  if (room.phase === "finished") {
    return { ok: true };
  }
  if (room.phase !== "reveal") {
    return { ok: false, status: 400, error: "Facit visas först när tiden är ute." };
  }
  const revealStartedAt = revealStartedAtOf(room.player_view, room.updated_at);
  if (!leaderboardReady(revealStartedAt, Date.now())) {
    return { ok: false, status: 400, error: "Vänta tills ställningen visas." };
  }

  const questions = await loadQuestions(room.quiz_id);
  const nextIndex = room.question_index + 1;
  const admin = createAdminClient();

  if (nextIndex >= questions.length) {
    const updated = await admin
      .from("rooms")
      .update({
        phase: "finished",
        player_view: { phase: "finished", questionCount: questions.length },
      })
      .eq("id", room.id)
      .eq("phase", "reveal");
    if (updated.error) {
      throw updated.error;
    }
    try {
      await deleteExpiredFinishedRooms();
    } catch (error) {
      console.error(error);
    }
    return { ok: true };
  }

  const startedAt = questionHoldsTimer(questions[nextIndex] ?? null) ? null : new Date().toISOString();
  const updated = await admin
    .from("rooms")
    .update({
      phase: "question",
      question_index: nextIndex,
      question_started_at: startedAt,
      player_view: playerView("question", nextIndex, questions, startedAt),
    })
    .eq("id", room.id)
    .eq("phase", "reveal");
  if (updated.error) {
    throw updated.error;
  }
  return { ok: true };
}

export async function submitAnswer(
  code: string,
  playerId: string | null,
  answer: { choice?: number; text?: string },
): Promise<{ ok: true; accepted: boolean; reason?: string } | Failure> {
  if (!playerId) {
    return { ok: false, status: 401, error: "Gå med i rummet först." };
  }

  const loaded = await loadRoom(code);
  if (!loaded) {
    return { ok: false, status: 404, error: "Rummet finns inte." };
  }
  const room = await syncIfDue(loaded);
  const player = await loadPlayer(room.id, playerId);
  if (!player) {
    return { ok: false, status: 403, error: "Du är inte med i rummet." };
  }
  if (room.phase !== "question" || !room.question_started_at) {
    return { ok: true, accepted: false, reason: "closed" };
  }

  const questions = await loadQuestions(room.quiz_id);
  const question = questions[room.question_index];
  if (!question) {
    return { ok: false, status: 400, error: "Frågan saknas." };
  }

  const mode = answerModeOf(question.type, question.content);
  let answerText = "";
  let correct = false;

  if (mode === "alternativ") {
    const choice = answer.choice;
    const options = readOptions(question.content);
    if (!options || !Number.isInteger(choice) || choice === undefined || choice < 0 || choice > 3) {
      return { ok: false, status: 400, error: "Välj ett alternativ." };
    }
    answerText = String(choice);
    correct = choice === options.correctIndex;
  } else {
    const text = typeof answer.text === "string" ? answer.text.trim() : "";
    const accepted = readAccepted(question.content);
    if (!text || text.length > 80 || !accepted) {
      return { ok: false, status: 400, error: "Skriv ett svar." };
    }
    answerText = text;
    correct = isAcceptedAnswer(text, accepted);
  }

  const now = Date.now();
  if (now >= deadlineMs(room.question_started_at, question.step_seconds, stepCountOf(question))) {
    await syncIfDue(room);
    return { ok: true, accepted: false, reason: "closed" };
  }

  const stepCount = stepCountOf(question);
  const stepNumber =
    question.type === "bilder_text"
      ? currentStepNumber(room.question_started_at, question.step_seconds, stepCount, now)
      : 1;
  const imagePoints = question.type === "bilder_text" ? imagePointsOf(question.content, stepCount) : [];
  const points = correct
    ? question.type === "bilder_text"
      ? (imagePoints[stepNumber - 1] ?? 0)
      : question.type === "musik"
        ? musicPointsOf(question.content)
        : question.type === "video_alternativ"
          ? videoPointsOf(question.content)
          : pointsForStep(1)
    : 0;
  const admin = createAdminClient();
  const inserted = await admin.from("answers").insert({
    room_id: room.id,
    player_id: player.id,
    question_id: question.id,
    step_number: stepNumber,
    answer_text: answerText,
    is_correct: correct,
    points,
  });

  if (inserted.error?.code === "23505") {
    return { ok: true, accepted: false, reason: "locked" };
  }
  if (inserted.error) {
    throw inserted.error;
  }

  if (points > 0) {
    const scored = await admin
      .from("players")
      .update({
        score: player.score + points,
        score_reached_at: new Date().toISOString(),
      })
      .eq("id", player.id);
    if (scored.error) {
      throw scored.error;
    }
  }

  await revealIfAllAnswered(room);
  return { ok: true, accepted: true };
}

export async function getPlayState(code: string, playerId: string | null): Promise<PlayState | null> {
  const loaded = await loadRoom(code);
  if (!loaded) {
    return null;
  }
  const room = await syncIfDue(loaded);
  const questions = await loadQuestions(room.quiz_id);
  const question = questions[room.question_index] ?? null;
  const player = playerId ? await loadPlayer(room.id, playerId) : null;
  const answer = player && question ? await loadAnswer(player.id, question.id) : null;
  const scores =
    room.phase === "finished"
      ? (await loadScores(room.id)).map((row) => ({ name: row.name, score: row.score }))
      : [];
  const revealResult = room.phase === "reveal" || room.phase === "finished";
  const images = question?.type === "bilder_text" ? readImages(question.content) : [];

  return {
    phase: room.phase,
    questionIndex: room.question_index,
    questionCount: questions.length,
    questionStartedAt: room.question_started_at,
    stepSeconds: question?.step_seconds ?? null,
    stepCount: stepCountOf(question),
    imageQuestion: question?.type === "bilder_text",
    imagePoints: question?.type === "bilder_text" ? imagePointsOf(question.content, images.length) : [],
    videoQuestion: question?.type === "video_alternativ",
    videoPoints: question?.type === "video_alternativ" ? videoPointsOf(question.content) : 0,
    musicQuestion: question?.type === "musik",
    musicPoints: question?.type === "musik" ? musicPointsOf(question.content) : 0,
    musicDurationSeconds:
      question?.type === "musik" ? musicDurationOf(question.content, question.step_seconds) : 0,
    serverNow: new Date().toISOString(),
    input: inputFor(room.phase, question),
    hasAnswered: Boolean(answer),
    yourChoice:
      answer && question && answerModeOf(question.type, question.content) === "alternativ"
        ? Number(answer.answer_text)
        : null,
    yourText:
      answer && question && answerModeOf(question.type, question.content) === "fritext" ? answer.answer_text : null,
    yourCorrect: revealResult ? Boolean(answer?.is_correct) : null,
    yourPoints: revealResult ? (answer?.points ?? 0) : null,
    you: player ? { id: player.id, name: player.name } : null,
    scores,
  };
}

export async function getScreen(code: string, adminToken: string | null): Promise<ScreenState | Failure | null> {
  const loaded = await loadRoom(code);
  if (!loaded) {
    return null;
  }
  if (!(await isAdmin(loaded.id, adminToken))) {
    return { ok: false, status: 403, error: "Bara admin kan öppna TV-vyn." };
  }
  const room = await syncIfDue(loaded);
  const questions = await loadQuestions(room.quiz_id);
  const question = questions[room.question_index] ?? null;
  const video = question?.type === "video_alternativ" ? readVideo(question.content) : null;
  const audio = question?.type === "musik" ? readAudio(question.content) : null;
  const images = question?.type === "bilder_text" ? readImages(question.content) : [];
  const showMedia = room.phase === "question";
  const showImages = room.phase === "question" && images.length > 0;
  const showFacit = room.phase === "reveal" || room.phase === "finished";
  const imageSrcs = showImages ? await Promise.all(images.map((image) => signedMediaUrl(image))) : [];
  const imagePoints = question?.type === "bilder_text" ? imagePointsOf(question.content, images.length) : [];
  const preloadQuestion =
    room.phase === "lobby"
      ? (questions[0] ?? null)
      : room.phase === "reveal"
        ? (questions[room.question_index + 1] ?? null)
        : null;
  const preload = await preloadMedia(preloadQuestion);
  const admin = createAdminClient();
  const [quiz, players] = await Promise.all([
    admin.from("quizzes").select("title").eq("id", room.quiz_id).single(),
    admin.from("players").select("id, name").eq("room_id", room.id).order("created_at"),
  ]);
  if (quiz.error || players.error) {
    throw quiz.error ?? players.error;
  }

  return {
    phase: room.phase,
    questionIndex: room.question_index,
    questionCount: questions.length,
    questionStartedAt: room.question_started_at,
    stepSeconds: room.phase === "lobby" ? null : (question?.step_seconds ?? null),
    stepCount: room.phase === "lobby" ? 1 : stepCountOf(question),
    serverNow: new Date().toISOString(),
    quizTitle: quiz.data.title as string,
    players: (players.data ?? []).map((player) => ({
      id: player.id as string,
      name: player.name as string,
    })),
    prompt: room.phase === "lobby" ? null : question ? textField(question.content.prompt) : null,
    videoId: showMedia && video && !isStoredVideo(video.videoUrl) ? youtubeVideoId(video.videoUrl) : null,
    videoSrc: showMedia && video && isStoredVideo(video.videoUrl) ? await signedMediaUrl(video.videoUrl) : null,
    audioSrc: showMedia && audio && isStoredAudio(audio.audioUrl) ? await signedMediaUrl(audio.audioUrl) : null,
    preloadVideoId: preload.videoId,
    preloadVideoSrc: preload.videoSrc,
    preloadAudioSrc: preload.audioSrc,
    imageSrcs,
    imagePoints: room.phase === "lobby" ? [] : imagePoints,
    videoPoints:
      room.phase !== "lobby" && question?.type === "video_alternativ" ? videoPointsOf(question.content) : 0,
    musicQuestion: room.phase !== "lobby" && question?.type === "musik",
    musicPoints: room.phase !== "lobby" && question?.type === "musik" ? musicPointsOf(question.content) : 0,
    musicDurationSeconds:
      room.phase !== "lobby" && question?.type === "musik"
        ? musicDurationOf(question.content, question.step_seconds)
        : 0,
    facit: showFacit && question && room.phase === "reveal" ? facitText(question) : null,
    revealStartedAt: room.phase === "reveal" ? revealStartedAtOf(room.player_view, room.updated_at) : null,
    scores:
      room.phase === "reveal" || room.phase === "finished"
        ? (await loadScores(room.id)).map((row) => ({ name: row.name, score: row.score }))
        : [],
  };
}

async function syncIfDue(room: RoomRow | null): Promise<RoomRow> {
  if (!room) {
    throw new Error("Rummet saknas.");
  }
  if (room.phase === "question" && !room.question_started_at) {
    if (Date.now() - new Date(room.updated_at).getTime() < mediaHoldMs) {
      return room;
    }
    return beginQuestionClock(room);
  }
  if (room.phase !== "question" || !room.question_started_at) {
    return room;
  }

  const questions = await loadQuestions(room.quiz_id);
  const question = questions[room.question_index];
  if (!question) {
    return room;
  }
  if (await allPlayersAnswered(room, question.id)) {
    return revealQuestion(room, questions);
  }
  if (Date.now() < deadlineMs(room.question_started_at, question.step_seconds, stepCountOf(question))) {
    return room;
  }
  return revealQuestion(room, questions);
}

async function revealIfAllAnswered(room: RoomRow): Promise<RoomRow> {
  if (room.phase !== "question" || !room.question_started_at) {
    return room;
  }
  const questions = await loadQuestions(room.quiz_id);
  const question = questions[room.question_index];
  if (!question || !(await allPlayersAnswered(room, question.id))) {
    return room;
  }
  return revealQuestion(room, questions);
}

async function allPlayersAnswered(room: RoomRow, questionId: string) {
  const admin = createAdminClient();
  const [players, answers] = await Promise.all([
    admin.from("players").select("id", { count: "exact", head: true }).eq("room_id", room.id),
    admin.from("answers").select("id", { count: "exact", head: true }).eq("room_id", room.id).eq("question_id", questionId),
  ]);
  if (players.error || answers.error) {
    throw players.error ?? answers.error;
  }
  const playerCount = players.count ?? 0;
  const answerCount = answers.count ?? 0;
  return playerCount > 0 && answerCount >= playerCount;
}

async function revealQuestion(room: RoomRow, questions: QuestionRow[]): Promise<RoomRow> {
  const admin = createAdminClient();
  const revealStartedAt = new Date().toISOString();
  const updated = await admin
    .from("rooms")
    .update({
      phase: "reveal",
      player_view: {
        ...playerView("reveal", room.question_index, questions, room.question_started_at),
        revealStartedAt,
      },
    })
    .eq("id", room.id)
    .eq("phase", "question")
    .select("id, code, quiz_id, phase, question_index, question_started_at, player_view, updated_at");

  if (updated.error) {
    throw updated.error;
  }
  const next = updated.data?.[0] as RoomRow | undefined;
  if (next) {
    return next;
  }
  const fresh = await loadRoom(room.code);
  if (!fresh) {
    throw new Error("Rummet saknas.");
  }
  return fresh;
}

function inputFor(phase: RoomPhase, question: QuestionRow | null): PlayState["input"] {
  if ((phase !== "question" && phase !== "reveal") || !question) {
    return null;
  }
  if (answerModeOf(question.type, question.content) === "fritext") {
    return readAccepted(question.content) ? { kind: "text" } : { kind: "wait" };
  }
  const options = readOptions(question.content);
  return options ? { kind: "choice", options: options.options } : { kind: "wait" };
}

function playerView(
  phase: "question" | "reveal",
  index: number,
  questions: QuestionRow[],
  startedAt: string | null,
) {
  const question = questions[index];
  const mode = question ? answerModeOf(question.type, question.content) : null;
  const options = question && mode === "alternativ" ? readOptions(question.content) : null;
  const textReady = question && mode === "fritext" ? Boolean(readAccepted(question.content)) : false;
  return {
    phase,
    questionIndex: index,
    questionCount: questions.length,
    questionStartedAt: startedAt,
    stepSeconds: question?.step_seconds ?? null,
    stepCount: stepCountOf(question ?? null),
    kind:
      phase !== "question"
        ? "reveal"
        : options
          ? "choice"
          : textReady
            ? "text"
            : "wait",
    options: phase === "question" && options ? options.options : [],
  };
}

function facitText(question: QuestionRow) {
  if (answerModeOf(question.type, question.content) === "alternativ") {
    const options = readOptions(question.content);
    return options ? options.options[options.correctIndex] : null;
  }
  return textField(question.content.facit) || null;
}

function readVideo(content: Record<string, unknown>) {
  const videoUrl = textField(content.videoUrl);
  return videoUrl ? { videoUrl } : null;
}

function readAudio(content: Record<string, unknown>) {
  const audioUrl = textField(content.audioUrl);
  return audioUrl ? { audioUrl } : null;
}

function readImages(content: Record<string, unknown>) {
  return Array.isArray(content.images)
    ? content.images.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function stepCountOf(question: QuestionRow | null) {
  if (question?.type === "bilder_text") {
    return Math.max(readImages(question.content).length, 1);
  }
  return 1;
}

function questionHoldsTimer(question: QuestionRow | null) {
  return question?.type === "musik" || question?.type === "video_alternativ";
}

async function preloadMedia(question: QuestionRow | null) {
  const empty = { videoId: null, videoSrc: null, audioSrc: null };
  if (!question) {
    return empty;
  }
  if (question.type === "video_alternativ") {
    const video = readVideo(question.content);
    if (!video) {
      return empty;
    }
    if (isStoredVideo(video.videoUrl)) {
      return { videoId: null, videoSrc: await signedMediaUrl(video.videoUrl), audioSrc: null };
    }
    return { videoId: youtubeVideoId(video.videoUrl), videoSrc: null, audioSrc: null };
  }
  if (question.type === "musik") {
    const audio = readAudio(question.content);
    if (!audio || !isStoredAudio(audio.audioUrl)) {
      return empty;
    }
    return { videoId: null, videoSrc: null, audioSrc: await signedMediaUrl(audio.audioUrl) };
  }
  return empty;
}

async function beginQuestionClock(room: RoomRow): Promise<RoomRow> {
  const questions = await loadQuestions(room.quiz_id);
  const startedAt = new Date().toISOString();
  const admin = createAdminClient();
  const updated = await admin
    .from("rooms")
    .update({
      question_started_at: startedAt,
      player_view: playerView("question", room.question_index, questions, startedAt),
    })
    .eq("id", room.id)
    .eq("phase", "question")
    .is("question_started_at", null)
    .select("id, code, quiz_id, phase, question_index, question_started_at, player_view, updated_at");
  if (updated.error) {
    throw updated.error;
  }
  const next = updated.data?.[0] as RoomRow | undefined;
  if (next) {
    return next;
  }
  const fresh = await loadRoom(room.code);
  if (!fresh) {
    throw new Error("Rummet saknas.");
  }
  return fresh;
}

function readOptions(content: Record<string, unknown>) {
  const options = Array.isArray(content.options)
    ? content.options.filter((item): item is string => typeof item === "string")
    : [];
  const correctIndex = Number(content.correctIndex);
  if (options.length !== 4 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
    return null;
  }
  return { options, correctIndex };
}

function readAccepted(content: Record<string, unknown>) {
  const accepted = Array.isArray(content.acceptedAnswers)
    ? content.acceptedAnswers.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
  const facit = textField(content.facit);
  if (facit && !accepted.some((item) => item === facit)) {
    accepted.push(facit);
  }
  return accepted.length > 0 ? accepted : null;
}

function textField(value: unknown) {
  return typeof value === "string" ? value : "";
}

async function loadRoom(code: string | null): Promise<RoomRow | null> {
  if (!code) {
    return null;
  }
  const admin = createAdminClient();
  const result = await admin
    .from("rooms")
    .select("id, code, quiz_id, phase, question_index, question_started_at, player_view, updated_at")
    .eq("code", code)
    .maybeSingle();
  if (result.error) {
    throw result.error;
  }
  return (result.data as RoomRow | null) ?? null;
}

async function loadQuestions(quizId: string) {
  const admin = createAdminClient();
  const result = await admin
    .from("questions")
    .select("id, position, type, step_seconds, content")
    .eq("quiz_id", quizId)
    .order("position");
  if (result.error) {
    throw result.error;
  }
  return (result.data ?? []).map((row) => ({
    id: row.id as string,
    position: row.position as number,
    type: row.type as string,
    step_seconds: row.step_seconds as number,
    content: (row.content ?? {}) as Record<string, unknown>,
  }));
}

async function loadPlayer(roomId: string, playerId: string) {
  const admin = createAdminClient();
  const result = await admin
    .from("players")
    .select("id, name, score")
    .eq("id", playerId)
    .eq("room_id", roomId)
    .maybeSingle();
  if (result.error) {
    throw result.error;
  }
  if (!result.data) {
    return null;
  }
  return {
    id: result.data.id as string,
    name: result.data.name as string,
    score: result.data.score as number,
  };
}

async function loadAnswer(playerId: string, questionId: string) {
  const admin = createAdminClient();
  const result = await admin
    .from("answers")
    .select("answer_text, is_correct, points")
    .eq("player_id", playerId)
    .eq("question_id", questionId)
    .maybeSingle();
  if (result.error) {
    throw result.error;
  }
  return result.data as { answer_text: string; is_correct: boolean; points: number } | null;
}

async function loadScores(roomId: string) {
  const admin = createAdminClient();
  const result = await admin
    .from("players")
    .select("name, score, score_reached_at")
    .eq("room_id", roomId)
    .order("score", { ascending: false })
    .order("score_reached_at", { ascending: true });
  if (result.error) {
    throw result.error;
  }
  return (result.data ?? []).map((row) => ({
    name: row.name as string,
    score: row.score as number,
  }));
}

async function isAdmin(roomId: string, token: string | null) {
  if (!token) {
    return false;
  }
  const admin = createAdminClient();
  const secret = await admin.from("room_secrets").select("admin_token_hash").eq("room_id", roomId).maybeSingle();
  if (secret.error) {
    throw secret.error;
  }
  return Boolean(secret.data && adminTokensMatch(token, secret.data.admin_token_hash));
}
