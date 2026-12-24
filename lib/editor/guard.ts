import "server-only";

import { NextResponse } from "next/server";
import { hasEditorSession } from "@/lib/auth/editor-session";

export async function editorGuard() {
  if (!process.env.EDITOR_PASSWORD) {
    return NextResponse.json({ error: "EDITOR_PASSWORD saknas." }, { status: 500 });
  }
  if (!(await hasEditorSession())) {
    return NextResponse.json({ error: "Logga in igen." }, { status: 401 });
  }
  return null;
}
