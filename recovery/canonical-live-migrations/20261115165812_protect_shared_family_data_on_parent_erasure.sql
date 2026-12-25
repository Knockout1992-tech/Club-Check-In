
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.execute_personal_data_erasure(text,bigint,text)'::regprocedure) into v_def;
 v_def:=replace(v_def,'v_member_count int;v_deleted int:=0;v_removed int:=0;v_preview jsonb;',
  'v_member_count int;v_deleted int:=0;v_removed int:=0;v_preview jsonb;v_parent_name text;');
 v_def:=replace(v_def,
  'select family_id into v_family_id from public.match_parent_access where id=v_parent_id for update;',
  'select family_id,parent_name into v_family_id,v_parent_name from public.match_parent_access where id=v_parent_id for update;');
 v_def:=replace(v_def,
  'where last_updated_by_parent_id=v_parent_id;',
  'where last_updated_by_parent_id=v_parent_id or parent_name=v_parent_name;');
 v_def:=replace(v_def,
  '  update public.match_parent_access set family_id=null where id=v_parent_id;',
  '  for v_family_id in select id from public.match_parent_families where created_by_parent_id=v_parent_id loop
   delete from public.match_parent_family_invitations where family_id=v_family_id;
   delete from public.match_parent_family_invites where family_id=v_family_id;
   select count(*) into v_member_count from public.match_parent_family_members where family_id=v_family_id;
   if v_member_count>0 then
    update public.match_parent_families set created_by_parent_id=(select min(parent_access_id) from public.match_parent_family_members where family_id=v_family_id)
     where id=v_family_id;
   else
    update public.match_submissions set family_id=null where family_id=v_family_id;
    update public.match_parent_access set family_id=null where family_id=v_family_id;
    delete from public.match_parent_families where id=v_family_id;
   end if;
  end loop;
  update public.match_parent_access set family_id=null where id=v_parent_id;');
 execute v_def;
end $$;
