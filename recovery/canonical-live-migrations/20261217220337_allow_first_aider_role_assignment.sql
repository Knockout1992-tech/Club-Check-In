ALTER TABLE public.user_role_assignments DROP CONSTRAINT IF EXISTS user_role_assignments_role_key_check;
ALTER TABLE public.user_role_assignments
ADD CONSTRAINT user_role_assignments_role_key_check
CHECK (role_key = ANY (ARRAY['coach'::text, 'admin'::text, 'first_aider'::text]));