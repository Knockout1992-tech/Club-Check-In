
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.preview_personal_data_erasure(text,bigint)'::regprocedure) into v_def;
 v_def:=replace(v_def,
  '  if v_count>0 then v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(''type'',''retention_hold'',''count'',v_count,''message'',''One or more child availability records are protected by a retention hold.'')); end if;',
  '  if coalesce((r.subject_locator->>''ambiguous_match'')::boolean,false) then
   v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(''type'',''ambiguous_child_match'',''count'',1,''message'',''More than one child with the same name, age group and school year appears in one fixture submission. Resolve which child is the subject before deletion.'')); end if;
  if v_count>0 then v_blockers:=v_blockers||jsonb_build_array(jsonb_build_object(''type'',''retention_hold'',''count'',v_count,''message'',''One or more child availability records are protected by a retention hold.'')); end if;');
 execute v_def;
end $$;
