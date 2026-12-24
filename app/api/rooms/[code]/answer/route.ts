import { NextResponse } from "next/server";
import { normalizeRoomCode } from "@/lib/game/code";
import { submitAnswer } from "@/lib/game/play";
import { readRoomAccess } from "@/lib/game/request-access";

type RouteContext = { params: Promise<{ code: string }> };

export async function POST(request: Request, context: RouteContext) {
  const code = normalizeRoomCode((await context.params).code);
  if (!code) {
    return NextResponse.json({ error: "Rumskoden består av 4 tecken." }, { status: 400 });
  }
  let choice: number | undefined;
  let text: string | undefined;
  try {
    const body = (await request.json()) as { choice?: unknown; text?: unknown };
    if (body.choice !== undefined) {
      choice = Number(body.choice);
    }
    if (typeof body.text === "string") {
      text = body.text;
    }
  } catch {
    return NextResponse.json({ error: "Svaret gick inte att läsa." }, { status: 400 });
  }
  const { playerId } = await readRoomAccess(request, code);
  try {
    const result = await submitAnswer(code, playerId, { choice, text });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ accepted: result.accepted, reason: result.reason ?? null });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte spara svaret." }, { status: 500 });
  }
}
