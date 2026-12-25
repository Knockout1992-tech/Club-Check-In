
create table if not exists public.installation_access_attempts (
  installation_id text primary key,
  initial_failed_attempts integer not null default 0 check (initial_failed_attempts >= 0),
  initial_locked_until timestamptz,
  pin_failed_attempts integer not null default 0 check (pin_failed_attempts >= 0),
  pin_locked_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.installation_access_attempts enable row level security;
revoke all on table public.installation_access_attempts from public, anon, authenticated;

create or replace function public.initialise_installation(
  supplied_code text,
  supplied_name text,
  supplied_installation_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored_hash text;
  matched_person_id text;
  existing_installation boolean;
  v_attempts public.installation_access_attempts%rowtype;
begin
  if supplied_code is null or btrim(supplied_code) = ''
     or supplied_name is null or btrim(supplied_name) = ''
     or supplied_installation_id is null or btrim(supplied_installation_id) = '' then
    return null;
  end if;

  insert into public.installation_access_attempts (installation_id)
  values (supplied_installation_id)
  on conflict (installation_id) do nothing;

  select * into v_attempts
  from public.installation_access_attempts
  where installation_id = supplied_installation_id
  for update;

  if v_attempts.initial_locked_until is not null then
    if v_attempts.initial_locked_until > now() then
      return 'LOCKED';
    end if;

    update public.installation_access_attempts
    set initial_failed_attempts = 0,
        initial_locked_until = null,
        updated_at = now()
    where installation_id = supplied_installation_id;
  end if;

  select initial_download_code_hash into stored_hash
  from public.club_settings where id = 1;

  if stored_hash is null then
    return null;
  end if;

  if extensions.crypt(supplied_code, stored_hash) <> stored_hash then
    update public.installation_access_attempts
    set initial_failed_attempts = initial_failed_attempts + 1,
        initial_locked_until = case
          when initial_failed_attempts + 1 >= 5 then now() + interval '10 minutes'
          else null
        end,
        updated_at = now()
    where installation_id = supplied_installation_id
    returning initial_locked_until into v_attempts.initial_locked_until;

    if v_attempts.initial_locked_until is not null then
      return 'LOCKED';
    end if;
    return null;
  end if;

  update public.installation_access_attempts
  set initial_failed_attempts = 0,
      initial_locked_until = null,
      updated_at = now()
  where installation_id = supplied_installation_id;

  select person_id into matched_person_id
  from public.approved_users
  where active = true
    and lower(btrim(name)) = lower(btrim(supplied_name))
  limit 1;

  if matched_person_id is null then
    return null;
  end if;

  select exists (
    select 1 from public.installations
    where person_id = matched_person_id and active = true
  ) into existing_installation;

  if existing_installation then
    return 'ALREADY_INSTALLED';
  end if;

  insert into public.installations (
    installation_id, person_id, active, last_seen_at
  ) values (
    supplied_installation_id, matched_person_id, true, now()
  );

  return matched_person_id;
end;
$function$;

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
  v_installation_id text;
  v_attempts public.installation_access_attempts%rowtype;
begin
  if supplied_code is null or code_type is null then
    return false;
  end if;

  if code_type not in ('coach', 'senior') then
    return false;
  end if;

  begin
    v_installation_id :=
      nullif(current_setting('request.headers', true)::jsonb ->> 'x-installation-id', '');
  exception when others then
    v_installation_id := null;
  end;

  if v_installation_id is null then
    return false;
  end if;

  insert into public.installation_access_attempts (installation_id)
  values (v_installation_id)
  on conflict (installation_id) do nothing;

  select * into v_attempts
  from public.installation_access_attempts
  where installation_id = v_installation_id
  for update;

  if v_attempts.pin_locked_at is not null then
    return false;
  end if;

  if code_type = 'coach' then
    select coach_access_code_hash into stored_hash
    from public.club_settings where id = 1;
  else
    select senior_access_code_hash into stored_hash
    from public.club_settings where id = 1;
  end if;

  if stored_hash is null then
    return false;
  end if;

  if extensions.crypt(supplied_code, stored_hash) = stored_hash then
    update public.installation_access_attempts
    set pin_failed_attempts = 0, updated_at = now()
    where installation_id = v_installation_id;
    return true;
  end if;

  update public.installation_access_attempts
  set pin_failed_attempts = pin_failed_attempts + 1,
      pin_locked_at = case
        when pin_failed_attempts + 1 >= 5 then now()
        else null
      end,
      updated_at = now()
  where installation_id = v_installation_id;

  return false;
end;
$function$;

create or replace function public.get_installation_access_lock_status()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_installation_id text;
  v_locked boolean;
begin
  begin
    v_installation_id :=
      nullif(current_setting('request.headers', true)::jsonb ->> 'x-installation-id', '');
  exception when others then
    v_installation_id := null;
  end;

  if v_installation_id is null then
    return false;
  end if;

  select (pin_locked_at is not null) into v_locked
  from public.installation_access_attempts
  where installation_id = v_installation_id;

  return coalesce(v_locked, false);
end;
$function$;

grant execute on function public.get_installation_access_lock_status() to anon, authenticated;

create or replace function public.reset_installation(
  current_senior_code text,
  requested_person_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  stored_senior_hash text;
begin
  if current_senior_code is null or btrim(current_senior_code) = ''
     or requested_person_id is null or btrim(requested_person_id) = '' then
    return false;
  end if;

  select senior_access_code_hash into stored_senior_hash
  from public.club_settings where id = 1;

  if stored_senior_hash is null
     or extensions.crypt(current_senior_code, stored_senior_hash) <> stored_senior_hash then
    return false;
  end if;

  if exists (
    select 1 from public.approved_users
    where person_id = requested_person_id and protected_user = true
  ) then
    return false;
  end if;

  update public.installations
  set active = false, last_seen_at = now()
  where person_id = requested_person_id and active = true;

  delete from public.installation_access_attempts
  where installation_id in (
    select installation_id from public.installations
    where person_id = requested_person_id
  );

  return true;
end;
$function$;

alter table public.match_availability
  alter column school_year drop not null;

create or replace function public.parent_update_submission_availability(
  p_edit_token_hash text,
  p_lock_token_hash text,
  p_children jsonb
)
returns integer
language plpgsql
security definer
set search_path = 'public'
as $function$
declare
  v_submission public.match_submissions%rowtype;
  v_fixture public.match_fixtures%rowtype;
  v_item jsonb;
  v_count integer := 0;
  v_child_id bigint;
  v_availability text;
  v_child_name text;
  v_school_year text;
  v_age_group_id bigint;
  v_age_group_name text;
  v_duplicate boolean;
begin
  select * into v_submission from public.match_submissions
  where edit_token_hash = p_edit_token_hash for update;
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
    raise exception 'A response can contain between 1 and 20 children.';
  end if;

  for v_item in select value from jsonb_array_elements(p_children)
  loop
    v_child_id := nullif(v_item->>'id', '')::bigint;
    v_availability := v_item->>'availability';
    if v_availability not in ('available','unavailable','unsure') then
      raise exception 'Invalid availability selection.';
    end if;

    if v_child_id is not null then
      update public.match_availability
      set availability = v_availability, updated_at = now()
      where id = v_child_id and submission_id = v_submission.id;
      if not found then
        raise exception 'One or more existing child entries could not be verified.';
      end if;
    else
      v_child_name := trim(coalesce(v_item->>'child_name',''));
      v_school_year := nullif(trim(coalesce(v_item->>'school_year','')), '');
      v_age_group_id := nullif(v_item->>'age_group_id','')::bigint;

      if v_child_name = '' or length(v_child_name) > 100
         or v_age_group_id is null
         or (v_school_year is not null and v_school_year !~ '^(1[0-3]|[1-9])$') then
        raise exception 'Please enter a child name and age group. School year, if entered, must be between 1 and 13.';
      end if;

      select ag.age_group into v_age_group_name
      from public.match_fixture_age_groups f
      join public.age_groups ag on ag.id = f.age_group_id
      where f.fixture_id = v_submission.fixture_id
        and f.age_group_id = v_age_group_id and ag.active = true;
      if not found then
        raise exception 'That age group is not included in this event.';
      end if;

      if exists (
        select 1 from public.match_availability ma
        where ma.submission_id = v_submission.id
          and lower(regexp_replace(trim(ma.child_name), '[[:space:]]+', ' ', 'g')) =
              lower(regexp_replace(trim(v_child_name), '[[:space:]]+', ' ', 'g'))
          and ma.age_group_id = v_age_group_id
          and coalesce(lower(trim(ma.school_year)), '') = coalesce(lower(v_school_year), '')
      ) then
        raise exception 'That child is already included in this response.';
      end if;

      select
        exists (
          select 1 from public.players p
          where lower(regexp_replace(trim(p.name), '[[:space:]]+', ' ', 'g')) =
                lower(regexp_replace(trim(v_child_name), '[[:space:]]+', ' ', 'g'))
            and p.age_group = v_age_group_name
        )
        or exists (
          select 1 from public.match_availability ma
          where ma.submission_id <> v_submission.id
            and ma.age_group_id = v_age_group_id
            and lower(regexp_replace(trim(ma.child_name), '[[:space:]]+', ' ', 'g')) =
                lower(regexp_replace(trim(v_child_name), '[[:space:]]+', ' ', 'g'))
            and coalesce(lower(trim(ma.school_year)), '') = coalesce(lower(v_school_year), '')
        )
      into v_duplicate;

      insert into public.match_availability (
        submission_id, child_name, age_group_id, school_year,
        availability, duplicate_review_status
      ) values (
        v_submission.id, v_child_name, v_age_group_id, v_school_year,
        v_availability, case when v_duplicate then 'pending' else 'not_checked' end
      );
    end if;
    v_count := v_count + 1;
  end loop;

  update public.match_submissions
  set updated_at = now(), edit_lock_token_hash = null, edit_lock_expires_at = null
  where id = v_submission.id;
  return v_count;
end;
$function$;
