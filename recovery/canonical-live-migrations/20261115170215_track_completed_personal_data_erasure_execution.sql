
alter table public.personal_data_requests
 add column if not exists erasure_executed_at timestamptz,
 add column if not exists erasure_records_removed integer;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.execute_personal_data_erasure(text,bigint,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'if r.decision in (''Erasure completed for identified live records'',''erasure_completed'') then',
  'if r.erasure_executed_at is not null then');
 v_def:=replace(v_def,
  'status=''ready_to_send'',decision=''Erasure completed for identified live records'',',
  'status=''ready_to_send'',decision=''Erasure completed for identified live records'',erasure_executed_at=now(),erasure_records_removed=v_removed,');
 execute v_def;
end $$;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.list_personal_data_requests(text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'decision,sent_at,sent_via,completed_at',
  'decision,sent_at,sent_via,completed_at,erasure_executed_at,erasure_records_removed');
 execute v_def;
end $$;
