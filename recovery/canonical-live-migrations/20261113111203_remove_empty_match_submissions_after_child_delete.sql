create or replace function public.coach_manage_match_child(
  p_child_id bigint,
  p_action text,
  p_availability text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_submission_id bigint;
  v_submission public.match_submissions%rowtype;
  v_fixture_status text;
begin
  if p_action not in ('update_availability','delete_duplicate')
     or (p_action = 'update_availability' and p_availability not in ('available','unavailable','unsure')) then
    return false;
  end if;

  select submission_id into v_submission_id
  from public.match_availability where id = p_child_id;

  if not found then return false; end if;

  select * into v_submission
  from public.match_submissions
  where id = v_submission_id
  for update;

  if not found
     or (v_submission.edit_lock_expires_at is not null and v_submission.edit_lock_expires_at > now()) then
    return false;
  end if;

  select status into v_fixture_status
  from public.match_fixtures where id = v_submission.fixture_id;

  if v_fixture_status is distinct from 'open' then return false; end if;

  if p_action = 'update_availability' then
    update public.match_availability
    set availability = p_availability, updated_at = now()
    where id = p_child_id and submission_id = v_submission_id;
  else
    delete from public.match_availability
    where id = p_child_id and submission_id = v_submission_id;

    if not found then return false; end if;

    -- A parent submission with no remaining children is no longer a response.
    -- Remove it so it cannot appear as responded or as an empty admin record.
    if not exists (
      select 1 from public.match_availability
      where submission_id = v_submission_id
    ) then
      delete from public.match_submissions where id = v_submission_id;
    end if;
  end if;

  return true;
end;
$function$;

revoke all on function public.coach_manage_match_child(bigint,text,text) from public, anon, authenticated;
grant execute on function public.coach_manage_match_child(bigint,text,text) to service_role;