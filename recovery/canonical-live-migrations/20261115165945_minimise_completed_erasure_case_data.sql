
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.update_personal_data_request(text,bigint,text,text,text,text,text,timestamp with time zone,text,text,timestamp with time zone,text,timestamp with time zone)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'set subject_name=null,subject_reference=null,subject_locator=''{}''::jsonb,\n        requester_name=null,contact_details=null',
  'set subject_name=null,subject_reference=null,subject_locator=''{}''::jsonb,
        requester_name=null,contact_details=null,scope_notes=null,response_notes=null,decision=''erasure_completed''');
 execute v_def;
end $$;
