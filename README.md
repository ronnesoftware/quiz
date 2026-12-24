# Frågesport

Multiplayer-frågesport. Steg 1 är projekt, Supabase-koppling och databasschema.

## Kom igång

1. Skapa ett projekt på [supabase.com](https://supabase.com).
2. Öppna SQL Editor och kör `supabase/migrations/20261217120000_init.sql` en gång.
3. Kopiera `.env.example` till `.env.local` och fyll i Project URL, anon key och service role key från Project Settings → API.
4. Starta appen:

```bash
npm run dev
```

5. Öppna [http://localhost:3000](http://localhost:3000). Alla fyra kontroller ska stå som OK.

`GET /api/health` returnerar samma kontroll som JSON, med status 200 när allt fungerar och 503 annars.
