import { NextResponse } from "next/server";
import { editorCookieName } from "@/lib/auth/editor-session";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(editorCookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
