
alter table public.match_submissions
  add column if not exists edit_lock_token_hash text,
  add column if not exists edit_lock_expires_at timestamptz;

create or replace function public.parent_manage_submission_lock(
  p_edit_token_hash text,
  p_lock_token_hash text,
  p_action text
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_submission public.match_submissions%rowtype;
  v_fixture public.match_fixtures%rowtype;
begin
  if p_action not in ('acquire','heartbeat','release')
     or length(coalesce(p_edit_token_hash,'')) <> 64
     or length(coalesce(p_lock_token_hash,'')) <> 64 then
    return false;
  end if;

  select * into v_submission
  from public.match_submissions
  where edit_token_hash = p_edit_token_hash
  for update;

  if not found then return false; end if;

  if p_action = 'release' then
    update public.match_submissions
    set edit_lock_token_hash = null, edit_lock_expires_at = null
    where id = v_submission.id
      and edit_lock_token_hash = p_lock_token_hash;
    return found;
  end if;

  select * into v_fixture
  from public.match_fixtures
  where id = v_submission.fixture_id;

  if not found or v_fixture.status <> 'open'
     or (v_fixture.response_deadline is not null and v_fixture.response_deadline <= now()) then
    return false;
  end if;

  if p_action = 'acquire'
     and v_submission.edit_lock_expires_at > now()
     and v_submission.edit_lock_token_hash is distinct from p_lock_token_hash then
    return false;
  end if;

  if p_action = 'heartbeat'
     and (v_submission.edit_lock_token_hash is distinct from p_lock_token_hash
          or v_submission.edit_lock_expires_at <= now()) then
    return false;
  end if;

  update public.match_submissions
  set edit_lock_token_hash = p_lock_token_hash,
      edit_lock_expires_at = now() + interval '90 seconds'
  where id = v_submission.id;

  return true;
end;
$$;

create or replace function public.parent_update_submission_availability(
  p_edit_token_hash text,
  p_lock_token_hash text,
  p_children jsonb
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_submission public.match_submissions%rowtype;
  v_fixture public.match_fixtures%rowtype;
  v_item jsonb;
  v_count integer := 0;
  v_child_id bigint;
  v_availability text;
begin
  select * into v_submission
  from public.match_submissions
  where edit_token_hash = p_edit_token_hash
  for update;

  if not found
     or v_submission.edit_lock_token_hash is distinct from p_lock_token_hash
     or v_submission.edit_lock_expires_at is null
     or v_submission.edit_lock_expires_at <= now() then
    raise exception 'This response is no longer locked for editing. Please reopen it.';
  end if;

  select * into v_fixture from public.match_fixtures where id = v_submission.fixture_id;
  if not found or v_fixture.status <> 'open'
     or (v_fixture.response_deadline is not null and v_fixture.response_deadline <= now()) then
    raise exception 'This fixture is closed for amendments.';
  end if;

  if jsonb_typeof(p_children) <> 'array'
     or jsonb_array_length(p_children) < 1
     or jsonb_array_length(p_children) > 20 then
    raise exception 'Invalid child updates.';
  end if;

  for v_item in select value from jsonb_array_elements(p_children)
  loop
    v_child_id := (v_item->>'id')::bigint;
    v_availability := v_item->>'availability';

    if v_child_id is null or v_availability not in ('available','unavailable','unsure') then
      raise exception 'Invalid child update.';
    end if;

    update public.match_availability
    set availability = v_availability, updated_at = now()
    where id = v_child_id and submission_id = v_submission.id;

    if not found then
      raise exception 'One or more child entries could not be verified.';
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count <> (select count(distinct (value->>'id')) from jsonb_array_elements(p_children)) then
    raise exception 'Duplicate child entries supplied.';
  end if;

  update public.match_submissions
  set updated_at = now(),
      edit_lock_token_hash = null,
      edit_lock_expires_at = null
  where id = v_submission.id;

  return v_count;
end;
$$;

create or replace function public.coach_manage_match_child(
  p_child_id bigint,
  p_action text,
  p_availability text default null
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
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
    update public.match_availability set availability = p_availability, updated_at = now()
    where id = p_child_id and submission_id = v_submission_id;
  else
    delete from public.match_availability where id = p_child_id and submission_id = v_submission_id;
  end if;

  return found;
end;
$$;

revoke all on function public.parent_manage_submission_lock(text,text,text) from public, anon, authenticated;
revoke all on function public.parent_update_submission_availability(text,text,jsonb) from public, anon, authenticated;
revoke all on function public.coach_manage_match_child(bigint,text,text) from public, anon, authenticated;
grant execute on function public.parent_manage_submission_lock(text,text,text) to service_role;
grant execute on function public.parent_update_submission_availability(text,text,jsonb) to service_role;
grant execute on function public.coach_manage_match_child(bigint,text,text) to service_role;
