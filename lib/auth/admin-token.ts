import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function createAdminToken() {
  return randomBytes(32).toString("base64url");
}

export function hashAdminToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function adminTokensMatch(token: string, expectedHash: string) {
  const actual = Buffer.from(hashAdminToken(token));
  const expected = Buffer.from(expectedHash);
  if (actual.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(actual, expected);
}
