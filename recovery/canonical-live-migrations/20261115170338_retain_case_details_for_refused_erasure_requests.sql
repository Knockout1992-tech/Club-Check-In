
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.update_personal_data_request(text,bigint,text,text,text,text,text,timestamp with time zone,text,text,timestamp with time zone,text,timestamp with time zone)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'if v_request.request_type=''erasure'' and p_status=''completed'' and p_sent_at is not null then',
  'if v_request.request_type=''erasure'' and v_request.erasure_executed_at is not null and p_status=''completed'' and p_sent_at is not null then');
 execute v_def;
end $$;
