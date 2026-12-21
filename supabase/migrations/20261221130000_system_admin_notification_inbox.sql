-- Dedicated System Admin inbox. The PIN-authenticated RPC is intentionally
-- separate from personal-user sessions so recipient_id='system_admin' is reachable.
create or replace function public.get_system_admin_notification_inbox(p_system_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_notifications jsonb;
begin
    if not public._verify_system_admin_pin(p_system_admin_pin) then
        return jsonb_build_object('success',false,'message','A valid System Admin session is required.');
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
        'delivery_id', recent.id,
        'event_id', recent.event_id,
        'rule_key', recent.rule_key,
        'title', recent.title,
        'body', recent.body,
        'severity', coalesce(recent.payload->>'severity','info'),
        'is_test', coalesce(recent.payload->>'fingerprint','') like '%:club_check_in_test:%',
        'delivery_status', recent.delivery_status,
        'event_status', recent.event_status,
        'read_at', recent.read_at,
        'created_at', recent.created_at,
        'occurred_at', recent.occurred_at
    ) order by recent.occurred_at desc), '[]'::jsonb)
      into v_notifications
      from (
        select d.id, d.event_id, d.status as delivery_status, d.read_at,
               e.rule_key, e.title, e.body, e.payload, e.status as event_status,
               e.created_at, e.occurred_at
          from public.notification_deliveries d
          join public.notification_events e on e.id=d.event_id
         where d.recipient_id='system_admin'
           and d.recipient_role='system_admin'
           and d.channel='dashboard'
           and d.status in ('queued','sent','failed','skipped')
           and d.scheduled_for<=now()
         order by e.occurred_at desc
         limit 200
      ) recent;

    insert into public.system_admin_audit_log
        (source_system,severity,event_type,outcome,actor_type)
    values ('club_check_in','info','system_admin_notification_inbox_opened','success','system_admin');

    return jsonb_build_object('success',true,'notifications',v_notifications);
end;
$function$;

