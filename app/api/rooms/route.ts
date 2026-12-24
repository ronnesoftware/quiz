import { NextResponse } from "next/server";
import { adminCookieName } from "@/lib/game/storage";
import { createRoom } from "@/lib/game/rooms";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  let quizId: string | null = null;

  try {
    const body = (await request.json()) as { quizId?: unknown };
    if (body.quizId != null) {
      if (typeof body.quizId !== "string" || !uuidPattern.test(body.quizId)) {
        return NextResponse.json({ error: "Quizet finns inte." }, { status: 400 });
      }
      quizId = body.quizId;
    }
  } catch {
    quizId = null;
  }

  try {
    const result = await createRoom(quizId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const response = NextResponse.json({
      code: result.code,
      adminToken: result.adminToken,
    });
    response.cookies.set(adminCookieName(result.code), result.adminToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      secure: process.env.NODE_ENV === "production",
    });
    return response;
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte skapa rummet." }, { status: 500 });
  }
}
