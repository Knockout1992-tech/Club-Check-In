
revoke all on function public.authenticate_user_pin(text,text,text) from public;
grant execute on function public.authenticate_user_pin(text,text,text) to anon, authenticated;
revoke all on function public.get_personal_pin_login_users() from public;
grant execute on function public.get_personal_pin_login_users() to anon, authenticated;
revoke all on function public.complete_personal_pin_setup(text,text,text,text) from public;
grant execute on function public.complete_personal_pin_setup(text,text,text,text) to anon, authenticated;
