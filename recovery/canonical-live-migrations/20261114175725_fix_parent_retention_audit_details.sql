
do $$
declare d text;
begin
 select pg_get_functiondef('public.run_retention_job(text)'::regprocedure) into d;
 if position('''historical submissions and player/attendance records are retained''))' in d)>0 then
  d:=replace(d,
   '''historical submissions and player/attendance records are retained''))',
   '''history_note'',''historical submissions and player/attendance records are retained''))');
 end if;
 execute d;
end $$;
