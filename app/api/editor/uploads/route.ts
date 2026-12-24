import { NextResponse } from "next/server";
import { editorGuard } from "@/lib/editor/guard";
import { storedMediaRef } from "@/lib/media/ref";
import { createUploadTicket, uploadSpec } from "@/lib/media/server";

export async function POST(request: Request) {
  const denied = await editorGuard();
  if (denied) {
    return denied;
  }

  let body: { kind?: unknown; contentType?: unknown; byteSize?: unknown; fileName?: unknown };
  try {
    body = (await request.json()) as {
      kind?: unknown;
      contentType?: unknown;
      byteSize?: unknown;
      fileName?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "Filen gick inte att läsa." }, { status: 400 });
  }

  const spec = uploadSpec(body.kind, body.contentType, body.byteSize, body.fileName);
  if (!spec.ok) {
    return NextResponse.json({ error: spec.error }, { status: 400 });
  }

  try {
    const ticket = await createUploadTicket(spec.path);
    return NextResponse.json({
      path: ticket.path,
      token: ticket.token,
      ref: storedMediaRef(ticket.path),
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Kunde inte förbereda uppladdningen." }, { status: 500 });
  }
}
