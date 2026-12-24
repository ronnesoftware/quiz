-- Lägger tre exempelfrågor i det äldsta quizet som heter Demo,
-- om det quizet inte redan har frågor. Kör en gång i SQL Editor.

with demo as (
  select id
  from quizzes
  where title = 'Demo'
  order by created_at
  limit 1
)
insert into questions (quiz_id, position, type, step_seconds, content)
select demo.id, seed.position, seed.type::question_type, seed.step_seconds, seed.content
from demo
cross join (
  values
    (
      0,
      'video_alternativ',
      30,
      '{
        "prompt": "Vilken låt är det?",
        "videoUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "options": ["Never Gonna Give You Up", "Billie Jean", "Smells Like Teen Spirit", "Bohemian Rhapsody"],
        "correctIndex": 0
      }'::jsonb
    ),
    (
      1,
      'bilder_text',
      15,
      '{
        "prompt": "Vilken stad?",
        "images": [
          "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9c/Paris_Metro_sign.jpg/960px-Paris_Metro_sign.jpg",
          "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a8/Tour_Eiffel_Wikimedia_Commons.jpg/960px-Tour_Eiffel_Wikimedia_Commons.jpg"
        ],
        "imagePoints": [10, 8],
        "acceptedAnswers": ["paris", "paris frankrike"],
        "facit": "Paris"
      }'::jsonb
    ),
    (
      2,
      'steg_pa_sparet',
      15,
      '{
        "prompt": "Vem söker vi?",
        "answerMode": "fritext",
        "clues": [
          "Tonsatt av en österrikare på 1700-talet",
          "Figaro och Trollflöjten",
          "Förnamnen Wolfgang Amadeus"
        ],
        "acceptedAnswers": ["mozart", "wolfgang amadeus mozart", "w. a. mozart"],
        "facit": "Wolfgang Amadeus Mozart"
      }'::jsonb
    )
) as seed(position, type, step_seconds, content)
where not exists (
  select 1 from questions where questions.quiz_id = demo.id
);
