import { NextResponse } from "next/server";
import { editorGuard } from "@/lib/editor/guard";
import { storageObjectPath } from "@/lib/media/ref";
import { signedMediaUrl } from "@/lib/media/server";

export async function GET(request: Request) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }

  const ref = new URL(request.url).searchParams.get("ref") ?? "";
  if (!storageObjectPath(ref)) {
    return NextResponse.json({ error: "Filen finns inte." }, { status: 404 });
  }

  try {
    const url = await signedMediaUrl(ref, 60 * 30);
    return NextResponse.json({ url });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte öppna filen." }, { status: 500 });
  }
}
