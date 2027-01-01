
do $$
declare d text;
begin
 select pg_get_functiondef('public.run_retention_job(text)'::regprocedure) into d;
 d:=replace(
  d,
  'update public.match_submissions
      set last_updated_by_parent_id=null
      where last_updated_by_parent_id=v_parent.id;',
  'update public.match_submissions
      set parent_name=''Former parent'',
          parent_contact=null,
          edit_token_hash=null,
          edit_lock_token_hash=null,
          edit_lock_expires_at=null,
          last_updated_by_parent_id=null
      where last_updated_by_parent_id=v_parent.id;'
 );
 if position('parent_name=''Former parent''' in d)=0 then
  raise exception 'Could not safely locate parent submission anonymisation statement';
 end if;
 execute d;
end $$;
