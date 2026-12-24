import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const editorCookieName = "qs_editor";

function sessionValue() {
  const password = process.env.EDITOR_PASSWORD;
  if (!password) {
    return null;
  }
  return createHmac("sha256", password).update("editor-ok").digest("base64url");
}

export function passwordsMatch(input: string) {
  const expected = process.env.EDITOR_PASSWORD;
  if (!expected) {
    return false;
  }
  const actualHash = createHash("sha256").update(input).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

export function editorSessionToken() {
  const value = sessionValue();
  if (!value) {
    throw new Error("Saknar EDITOR_PASSWORD");
  }
  return value;
}

export async function hasEditorSession() {
  const expected = sessionValue();
  if (!expected) {
    return false;
  }
  const jar = await cookies();
  const value = jar.get(editorCookieName)?.value;
  if (!value) {
    return false;
  }
  const actual = Buffer.from(value);
  const wanted = Buffer.from(expected);
  if (actual.length !== wanted.length) {
    return false;
  }
  return timingSafeEqual(actual, wanted);
}
