-- Kör en gång i Supabase SQL Editor.
-- Skapar quiz, frågor, rum, spelare och svar.
-- Anon får bara läsa rooms och players. Frågor, svar och admin-token är stängda.

create extension if not exists pgcrypto;

create type question_type as enum (
  'video_alternativ',
  'bilder_text',
  'steg_pa_sparet',
  'musik'
);

create type room_phase as enum ('lobby', 'question', 'reveal', 'finished');

create table quizzes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references quizzes (id) on delete cascade,
  position int not null check (position >= 0),
  type question_type not null,
  step_seconds int not null default 15 check (step_seconds between 1 and 780),
  content jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quiz_id, position)
);

create table rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (code ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$'),
  quiz_id uuid not null references quizzes (id),
  phase room_phase not null default 'lobby',
  question_index int not null default 0 check (question_index >= 0),
  question_started_at timestamptz,
  player_view jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table room_secrets (
  room_id uuid primary key references rooms (id) on delete cascade,
  admin_token_hash text not null
);

create table players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 20),
  name_key text generated always as (lower(btrim(name))) stored,
  score int not null default 0 check (score >= 0),
  score_reached_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (room_id, name_key)
);

create table answers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms (id) on delete cascade,
  player_id uuid not null references players (id) on delete cascade,
  question_id uuid not null references questions (id),
  submitted_at timestamptz not null default now(),
  step_number int not null check (step_number between 1 and 5),
  answer_text text not null,
  is_correct boolean not null,
  points int not null check (points between 0 and 100),
  unique (player_id, question_id)
);

create index players_room_id_idx on players (room_id);
create index answers_room_question_idx on answers (room_id, question_id);
create index questions_quiz_position_idx on questions (quiz_id, position);

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger quizzes_updated_at
  before update on quizzes
  for each row execute function set_updated_at();

create trigger questions_updated_at
  before update on questions
  for each row execute function set_updated_at();

create trigger rooms_updated_at
  before update on rooms
  for each row execute function set_updated_at();

alter table quizzes enable row level security;
alter table questions enable row level security;
alter table rooms enable row level security;
alter table room_secrets enable row level security;
alter table players enable row level security;
alter table answers enable row level security;

create policy rooms_select_anon on rooms
  for select to anon using (true);

create policy players_select_anon on players
  for select to anon using (true);

revoke all on quizzes, questions, room_secrets, answers from anon, authenticated;
grant select on rooms, players to anon;
grant all on quizzes, questions, rooms, room_secrets, players, answers to service_role;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'players'
  ) then
    alter publication supabase_realtime add table public.players;
  end if;
end $$;
