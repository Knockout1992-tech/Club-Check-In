
alter table public.match_parent_access
  add column if not exists last_activity_at timestamptz;

update public.match_parent_access
set last_activity_at = now()
where last_activity_at is null;

alter table public.match_parent_access
  alter column last_activity_at set default now(),
  alter column last_activity_at set not null;

-- Existing archived players have no reliable archive timestamp. Start their
-- configured anonymisation clock from implementation, not player creation.
update public.players
set archived_at = now()
where archived = true and archived_at is null;

-- New archive/restore operations must maintain the archive clock.
do $$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.manage_player(text,text,text,text,text,text,boolean)'::regprocedure
  ) into v_definition;

  if position('archived_at = now()' in v_definition) = 0 then
    v_definition := replace(
      v_definition,
      'archived = true,',
      'archived = true,
                                                            archived_at = now(),'
    );
  end if;

  if position('archived_at = null' in v_definition) = 0 then
    v_definition := replace(
      v_definition,
      'archived = false,',
      'archived = false,
                                                                                                                            archived_at = null,'
    );
  end if;

  execute v_definition;
end $$;

-- Correct the security-log deletion to use its own configured retention.
do $$
declare
  v_definition text;
  v_old text := 'delete from public.installation_access_attempts where updated_at < now() - make_interval(months => v_cancel_months);';
  v_new text := 'delete from public.installation_access_attempts where updated_at < now() - make_interval(months => v_security_months);';
begin
  select pg_get_functiondef('public.run_retention_job(text)'::regprocedure)
    into v_definition;

  if position(v_old in v_definition) > 0 then
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  elsif position(v_new in v_definition) = 0 then
    raise exception 'Could not safely locate security log retention statement';
  end if;
end $$;
