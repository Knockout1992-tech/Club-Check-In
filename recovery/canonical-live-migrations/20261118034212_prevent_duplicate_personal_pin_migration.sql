
do $block$
declare
    v_definition text;
begin
    v_definition := pg_get_functiondef(
        'public.complete_user_pin_migration(text,text,text,text)'::regprocedure
    );

    v_definition := replace(
        v_definition,
        'v_fingerprint := encode(extensions.hmac(',
        'if exists(select 1 from public.user_pin_credentials where person_id=target_person_id) then return false; end if; ' ||
        'v_fingerprint := encode(extensions.hmac('
    );

    if position('where person_id=target_person_id) then return false' in v_definition)=0 then
        raise exception 'Could not add duplicate credential protection';
    end if;

    execute v_definition;
end;
$block$;
