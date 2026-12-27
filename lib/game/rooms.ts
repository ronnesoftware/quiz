import "server-only";

import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminTokensMatch, createAdminToken, hashAdminToken } from "@/lib/auth/admin-token";
import { generateRoomCode } from "@/lib/game/code";
import type { RoomPlayer, RoomSnapshot } from "@/lib/game/types";

const maxPlayers = 16;
export const finishedRoomTtlMs = 15 * 60 * 1000;

export async function deleteExpiredFinishedRooms() {
  await io();
  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - finishedRoomTtlMs).toISOString();
  const removed = await admin.from("rooms").delete().eq("phase", "finished").lt("updated_at", cutoff);
  if (removed.error) {
    throw removed.error;
  }
}

export type { RoomPlayer, RoomSnapshot };

type Failure = {
  ok: false;
  status: number;
  error: string;
};

export async function createRoom(quizId: string | null): Promise<
  | { ok: true; code: string; adminToken: string }
  | Failure
> {
  await deleteExpiredFinishedRooms();
  const admin = createAdminClient();
  const quiz = await resolveQuiz(admin, quizId);
  if ("error" in quiz) {
    return { ok: false, status: 404, error: quiz.error };
  }

  const token = createAdminToken();
  const tokenHash = hashAdminToken(token);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateRoomCode();
    const inserted = await admin
      .from("rooms")
      .insert({ code, quiz_id: quiz.id })
      .select("id, code")
      .single();

    if (inserted.error?.code === "23505") {
      continue;
    }

    if (inserted.error || !inserted.data) {
      throw inserted.error ?? new Error("Kunde inte skapa rummet.");
    }

    const secret = await admin.from("room_secrets").insert({
      room_id: inserted.data.id,
      admin_token_hash: tokenHash,
    });

    if (secret.error) {
      await admin.from("rooms").delete().eq("id", inserted.data.id);
      throw secret.error;
    }

    return { ok: true, code: inserted.data.code, adminToken: token };
  }

  return { ok: false, status: 500, error: "Kunde inte skapa en rumskod. Försök igen." };
}

export async function joinRoom(code: string, name: string): Promise<
  | { ok: true; player: RoomPlayer }
  | Failure
> {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 20) {
    return { ok: false, status: 400, error: "Namnet måste vara 1–20 tecken." };
  }

  const admin = createAdminClient();
  const room = await admin.from("rooms").select("id, phase").eq("code", code).maybeSingle();

  if (room.error) {
    throw room.error;
  }

  if (!room.data) {
    return { ok: false, status: 404, error: "Rummet finns inte." };
  }

  if (room.data.phase === "finished") {
    return { ok: false, status: 400, error: "Spelet är redan avslutat." };
  }

  const existing = await admin.from("players").select("id").eq("room_id", room.data.id);
  if (existing.error) {
    throw existing.error;
  }

  if ((existing.data ?? []).length >= maxPlayers) {
    return { ok: false, status: 400, error: "Rummet är fullt." };
  }

  const inserted = await admin
    .from("players")
    .insert({ room_id: room.data.id, name: trimmed })
    .select("id, name")
    .single();

  if (inserted.error?.code === "23505") {
    return { ok: false, status: 409, error: "Namnet är upptaget." };
  }

  if (inserted.error || !inserted.data) {
    throw inserted.error ?? new Error("Kunde inte gå med i rummet.");
  }

  return { ok: true, player: inserted.data };
}

export async function getRoomSnapshot(
  code: string,
  playerId: string | null,
  adminToken: string | null,
): Promise<RoomSnapshot | null> {
  const admin = createAdminClient();
  const room = await admin
    .from("rooms")
    .select("id, code, phase, quiz_id")
    .eq("code", code)
    .maybeSingle();

  if (room.error) {
    throw room.error;
  }

  if (!room.data) {
    return null;
  }

  const [quiz, questions, players, secret] = await Promise.all([
    admin.from("quizzes").select("title").eq("id", room.data.quiz_id).single(),
    admin.from("questions").select("id").eq("quiz_id", room.data.quiz_id),
    admin.from("players").select("id, name").eq("room_id", room.data.id).order("created_at"),
    admin.from("room_secrets").select("admin_token_hash").eq("room_id", room.data.id).maybeSingle(),
  ]);

  if (quiz.error || questions.error || players.error || secret.error) {
    throw quiz.error ?? questions.error ?? players.error ?? secret.error;
  }

  const playerRows = players.data ?? [];
  const you = playerId ? (playerRows.find((player) => player.id === playerId) ?? null) : null;
  const isAdmin = Boolean(
    adminToken && secret.data && adminTokensMatch(adminToken, secret.data.admin_token_hash),
  );

  return {
    roomId: room.data.id,
    code: room.data.code,
    phase: room.data.phase,
    quizTitle: quiz.data.title,
    questionCount: questions.data?.length ?? 0,
    players: playerRows,
    isAdmin,
    you,
  };
}

async function resolveQuiz(
  admin: ReturnType<typeof createAdminClient>,
  quizId: string | null,
): Promise<{ id: string } | { error: string }> {
  if (quizId) {
    const quiz = await admin.from("quizzes").select("id").eq("id", quizId).maybeSingle();
    if (quiz.error) {
      throw quiz.error;
    }
    if (!quiz.data) {
      return { error: "Quizet finns inte." };
    }
    return quiz.data;
  }

  const existing = await admin
    .from("quizzes")
    .select("id")
    .neq("title", "healthcheck")
    .order("created_at")
    .limit(1);

  if (existing.error) {
    throw existing.error;
  }

  if (existing.data?.[0]) {
    return existing.data[0];
  }

  const created = await admin.from("quizzes").insert({ title: "Demo" }).select("id").single();
  if (created.error || !created.data) {
    throw created.error ?? new Error("Kunde inte skapa quizet.");
  }

  return created.data;
}
