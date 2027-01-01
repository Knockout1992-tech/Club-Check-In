
create or replace function public.revoke_coach_push_subscriptions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if TG_TABLE_NAME = 'approved_users' then
    if TG_OP = 'DELETE' or (TG_OP = 'UPDATE' and OLD.active and not NEW.active) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'installations' then
    if TG_OP = 'DELETE' or (TG_OP = 'UPDATE' and OLD.active and not NEW.active) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where installation_id = OLD.installation_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'installation_user_access' then
    if TG_OP = 'DELETE' or (TG_OP = 'UPDATE' and OLD.active and not NEW.active) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and installation_id = OLD.installation_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'user_role_assignments' then
    if (TG_OP = 'DELETE' and OLD.role_key = 'coach') or
       (TG_OP = 'UPDATE' and OLD.role_key = 'coach' and NEW.role_key <> 'coach') then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and revoked_at is null;
    end if;
  elsif TG_TABLE_NAME = 'user_age_group_assignments' then
    if TG_OP = 'DELETE' and not exists (
      select 1 from public.user_age_group_assignments a where a.person_id = OLD.person_id
    ) then
      update public.coach_push_subscriptions set revoked_at = coalesce(revoked_at, now())
      where person_id = OLD.person_id and revoked_at is null;
    end if;
  end if;

  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$$;
