
create or replace function public.verify_access_code(
  supplied_code text,
  code_type text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored_hash text;
begin
  if supplied_code is null or code_type is null then return false; end if;
  if code_type = 'coach' then
    select coach_access_code_hash into stored_hash from public.club_settings where id=1;
  elsif code_type = 'senior' then
    select senior_access_code_hash into stored_hash from public.club_settings where id=1;
  else
    return false;
  end if;
  if stored_hash is null then return false; end if;
  return extensions.crypt(supplied_code, stored_hash) = stored_hash;
end;
$function$;

revoke execute on function public.verify_access_code(text,text) from public, anon, authenticated;

create or replace function public.verify_access_code_for_installation(
  supplied_code text,
  code_type text,
  supplied_installation_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored_hash text;
  v_attempts public.installation_access_attempts%rowtype;
begin
  if supplied_code is null or code_type not in ('coach','senior')
     or supplied_installation_id is null or btrim(supplied_installation_id) = '' then
    return false;
  end if;

  insert into public.installation_access_attempts (installation_id)
  values (supplied_installation_id)
  on conflict (installation_id) do nothing;

  select * into v_attempts
  from public.installation_access_attempts
  where installation_id = supplied_installation_id
  for update;

  if v_attempts.pin_locked_at is not null then return false; end if;

  if code_type = 'coach' then
    select coach_access_code_hash into stored_hash from public.club_settings where id=1;
  else
    select senior_access_code_hash into stored_hash from public.club_settings where id=1;
  end if;

  if stored_hash is null then return false; end if;

  if extensions.crypt(supplied_code, stored_hash) = stored_hash then
    update public.installation_access_attempts
    set pin_failed_attempts=0, updated_at=now()
    where installation_id=supplied_installation_id;
    return true;
  end if;

  update public.installation_access_attempts
  set pin_failed_attempts=pin_failed_attempts+1,
      pin_locked_at=case when pin_failed_attempts+1 >= 5 then now() else null end,
      updated_at=now()
  where installation_id=supplied_installation_id;
  return false;
end;
$function$;

grant execute on function public.verify_access_code_for_installation(text,text,text) to anon, authenticated;

create or replace function public.get_installation_access_lock_status(supplied_installation_id text)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select coalesce((
    select pin_locked_at is not null
    from public.installation_access_attempts
    where installation_id = supplied_installation_id
  ), false);
$function$;

revoke all on function public.get_installation_access_lock_status(text) from public;
grant execute on function public.get_installation_access_lock_status(text) to anon, authenticated;
