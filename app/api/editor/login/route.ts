import { NextResponse } from "next/server";
import { editorCookieName, editorSessionToken, passwordsMatch } from "@/lib/auth/editor-session";

export async function POST(request: Request) {
  if (!process.env.EDITOR_PASSWORD) {
    return NextResponse.json({ error: "EDITOR_PASSWORD saknas." }, { status: 500 });
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Fel lösenord." }, { status: 401 });
  }

  if (!passwordsMatch(password)) {
    return NextResponse.json({ error: "Fel lösenord." }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(editorCookieName, editorSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}