create or replace function public.mark_system_admin_notifications_read(
    p_system_admin_pin text,
    p_delivery_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_updated integer := 0;
begin
    if not public._verify_system_admin_pin(p_system_admin_pin) then
        return jsonb_build_object('success',false,'message','A valid System Admin session is required.');
    end if;
    if p_delivery_ids is null or cardinality(p_delivery_ids)=0 then
        return jsonb_build_object('success',true,'updated',0);
    end if;
    update public.notification_deliveries d
       set read_at=coalesce(d.read_at,now()), updated_at=now()
     where d.id=any(p_delivery_ids)
       and d.recipient_id='system_admin'
       and d.recipient_role='system_admin'
       and d.channel='dashboard'
       and d.status in ('queued','sent','failed','skipped')
       and d.scheduled_for<=now();
    get diagnostics v_updated = row_count;
    return jsonb_build_object('success',true,'updated',v_updated);
end;
$function$;

revoke all on function public.get_system_admin_notification_inbox(text) from public;
revoke all on function public.mark_system_admin_notifications_read(text,uuid[]) from public;
grant execute on function public.get_system_admin_notification_inbox(text) to anon, authenticated;
grant execute on function public.mark_system_admin_notifications_read(text,uuid[]) to anon, authenticated;


-- Prevent demonstration audit events from creating production security alerts.
CREATE OR REPLACE FUNCTION public.capture_privacy_security_signal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_count integer:=0;v_threshold integer:=3;v_fingerprint text;v_severity text;v_title text;v_summary text;v_type text;v_ids bigint[];v_actor text;v_existing bigint;
begin
 if NEW.source_system='club_check_in_test' then return NEW; end if;
 v_actor:=nullif(NEW.actor_reference,'');
 if NEW.event_type in ('pin_verification','parent_pin_verification','personal_pin_login','passkey_login','installation_access_verification','coach_admin_pin_verification') and NEW.outcome in ('failed','denied','blocked','locked_out') then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log where event_type=NEW.event_type and outcome in ('failed','denied','blocked','locked_out') and source_system=NEW.source_system and actor_reference is not distinct from NEW.actor_reference and occurred_at>=now()-interval '10 minutes' order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then
   v_type:='repeated_authentication_failures';v_severity:=case when v_count>=5 then 'critical' else 'high' end;v_title:='Repeated authentication failures';
   v_summary:='Repeated failed or blocked authentication checks were recorded within ten minutes. Review the audit events and determine whether the activity was expected.';
   v_fingerprint:='auth-failures:'||NEW.source_system||':'||NEW.event_type||':'||coalesce(v_actor,'unknown');
  end if;

 elsif NEW.event_type in ('installation_initialisation','parent_access_rejected_login',
                           'parent_access_review_required','parent_registration_review_blocked',
                           'submission_edit_link','Installation access denied - installation inactive')
       and NEW.outcome in ('failed','denied','blocked','locked_out') then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log
     where event_type=NEW.event_type
       and outcome in ('failed','denied','blocked','locked_out')
       and source_system=NEW.source_system
       and actor_reference is not distinct from NEW.actor_reference
       and occurred_at>=now()-interval '10 minutes'
     order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then
   v_type:='repeated_access_denials';v_severity:=case when v_count>=5 then 'critical' else 'high' end;
   v_title:='Repeated access or workflow denials';
   v_summary:='Repeated access-control or protected workflow denials were recorded within ten minutes. Review the audit events and confirm the activity was expected.';
   v_fingerprint:='access-denials:'||NEW.source_system||':'||NEW.event_type||':'||coalesce(v_actor,'unknown');
  end if;
 elsif NEW.event_type='personal_data_bundle_accessed' then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log where event_type=NEW.event_type and source_system=NEW.source_system and actor_reference is not distinct from NEW.actor_reference and occurred_at>=now()-interval '15 minutes' order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then v_type:='repeated_personal_data_exports';v_severity:='high';v_title:='Repeated personal data bundle access';v_summary:='Repeated personal-data bundle access was recorded within fifteen minutes. Confirm the activity was authorised and proportionate.';v_fingerprint:='data-bundle:'||NEW.source_system||':'||coalesce(v_actor,'unknown');end if;
 elsif NEW.event_type='user_access_assignments_changed' then
  v_threshold:=case when v_actor is null then 5 else 3 end;
  select count(*),array_agg(id order by occurred_at desc) into v_count,v_ids from
   (select id,occurred_at from public.system_admin_audit_log where event_type=NEW.event_type and source_system=NEW.source_system and actor_reference is not distinct from NEW.actor_reference and occurred_at>=now()-interval '30 minutes' order by occurred_at desc limit 20) q;
  if v_count>=v_threshold then v_type:='repeated_access_changes';v_severity:='high';v_title:='Multiple user access changes';v_summary:='Multiple role or access assignment changes were recorded within thirty minutes. Confirm each change was authorised.';v_fingerprint:='access-changes:'||NEW.source_system||':'||coalesce(v_actor,'unknown');end if;
 elsif NEW.severity='critical' then
  v_type:='critical_security_event';v_severity:='critical';v_title:='Critical security event recorded';v_summary:='A critical security event was written to the audit log. Review and determine whether containment or incident registration is required.';v_fingerprint:='critical:'||NEW.source_system||':'||NEW.event_type||':'||coalesce(v_actor,'unknown');
  select array_agg(id order by occurred_at desc) into v_ids from (select id,occurred_at from public.system_admin_audit_log where source_system=NEW.source_system and event_type=NEW.event_type and actor_reference is not distinct from NEW.actor_reference and occurred_at>=now()-interval '30 minutes' order by occurred_at desc limit 20) q;v_count:=coalesce(cardinality(v_ids),1);
 elsif NEW.event_type in ('personal_data_erasure_executed','system_admin_pin_changed','passkey_registration') then
  v_type:='sensitive_admin_change';v_severity:='medium';v_title:='Sensitive privacy or access change';v_summary:='A sensitive administrative change was recorded. Confirm that it was authorised.';v_fingerprint:='sensitive-change:'||NEW.source_system||':'||NEW.event_type||':'||NEW.id::text;v_ids:=array[NEW.id];v_count:=1;
 end if;
 if v_type is null then return NEW;end if;
 -- Serialize updates for each alert fingerprint to prevent duplicate open alerts under concurrent writes.
 perform pg_advisory_xact_lock(hashtextextended(v_fingerprint,0));
 select id into v_existing from public.privacy_security_alerts where fingerprint=v_fingerprint and status in ('open','acknowledged') order by id desc limit 1 for update;
 if v_existing is not null then update public.privacy_security_alerts set severity=case when v_severity='critical' or (v_severity='high' and severity='medium') then v_severity else severity end,event_count=greatest(event_count,v_count),source_event_ids=(select coalesce(array_agg(distinct z),'{}') from unnest(source_event_ids||coalesce(v_ids,'{}')) z),last_seen_at=now(),updated_at=now() where id=v_existing;
 else insert into public.privacy_security_alerts(fingerprint,alert_type,severity,title,summary,source_system,source_event_type,actor_reference,event_count,source_event_ids) values(v_fingerprint,v_type,v_severity,v_title,v_summary,NEW.source_system,NEW.event_type,v_actor,v_count,coalesce(v_ids,array[NEW.id]));end if;
 return NEW;
end; $function$;


-- Do not surface parent-verification notifications after the parent record is disabled,
-- verified, rejected or blocked. The delivery rows remain intact for audit history.
CREATE OR REPLACE FUNCTION public.get_personal_notification_inbox(supplied_session_token text, supplied_installation_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_person_id text;
    v_result jsonb;
begin
    if supplied_session_token is null or supplied_session_token='' or
       supplied_installation_id is null or supplied_installation_id='' then
        return jsonb_build_object('success',false,'message','A valid personal session is required.');
    end if;

    select s.person_id into v_person_id
      from public.user_auth_sessions s
      join public.approved_users u
        on u.person_id=s.person_id and u.active is true
      join public.installations i
        on i.installation_id=s.installation_id
       and i.person_id=s.person_id
       and i.active is true
      join public.installation_user_access a
        on a.person_id=s.person_id
       and a.installation_id=s.installation_id
       and a.active is true
     where s.installation_id=btrim(supplied_installation_id)
       and s.token_hash=encode(extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),'hex')
       and s.revoked_at is null
       and s.expires_at>now()
     order by s.created_at desc
     limit 1;

    if v_person_id is null then
        return jsonb_build_object('success',false,'message','Your session has expired. Please sign in again.');
    end if;

    update public.user_auth_sessions
       set last_seen_at=now()
     where installation_id=btrim(supplied_installation_id)
       and token_hash=encode(extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),'hex')
       and revoked_at is null;

    select coalesce(jsonb_agg(jsonb_build_object(
        'delivery_id',d.id,
        'event_id',e.id,
        'rule_key',e.rule_key,
        'title',e.title,
        'body',e.body,
        'payload',case
            when d.recipient_role='first_aider'
            then e.payload - 'recipient_person_ids' - 'bag_contact_person_id'
            else e.payload
        end,
        'delivery_status',d.status,
        'scheduled_for',d.scheduled_for,
        'sent_at',d.sent_at,
        'read_at',d.read_at,
        'created_at',e.created_at
    ) order by e.occurred_at desc),'[]'::jsonb)
      into v_result
      from public.notification_deliveries d
      join public.notification_events e on e.id=d.event_id
     where d.recipient_id=v_person_id
       and d.channel='dashboard'
       and d.status in ('queued','sent','failed')
       and e.status not in ('cancelled','resolved')
       and (e.rule_key <> 'admin_parent_verification' or e.source_type <> 'match_parent_access' or exists (
           select 1 from public.match_parent_access p
            where p.id::text=e.source_id
              and p.disabled_at is null
              and p.verification_status='pending'
              and p.verified_at is null
              and p.rejected_at is null
              and p.review_blocked_at is null
       ))
       and d.scheduled_for <= now()
       and (
           d.status='sent'
           or exists (
               select 1 from public.notification_rules r
                where r.rule_key=e.rule_key and r.enabled
           )
       )
       and exists (
           select 1 from public.user_role_assignments ura
            where ura.person_id=v_person_id and ura.role_key=d.recipient_role
       );

    return jsonb_build_object('success',true,'notifications',v_result);
