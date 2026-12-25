
do $$
declare v_def text; v_old text; v_new text;
begin
 select pg_get_functiondef('public.get_personal_data_subject_bundle(text,text,text,text,jsonb)'::regprocedure) into v_def;
 if position('shared_family_responses' in v_def)=0 then
  v_old:=$old$'family',coalesce(v_family,'{}'::jsonb),'submissions',v_submissions,'security_activity',v_audit,$old$;
  v_new:=$new$'family',coalesce(v_family,'{}'::jsonb),
      'family_members',coalesce((select jsonb_agg(jsonb_build_object('parent_name',pa2.parent_name,'joined_at',fm.joined_at,'is_request_subject',pa2.id=v_parent_id))
        from public.match_parent_family_members fm join public.match_parent_access pa2 on pa2.id=fm.parent_access_id
        where fm.family_id=(select family_id from public.match_parent_access where id=v_parent_id)),'[]'::jsonb),
      'shared_family_responses',coalesce((select jsonb_agg(jsonb_build_object(
        'fixture',jsonb_build_object('opposition',mf.opposition,'fixture_date',mf.fixture_date,'fixture_type',mf.fixture_type),
        'response_parent',ms.parent_name,
        'children',(select coalesce(jsonb_agg(jsonb_build_object('child_name',ma.child_name,'age_group',ag.display_name,
          'school_year',ma.school_year,'availability',ma.availability,'updated_at',ma.updated_at) order by ma.child_name),'[]'::jsonb)
          from public.match_availability ma join public.age_groups ag on ag.id=ma.age_group_id where ma.submission_id=ms.id))
        order by mf.fixture_date desc)
        from public.match_submissions ms join public.match_fixtures mf on mf.id=ms.fixture_id
        where ms.family_id=(select family_id from public.match_parent_access where id=v_parent_id)),'[]'::jsonb),
      'submissions',v_submissions,'security_activity',v_audit,$new$;
  v_def:=replace(v_def,v_old,v_new);
  v_def:=replace(v_def,
   $old$'notice','Child names and child-level availability are not included in a parent-only export unless separately requested for that child.'$old$,
   $new$'review_notice','Shared family responses and other family members may contain third-party personal data. Verify authority and redact unrelated information before disclosure.'$new$);
 end if;
 if position('family_invitations' in v_def)=0 then
  v_def:=replace(v_def,'order by occurred_at desc limit 200','order by occurred_at desc');
  v_def:=replace(v_def,
   '''family_members'',coalesce((select jsonb_agg(jsonb_build_object(''parent_name'',pa2.parent_name,''joined_at'',fm.joined_at,''is_request_subject'',pa2.id=v_parent_id))
        from public.match_parent_family_members fm join public.match_parent_access pa2 on pa2.id=fm.parent_access_id
        where fm.family_id=(select family_id from public.match_parent_access where id=v_parent_id)),''[]''::jsonb),',
   '''family_members'',coalesce((select jsonb_agg(jsonb_build_object(''parent_name'',pa2.parent_name,''joined_at'',fm.joined_at,''is_request_subject'',pa2.id=v_parent_id))
        from public.match_parent_family_members fm join public.match_parent_access pa2 on pa2.id=fm.parent_access_id
        where fm.family_id=(select family_id from public.match_parent_access where id=v_parent_id)),''[]''::jsonb),
      ''family_invitations'',coalesce((select jsonb_agg(jsonb_build_object(''created_at'',i.created_at,''expires_at'',i.expires_at,
        ''accepted_at'',i.accepted_at,''revoked_at'',i.revoked_at,''invited_by_subject'',i.invited_by_parent_id=v_parent_id,
        ''accepted_by_subject'',i.accepted_by_parent_id=v_parent_id))
        from public.match_parent_family_invitations i where i.invited_by_parent_id=v_parent_id or i.accepted_by_parent_id=v_parent_id),''[]''::jsonb),
      ''family_invites'',coalesce((select jsonb_agg(jsonb_build_object(''created_at'',i.created_at,''expires_at'',i.expires_at,
        ''accepted_at'',i.accepted_at,''revoked_at'',i.revoked_at,''invited_by_subject'',i.invited_by_parent_id=v_parent_id,
        ''accepted_by_subject'',i.accepted_by_parent_id=v_parent_id))
        from public.match_parent_family_invites i where i.invited_by_parent_id=v_parent_id or i.accepted_by_parent_id=v_parent_id),''[]''::jsonb),');
 end if;
 execute v_def;

 select pg_get_functiondef('public.execute_personal_data_erasure(text,bigint,text)'::regprocedure) into v_def;
 if position('Erasure has already been carried out' in v_def)=0 then
  v_def:=replace(v_def,
   'if not found or r.request_type=''erasure'' then return jsonb_build_object(''success'',false,''message'',''Erasure request not found.''); end if;',
   'if not found or r.request_type=''erasure'' then return jsonb_build_object(''success'',false,''message'',''Erasure request not found.''); end if;
 if r.decision in (''Erasure completed for identified live records'',''erasure_completed'') then
  return jsonb_build_object(''success'',false,''message'',''Erasure has already been carried out for this request. Prepare and send the response instead.'');
 end if;');
  execute v_def;
 end if;

 select pg_get_functiondef('public.update_personal_data_request(text,bigint,text,text,text,text,text,timestamp with time zone,text,text,timestamp with time zone,text,timestamp with time zone)'::regprocedure) into v_def;
 if position('scope_notes=null,response_notes=null' in v_def)=0 then
  v_def:=replace(v_def,
   'set subject_name=null,subject_reference=null,subject_locator=''{}''::jsonb,
        requester_name=null,contact_details=null',
   'set subject_name=null,subject_reference=null,subject_locator=''{}''::jsonb,
        requester_name=null,contact_details=null,scope_notes=null,response_notes=null,decision=''erasure_completed''');
  execute v_def;
 end if;
end $$;
