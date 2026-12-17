-- Migration 024: remove permissive policies that bypass per-user RLS
--
-- 002 created "Allow all on applications" (FOR ALL USING (true)) and no later
-- migration dropped it. Postgres ORs permissive policies, so it overrode the
-- per-user policies from 010: anyone holding the public anon key could read,
-- edit and delete every user's applications without signing in.
--
-- job_posts kept a public SELECT (USING (true)) from 001/010, which exposed every
-- user's saved vacancies and AI match results to anonymous requests. The app
-- only ever reads a user's own job_posts (lib/supabase.ts filters by user_id),
-- and n8n / server jobs use the service role, which bypasses RLS.

DROP POLICY IF EXISTS "Allow all on applications" ON public.applications;

DROP POLICY IF EXISTS "public_read_job_posts" ON public.job_posts;
DROP POLICY IF EXISTS "Users can read their own job posts" ON public.job_posts;
CREATE POLICY "Users can read their own job posts"
  ON public.job_posts
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
