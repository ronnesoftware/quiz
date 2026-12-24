-- Musikfrågor kan ha svarstid efter att ljudet tagit slut.
-- Total tid = ljudets längd + extra sekunder, högst 780.
-- Kör en gång i Supabase SQL Editor om musikfrågor redan är tillagda.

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
