import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export type HealthCheck = {
  name: string;
  ok: boolean;
  detail: string;
};

export type HealthReport = {
  ok: boolean;
  checks: HealthCheck[];
};

const requiredEnv = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

export async function checkDatabase(): Promise<HealthReport> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const missing = requiredEnv.filter((name) => !process.env[name]);

  if (!url || !anonKey || missing.length > 0) {
    return {
      ok: false,
      checks: [
        {
          name: "Miljövariabler",
          ok: false,
          detail: `Kopiera .env.example till .env.local och fyll i:\n${missing.join("\n")}`,
        },
      ],
    };
  }

  const checks: HealthCheck[] = [
    {
      name: "Miljövariabler",
      ok: true,
      detail: "URL, anon-nyckel och service role är satta.",
    },
  ];

  const admin = createAdminClient();
  const schema = await admin.from("quizzes").select("id").limit(1);

  if (schema.error) {
    checks.push({
      name: "Service role läser quizzes",
      ok: false,
      detail: describeDbError(schema.error.message),
    });
    return { ok: false, checks };
  }

  checks.push({
    name: "Service role läser quizzes",
    ok: true,
    detail: "Tabellen quizzes finns och servernyckeln fungerar.",
  });

  const anon = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const rooms = await anon.from("rooms").select("id").limit(1);

  if (rooms.error) {
    checks.push({
      name: "Anon läser rooms",
      ok: false,
      detail: describeDbError(rooms.error.message),
    });
  } else {
    checks.push({
      name: "Anon läser rooms",
      ok: true,
      detail: "Den publika nyckeln kan läsa rum, som Realtime behöver.",
    });
  }

  checks.push(await checkQuestionsHidden(admin, anon));

  return { ok: checks.every((check) => check.ok), checks };
}

async function checkQuestionsHidden(admin: SupabaseClient, anon: SupabaseClient): Promise<HealthCheck> {
  const name = "Anon ser inga frågor";
  const quiz = await admin.from("quizzes").insert({ title: "healthcheck" }).select("id").single();

  if (quiz.error || !quiz.data) {
    return {
      name,
      ok: false,
      detail: quiz.error ? describeDbError(quiz.error.message) : "Kunde inte skapa testfrågan.",
    };
  }

  const quizId = quiz.data.id;

  try {
    const question = await admin
      .from("questions")
      .insert({
        quiz_id: quizId,
        position: 0,
        type: "video_alternativ",
        step_seconds: 15,
        content: { probe: true },
      })
      .select("id")
      .single();

    if (question.error || !question.data) {
      return {
        name,
        ok: false,
        detail: question.error
          ? describeDbError(question.error.message)
          : "Kunde inte skapa testfrågan.",
      };
    }

    const hidden = await anon.from("questions").select("id").eq("id", question.data.id);

    if (hidden.error) {
      return {
        name,
        ok: true,
        detail: "Anon nekades läsning av questions.",
      };
    }

    if ((hidden.data ?? []).length > 0) {
      return {
        name,
        ok: false,
        detail: "Anon kunde läsa en fråga. RLS eller revoke saknas.",
      };
    }

    return {
      name,
      ok: true,
      detail: "En testfråga syntes inte för anon och togs sedan bort.",
    };
  } finally {
    await admin.from("quizzes").delete().eq("id", quizId);
  }
}

function describeDbError(message: string): string {
  if (/does not exist|schema cache/i.test(message)) {
    return "Tabellen saknas. Kör SQL-migreringen i Supabase.";
  }

  if (/invalid api key|jwt|unauthorized/i.test(message)) {
    return "Nyckeln godtogs inte. Kontrollera anon- och service role-nyckeln.";
  }

  if (/fetch failed|enotfound|network|getaddrinfo/i.test(message)) {
    return "Nådde inte Supabase. Kontrollera NEXT_PUBLIC_SUPABASE_URL.";
  }

  return message;
}
