REVOKE ALL ON FUNCTION public.get_installation_login_users(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_installation_login_users(text) FROM anon;
REVOKE ALL ON FUNCTION public.get_installation_login_users(text) FROM authenticated;