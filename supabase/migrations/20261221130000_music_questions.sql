-- Lägg till frågetypen Musik och tillåt längre speltid för hela ljudfiler.
-- Kör en gång i Supabase SQL Editor.

alter type question_type add value if not exists 'musik';

do $$
declare
  constraint_name text;
begin
  select conname into constraint_name
  from pg_constraint
  where conrelid = 'public.questions'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%step_seconds%';

  if constraint_name is not null then
    execute format('alter table public.questions drop constraint %I', constraint_name);
  end if;
end $$;

alter table public.questions
  add constraint questions_step_seconds_check check (step_seconds between 1 and 780);

update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/ogg',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/aac',
    'audio/webm'
  ]
where id = 'quiz-media';
