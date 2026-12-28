import Link from "next/link";
import { JoinRoomForm } from "@/components/home/join-room-form";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-5 py-10">
      <header className="flex flex-col gap-2 text-center">
        <p className="text-sm font-semibold tracking-[0.28em] text-accent uppercase">Quizkväll</p>
        <h1 className="font-display text-5xl font-semibold tracking-tight">Frågesport</h1>
      </header>
      <JoinRoomForm />
      <Link
        href="/skapa"
        className="flex h-12 items-center justify-center rounded-2xl border border-foreground/20 bg-foreground/8 font-semibold"
      >
        Skapa nytt rum
      </Link>
      <Link href="/redigera" className="text-center text-sm font-semibold underline">
        Redigera quiz
      </Link>
    </main>
  );
}
