-- Keep dedicated live API isolation fixtures out of normal club parent lists.
-- The accounts remain enabled and can still authenticate for the read-only test.
ALTER TABLE public.match_parent_access
  ADD COLUMN IF NOT EXISTS is_test_account boolean NOT NULL DEFAULT false;

UPDATE public.match_parent_access
SET is_test_account = true,
    updated_at = now()
WHERE id IN (22, 23);
