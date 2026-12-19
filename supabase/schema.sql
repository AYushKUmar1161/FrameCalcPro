-- ============================================================
-- FRAMECALCPRO - SUPABASE POSTGRESQL SCHEMA
-- Run this in the Supabase SQL Editor. It is safe to run more than once.
--
-- Each project is stored as ONE JSON document per user. The app creates
-- its own text ids (they are not UUIDs), so the primary key is
-- (user_id, id): two users can never collide or overwrite each other.
--
-- Earlier versions of this file created `projects`, `walls` and `openings`
-- tables with UUID ids. The app could never write to those (its ids are not
-- UUIDs) and no longer uses them. They are left untouched here; drop them
-- yourself if they exist and are empty.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.project_documents (
  user_id    UUID        NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id         TEXT        NOT NULL CHECK (char_length(id) BETWEEN 1 AND 200),
  name       TEXT        NOT NULL,
  data       JSONB       NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS project_documents_user_updated_idx
  ON public.project_documents (user_id, updated_at DESC);

-- ============================================================
-- ROW LEVEL SECURITY
-- A signed-in user can read and write only rows whose user_id is their own.
-- Anonymous (signed-out) requests match no policy and get nothing.
-- ============================================================

ALTER TABLE public.project_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_documents FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.project_documents FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_documents TO authenticated;

DROP POLICY IF EXISTS "project_documents_select_own" ON public.project_documents;
CREATE POLICY "project_documents_select_own"
  ON public.project_documents FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "project_documents_insert_own" ON public.project_documents;
CREATE POLICY "project_documents_insert_own"
  ON public.project_documents FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "project_documents_update_own" ON public.project_documents;
CREATE POLICY "project_documents_update_own"
  ON public.project_documents FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "project_documents_delete_own" ON public.project_documents;
CREATE POLICY "project_documents_delete_own"
  ON public.project_documents FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
