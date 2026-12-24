-- Tillåt valfria poäng per bild, 0–100.
alter table answers drop constraint if exists answers_points_check;
alter table answers add constraint answers_points_check check (points between 0 and 100);
