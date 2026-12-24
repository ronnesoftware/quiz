import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { mediaBucket, storageObjectPath } from "@/lib/media/ref";

const imageTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const videoTypes: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

const audioTypes: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
};

export const imageMaxBytes = 8 * 1024 * 1024;
export const videoMaxBytes = 50 * 1024 * 1024;
export const audioMaxBytes = 25 * 1024 * 1024;

const allowedMimeTypes = [...Object.keys(imageTypes), ...Object.keys(videoTypes), ...Object.keys(audioTypes)];

export function uploadSpec(kind: unknown, contentType: unknown, byteSize: unknown, fileName?: unknown) {
  if (kind !== "image" && kind !== "video" && kind !== "audio") {
    return { ok: false as const, error: "Välj bild, video eller ljud." };
  }
  if (typeof byteSize !== "number" || !Number.isFinite(byteSize)) {
    return { ok: false as const, error: "Filen gick inte att läsa." };
  }

  const resolvedType =
    typeof contentType === "string" && contentType
      ? contentType
      : mimeFromName(typeof fileName === "string" ? fileName : "", kind);
  const extension =
    kind === "image" ? imageTypes[resolvedType] : kind === "video" ? videoTypes[resolvedType] : audioTypes[resolvedType];
  if (!extension) {
    return {
      ok: false as const,
      error:
        kind === "image"
          ? "Bilden måste vara JPG, PNG, WEBP eller GIF."
          : kind === "video"
            ? "Videon måste vara MP4, WEBM eller MOV."
            : "Ljudfilen måste vara MP3, WAV, OGG, M4A, AAC eller WEBM.",
    };
  }

  const maxBytes = kind === "image" ? imageMaxBytes : kind === "video" ? videoMaxBytes : audioMaxBytes;
  if (byteSize <= 0 || byteSize > maxBytes) {
    return {
      ok: false as const,
      error:
        kind === "image"
          ? "Bilden får vara högst 8 MB."
          : kind === "video"
            ? "Videon får vara högst 50 MB."
            : "Ljudfilen får vara högst 25 MB.",
    };
  }

  const folder = kind === "image" ? "images" : kind === "video" ? "videos" : "audio";
  return {
    ok: true as const,
    contentType: resolvedType,
    path: `${folder}/${crypto.randomUUID()}.${extension}`,
  };
}

function mimeFromName(fileName: string, kind: "image" | "video" | "audio") {
  const lower = fileName.toLowerCase();
  if (kind === "image") {
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".gif")) return "image/gif";
  } else if (kind === "video") {
    if (lower.endsWith(".mp4")) return "video/mp4";
    if (lower.endsWith(".webm")) return "video/webm";
    if (lower.endsWith(".mov")) return "video/quicktime";
  } else {
    if (lower.endsWith(".mp3")) return "audio/mpeg";
    if (lower.endsWith(".wav")) return "audio/wav";
    if (lower.endsWith(".ogg")) return "audio/ogg";
    if (lower.endsWith(".m4a")) return "audio/mp4";
    if (lower.endsWith(".aac")) return "audio/aac";
    if (lower.endsWith(".webm")) return "audio/webm";
  }
  return "";
}

let bucketReady: Promise<void> | null = null;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function ensureMediaBucket() {
  if (!bucketReady) {
    bucketReady = createBucketIfNeeded().catch((error) => {
      bucketReady = null;
      throw error;
    });
  }
  return bucketReady;
}

async function createBucketIfNeeded() {
  const admin = createAdminClient();
  const existing = await admin.storage.getBucket(mediaBucket);
  if (existing.data) {
    const updated = await admin.storage.updateBucket(mediaBucket, {
      public: false,
      fileSizeLimit: videoMaxBytes,
      allowedMimeTypes,
    });
    if (updated.error) {
      throw updated.error;
    }
    return;
  }

  const created = await admin.storage.createBucket(mediaBucket, {
    public: false,
    fileSizeLimit: videoMaxBytes,
    allowedMimeTypes,
  });

  if (created.error && !/already exists/i.test(created.error.message)) {
    throw created.error;
  }
}

export async function createUploadTicket(path: string) {
  await ensureMediaBucket();
  const admin = createAdminClient();
  const signed = await admin.storage.from(mediaBucket).createSignedUploadUrl(path);
  if (signed.error || !signed.data) {
    throw signed.error ?? new Error("Kunde inte förbereda uppladdningen.");
  }
  return signed.data;
}

export async function signedMediaUrl(value: string, expiresIn = 60 * 60 * 6) {
  const path = storageObjectPath(value);
  if (!path) {
    return value;
  }

  const cacheKey = `${path}:${expiresIn}`;
  const cached = signedUrlCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  await ensureMediaBucket();
  const admin = createAdminClient();
  const signed = await admin.storage.from(mediaBucket).createSignedUrl(path, expiresIn);
  if (signed.error || !signed.data?.signedUrl) {
    throw signed.error ?? new Error("Kunde inte öppna filen.");
  }

  signedUrlCache.set(cacheKey, {
    url: signed.data.signedUrl,
    expiresAt: Date.now() + expiresIn * 1000,
  });
  return signed.data.signedUrl;
}
