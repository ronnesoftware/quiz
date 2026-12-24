import { checkDatabase } from "@/lib/supabase/health";

export async function DatabaseStatus() {
  const report = await checkDatabase();

  return (
    <section className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {report.checks.map((check) => (
          <li key={check.name} className="rounded-2xl border border-foreground/10 px-4 py-3">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-base font-semibold">{check.name}</h2>
              <span className="text-sm font-semibold tracking-wide">
                {check.ok ? "OK" : "Fel"}
              </span>
            </div>
            <p className="mt-1 text-sm leading-6 whitespace-pre-line text-foreground/70">
              {check.detail}
            </p>
          </li>
        ))}
      </ul>
      <p className="text-sm leading-6 text-foreground/70">
        {report.ok
          ? "Kopplingen fungerar. Nästa steg är att skapa rum och lobby."
          : "Åtgärda punkterna som är märkta Fel och ladda om sidan."}
      </p>
    </section>
  );
}
