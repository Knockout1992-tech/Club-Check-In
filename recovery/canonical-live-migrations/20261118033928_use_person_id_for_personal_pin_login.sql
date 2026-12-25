
do $block$
declare
    v_definition text;
begin
    v_definition := pg_get_functiondef(
        'public.authenticate_user_pin(text,text,text)'::regprocedure
    );

    v_definition := replace(v_definition,'supplied_name text','supplied_person_id text');
    v_definition := replace(
        v_definition,
        'supplied_name is null or btrim(supplied_name)=',
        'supplied_person_id is null or btrim(supplied_person_id)='
    );
    v_definition := replace(
        v_definition,
        'lower(btrim(u.name))=lower(btrim(supplied_name))',
        'u.person_id=btrim(supplied_person_id)'
    );

    if position('supplied_person_id text' in v_definition)=0
       or position('u.person_id=btrim(supplied_person_id)' in v_definition)=0 then
        raise exception 'Could not safely update personal login identity lookup';
    end if;

    drop function public.authenticate_user_pin(text,text,text);
    execute v_definition;
end;
$block$;

revoke all on function public.authenticate_user_pin(text,text,text) from public;
grant execute on function public.authenticate_user_pin(text,text,text) to anon,authenticated;
