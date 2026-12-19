# Database

`migrations/` is the exact list of migrations applied to the production project (`rizfgfptsdeihozgwgee`), exported from
`supabase_migrations.schema_migrations` on 2026-12-19. File names match the applied versions, so `supabase db push`
and `supabase migration list` line up with production.

Add new changes as new files here **and** apply them with the same name, so the two never drift apart again.
The pre-2026-12-19 hand-written files were replaced; they described the same changes under different names.
