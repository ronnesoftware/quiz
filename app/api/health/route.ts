import { checkDatabase } from "@/lib/supabase/health";

export async function GET() {
  const report = await checkDatabase();
  return Response.json(report, { status: report.ok ? 200 : 503 });
}
