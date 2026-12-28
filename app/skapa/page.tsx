import Link from "next/link";
import { Suspense } from "react";
import { CreateRoom } from "@/components/home/create-room";

export default function CreateRoomPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 px-5 py-10">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-semibold tracking-wide text-foreground/70">Nytt rum</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Välj quiz</h1>
        <p className="text-base leading-7 text-foreground/75">
          Du blir admin för rummet. Öppna TV-vyn och starta spelet när kompisarna har gått med.
        </p>
      </header>
      <Suspense fallback={<p className="text-base">Hämtar quiz…</p>}>
        <CreateRoom />
      </Suspense>
      <Link href="/" className="text-sm font-semibold underline">
        Till startsidan
      </Link>
    </main>
  );
}
