-- Tighten unnecessary public-role privileges without changing the app's custom PIN/session model.
-- All callers of _verify_first_aider_session(text) are SECURITY DEFINER functions
-- with an empty search_path, so this helper is internal-only.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE MAINTAIN, REFERENCES, TRIGGER, TRUNCATE ON TABLES
  FROM anon, authenticated;

REVOKE MAINTAIN, REFERENCES, TRIGGER, TRUNCATE
  ON TABLE public.first_aid_bag_contents,
         public.first_aid_master_contents
  FROM anon, authenticated;

REVOKE ALL
  ON FUNCTION public._verify_first_aider_session(text)
  FROM PUBLIC, anon, authenticated;

-- The following two indexes were verified to be identical partial unique indexes.
-- Retain the explicitly named active-assignment index.
DROP INDEX IF EXISTS public.first_aid_one_current_bag_per_age_group;
