"use client";

import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();

  async function logout() {
    await fetch("/api/editor/logout", { method: "POST" });
    router.push("/redigera");
    router.refresh();
  }

  return (
    <button type="button" onClick={() => void logout()} className="text-sm font-semibold underline">
      Logga ut
    </button>
  );
}
