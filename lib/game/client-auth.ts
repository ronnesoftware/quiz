import { adminStorageKey, playerStorageKey } from "@/lib/game/storage";

export function roomHeaders(code: string) {
  const headers = new Headers();
  const playerId = localStorage.getItem(playerStorageKey(code));
  const adminToken = localStorage.getItem(adminStorageKey(code));
  if (playerId) {
    headers.set("x-player-id", playerId);
  }
  if (adminToken) {
    headers.set("authorization", `Bearer ${adminToken}`);
  }
  return headers;
}
