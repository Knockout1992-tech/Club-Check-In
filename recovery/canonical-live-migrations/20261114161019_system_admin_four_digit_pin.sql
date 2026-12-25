
create or replace function public.change_system_admin_pin(current_system_admin_pin text,new_system_admin_pin text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 if not public._verify_system_admin_pin(current_system_admin_pin) then
  raise exception 'Current System Admin PIN incorrect or temporarily locked';
 end if;
 if new_system_admin_pin is null
    or new_system_admin_pin !~ '^[0-9]{4}$'
    or new_system_admin_pin in ('1111','1234','0000','2222','3333','4444','5555','6666','7777','8888','9999') then
  raise exception 'Choose a new four-digit PIN. Avoid obvious sequences or repeated digits.';
 end if;
 update public.system_admin_credentials
 set pin_hash=extensions.crypt(new_system_admin_pin,extensions.gen_salt('bf',12)),
     must_change_pin=false,failed_attempts=0,locked_until=null,updated_at=now()
 where singleton=true;
 insert into public.system_admin_audit_log(event_type,outcome)
 values('system_admin_pin_changed','success');
 return true;
end $$;
revoke all on function public.change_system_admin_pin(text,text) from public,anon,authenticated;
grant execute on function public.change_system_admin_pin(text,text) to anon,authenticated;
