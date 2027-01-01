
do $migration$
declare
    v_definition text;
begin
    select pg_get_functiondef(
        'public.set_manageable_user_active(text,text,boolean,text)'::regprocedure
    ) into v_definition;

    v_definition := replace(v_definition, 'Set user active', 'Set active user');
    v_definition := replace(v_definition, 'Set user inactive', 'Set inactive user');
    execute v_definition;

    select pg_get_functiondef(
        'public.reset_installation(text,text,text)'::regprocedure
    ) into v_definition;

    v_definition := replace(v_definition, 'Set installation inactive', 'Set inactive installation');
    execute v_definition;
end;
$migration$;
