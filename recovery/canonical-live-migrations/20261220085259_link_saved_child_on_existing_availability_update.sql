create or replace function public.parent_update_submission_availability(
  p_edit_token_hash text,
  p_lock_token_hash text,
  p_children jsonb
) returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_submission public.match_submissions%rowtype;
  v_fixture public.match_fixtures%rowtype;
  v_item jsonb;
  v_count integer := 0;
  v_child_id bigint;
  v_saved_child_id bigint;
  v_availability text;
  v_child_name text;
  v_school_year text;
  v_age_group_id bigint;
  v_age_group_name text;
  v_duplicate boolean;
  v_saved public.match_parent_saved_children%rowtype;
  v_existing public.match_availability%rowtype;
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
    v_saved_child_id := nullif(v_item->>'saved_child_id', '')::bigint;
    v_availability := v_item->>'availability';
    if v_availability not in ('available','unavailable','unsure') then
      raise exception 'Invalid availability selection.';
    end if;

    if v_child_id is not null then
      select * into v_existing from public.match_availability
      where id = v_child_id and submission_id = v_submission.id for update;
      if not found then
        raise exception 'One or more existing child entries could not be verified.';
      end if;

      if v_saved_child_id is not null then
        select * into v_saved from public.match_parent_saved_children
        where id = v_saved_child_id and active = true;
        if not found
          or not (
            v_saved.owner_parent_id = v_submission.last_updated_by_parent_id
            or (v_submission.family_id is not null and v_saved.family_id = v_submission.family_id)
          )
          or lower(trim(v_saved.child_name)) <> lower(trim(v_existing.child_name))
          or v_saved.age_group_id <> v_existing.age_group_id
          or coalesce(lower(trim(v_saved.school_year)), '') <> coalesce(lower(trim(v_existing.school_year)), '') then
          raise exception 'The saved child could not be verified for this family.';
        end if;
      end if;

      update public.match_availability
      set availability = v_availability,
          saved_child_id = coalesce(v_saved_child_id, saved_child_id),
          updated_at = now()
      where id = v_child_id and submission_id = v_submission.id;
    else
      v_child_name := trim(coalesce(v_item->>'child_name',''));
      v_school_year := nullif(trim(coalesce(v_item->>'school_year','')), '');
      v_age_group_id := nullif(v_item->>'age_group_id','')::bigint;

      if v_child_name = '' or length(v_child_name) > 100
         or v_age_group_id is null
         or (v_school_year is not null and v_school_year !~ '^(1[0-3]|[1-9])$') then
        raise exception 'Please enter a child name and age group. School year, if entered, must be between 1 and 13.';
      end if;

      if v_saved_child_id is not null then
        select * into v_saved from public.match_parent_saved_children
        where id = v_saved_child_id and active = true;
        if not found
          or not (
            v_saved.owner_parent_id = v_submission.last_updated_by_parent_id
            or (v_submission.family_id is not null and v_saved.family_id = v_submission.family_id)
          )
          or lower(trim(v_saved.child_name)) <> lower(trim(v_child_name))
          or v_saved.age_group_id <> v_age_group_id
          or coalesce(lower(trim(v_saved.school_year)), '') <> coalesce(lower(trim(v_school_year)), '') then
          raise exception 'The saved child could not be verified for this family.';
        end if;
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
        submission_id, saved_child_id, child_name, age_group_id, school_year,
        availability, duplicate_review_status
      ) values (
        v_submission.id, v_saved_child_id, v_child_name, v_age_group_id, v_school_year,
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