end;
$function$;


CREATE OR REPLACE FUNCTION public.mark_personal_notification_read(supplied_session_token text, supplied_installation_id text, supplied_delivery_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_person_id text;
begin
    if supplied_session_token is null or supplied_installation_id is null or supplied_delivery_id is null then
        return false;
    end if;

    select s.person_id into v_person_id
      from public.user_auth_sessions s
      join public.approved_users u
        on u.person_id=s.person_id and u.active is true
      join public.installations i
        on i.installation_id=s.installation_id
       and i.person_id=s.person_id
       and i.active is true
      join public.installation_user_access a
        on a.person_id=s.person_id
       and a.installation_id=s.installation_id
       and a.active is true
     where s.installation_id=btrim(supplied_installation_id)
       and s.token_hash=encode(extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),'hex')
       and s.revoked_at is null and s.expires_at>now()
     order by s.created_at desc limit 1;

    if v_person_id is null then return false; end if;

    update public.notification_deliveries d
       set read_at=coalesce(d.read_at,now()),updated_at=now()
     where d.id=supplied_delivery_id and d.recipient_id=v_person_id and d.channel='dashboard'
       and d.status in ('queued','sent','failed')
       and d.scheduled_for<=now()
       and exists (
           select 1 from public.notification_events e
            where e.id=d.event_id
              and e.status not in ('cancelled','resolved')
              and (e.rule_key <> 'admin_parent_verification' or e.source_type <> 'match_parent_access' or exists (
           select 1 from public.match_parent_access p
            where p.id::text=e.source_id
              and p.disabled_at is null
              and p.verification_status='pending'
              and p.verified_at is null
              and p.rejected_at is null
              and p.review_blocked_at is null
       ))
              and (
                  d.status='sent'
                  or exists (
                      select 1 from public.notification_rules r
                       where r.rule_key=e.rule_key and r.enabled
                  )
              )
       )
       and exists (
           select 1 from public.user_role_assignments ura
            where ura.person_id=v_person_id and ura.role_key=d.recipient_role
       );
    return found;
end;
$function$;
