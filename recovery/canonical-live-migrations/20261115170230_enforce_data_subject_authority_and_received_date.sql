
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.create_personal_data_request(text,text,text,text,text,jsonb,text,text,text,text,timestamp with time zone,text,text,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  'if p_subject_type=''parent'' and (p_subject_reference is null or not exists(select 1 from public.match_parent_access where id=p_subject_reference::bigint)) then',
  'if p_received_at>now() then return jsonb_build_object(''success'',false,''message'',''The received date cannot be in the future.''); end if;
 if p_subject_type in (''child'',''portal_child'') and (p_requester_relationship=''self'' or p_authority_status=''not_applicable'') then
  return jsonb_build_object(''success'',false,''message'',''A child request requires the requester relationship and parental/representative authority to be recorded.'');
 end if;
 if p_subject_type=''parent'' and p_requester_relationship<>''self'' and p_authority_status=''not_applicable'' then
  return jsonb_build_object(''success'',false,''message'',''A representative requesting an adult parent’s data must have their authority checked.'');
 end if;
 if p_subject_type=''parent'' and (p_subject_reference is null or not exists(select 1 from public.match_parent_access where id=p_subject_reference::bigint)) then');
 execute v_def;
end $$;
