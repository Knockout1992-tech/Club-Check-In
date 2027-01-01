
update public.approved_users
set name = 'System Admin'
where person_id = 'MAIN-001'
  and protected_user = true;

create or replace function public.get_personal_pin_login_status(supplied_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    matched_count integer;
    matched_user record;
begin
    if supplied_name is null or length(trim(supplied_name)) = 0 then
        return jsonb_build_object('success', false, 'message', 'Enter your name.');
    end if;

    select count(*) into matched_count
    from public.approved_users u
    where u.active = true
      and lower(trim(u.name)) = lower(trim(supplied_name));

    if matched_count <> 1 then
        return jsonb_build_object('success', false, 'message', 'Name not recognised. Check the name or contact an Admin.');
    end if;

    select u.person_id, u.name, u.protected_user
      into matched_user
    from public.approved_users u
    where u.active = true
      and lower(trim(u.name)) = lower(trim(supplied_name))
    limit 1;

    if matched_user.protected_user then
        return jsonb_build_object(
            'success', true,
            'person_id', matched_user.person_id,
            'display_name', matched_user.name,
            'protected_user', true,
            'pin_setup_required', false
        );
    end if;

    return jsonb_build_object(
        'success', true,
        'person_id', matched_user.person_id,
        'display_name', matched_user.name,
        'protected_user', false,
        'pin_setup_required', not exists (
            select 1 from public.user_pin_credentials c
            where c.person_id = matched_user.person_id
        )
    );
end;
$$;

revoke all on function public.get_personal_pin_login_status(text) from public;
grant execute on function public.get_personal_pin_login_status(text) to anon, authenticated;

revoke all on function public.get_personal_pin_login_users() from public, anon, authenticated;
