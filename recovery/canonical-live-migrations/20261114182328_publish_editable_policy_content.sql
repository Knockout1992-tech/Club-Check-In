
create or replace function public.get_public_retention_policy()
returns jsonb
language sql
security definer
set search_path=''
as $function$
 select jsonb_build_object(
  'success',true,
  'policies',coalesce((select jsonb_agg(jsonb_build_object(
    'policy_key',policy_key,'record_type',record_type,
    'retention_value',retention_value,'retention_unit',retention_unit,
    'action',action
  ) order by policy_key) from public.retention_policies where enabled),'[]'::jsonb),
  'policy_content',(select content from public.club_policy_content where singleton=true)
 );
$function$;

revoke all on function public.get_public_retention_policy() from public;
grant execute on function public.get_public_retention_policy() to anon, authenticated;

