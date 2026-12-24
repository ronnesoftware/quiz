import { createAdminClient } from "@/lib/supabase/admin";
import { CreateRoomForm } from "@/components/home/create-room-form";

export async function CreateRoom() {
  const admin = createAdminClient();
  const quizzes = await admin
    .from("quizzes")
    .select("id, title")
    .neq("title", "healthcheck")
    .order("created_at");

  if (quizzes.error) {
    throw quizzes.error;
  }

  return <CreateRoomForm quizzes={quizzes.data ?? []} />;
}
