import { getBrowserSupabase } from "@/lib/supabase/browser";
import { mediaBucket } from "@/lib/media/ref";

export async function uploadEditorFile(file: File, kind: "image" | "video" | "audio") {
  const start = await fetch("/api/editor/uploads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind,
      contentType: file.type,
      byteSize: file.size,
      fileName: file.name,
    }),
  });
  const ticket = (await start.json()) as { path?: string; token?: string; ref?: string; error?: string };
  if (!start.ok || !ticket.path || !ticket.token || !ticket.ref) {
    throw new Error(ticket.error ?? "Kunde inte starta uppladdningen.");
  }

  const uploaded = await getBrowserSupabase()
    .storage.from(mediaBucket)
    .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });

  if (uploaded.error) {
    throw new Error("Kunde inte ladda upp filen.");
  }

  return ticket.ref;
}

export async function readAudioDurationSeconds(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const audio = new Audio();
      audio.preload = "metadata";
      const finish = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          resolve(audio.duration);
          return;
        }
        reject(new Error("Kunde inte läsa ljudfilens längd."));
      };
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          finish();
          return;
        }
        audio.ondurationchange = finish;
        audio.currentTime = 1e101;
      };
      audio.onerror = () => reject(new Error("Kunde inte läsa ljudfilen."));
      audio.src = url;
    });
    const seconds = Math.ceil(duration);
    if (seconds < 1 || seconds > 600) {
      throw new Error("Ljudfilen måste vara mellan 1 och 600 sekunder.");
    }
    return seconds;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function previewMediaUrl(ref: string) {
  if (!ref.startsWith("storage:")) {
    return ref;
  }
  const response = await fetch(`/api/editor/media?ref=${encodeURIComponent(ref)}`);
  const body = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !body.url) {
    throw new Error(body.error ?? "Kunde inte visa filen.");
  }
  return body.url;
}
