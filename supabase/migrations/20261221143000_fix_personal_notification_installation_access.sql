-- Allow additional approved users linked to an installation to use their
-- personal notification inbox. The installation owner may differ from the
-- authenticated person; installation_user_access is the authoritative link.
-- Keep the active installation check and the person-specific active access check.

CREATE OR REPLACE FUNCTION public.get_personal_notification_inbox(
    supplied_session_token text,
    supplied_installation_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_person_id text;
    v_result jsonb;
BEGIN
    IF supplied_session_token IS NULL OR supplied_session_token='' OR
       supplied_installation_id IS NULL OR supplied_installation_id='' THEN
        RETURN jsonb_build_object('success',false,'message','A valid personal session is required.');
    END IF;

    SELECT s.person_id INTO v_person_id
      FROM public.user_auth_sessions s
      JOIN public.approved_users u
        ON u.person_id=s.person_id AND u.active IS TRUE
      JOIN public.installations i
        ON i.installation_id=s.installation_id
       AND i.active IS TRUE
      JOIN public.installation_user_access a
        ON a.person_id=s.person_id
       AND a.installation_id=s.installation_id
       AND a.active IS TRUE
     WHERE s.installation_id=btrim(supplied_installation_id)
       AND s.token_hash=encode(extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),'hex')
       AND s.revoked_at IS NULL
       AND s.expires_at>now()
     ORDER BY s.created_at DESC
     LIMIT 1;

    IF v_person_id IS NULL THEN
        RETURN jsonb_build_object('success',false,'message','Your session has expired. Please sign in again.');
    END IF;

    UPDATE public.user_auth_sessions
       SET last_seen_at=now()
     WHERE installation_id=btrim(supplied_installation_id)
       AND token_hash=encode(extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),'hex')
       AND revoked_at IS NULL;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'delivery_id',d.id,
        'event_id',e.id,
        'rule_key',e.rule_key,
        'title',e.title,
        'body',e.body,
        'payload',CASE
            WHEN d.recipient_role='first_aider'
            THEN e.payload - 'recipient_person_ids' - 'bag_contact_person_id'
            ELSE e.payload
        END,
        'delivery_status',d.status,
        'scheduled_for',d.scheduled_for,
        'sent_at',d.sent_at,
        'read_at',d.read_at,
        'created_at',e.created_at
    ) ORDER BY e.occurred_at DESC),'[]'::jsonb)
      INTO v_result
      FROM public.notification_deliveries d
      JOIN public.notification_events e ON e.id=d.event_id
     WHERE d.recipient_id=v_person_id
       AND d.channel='dashboard'
       AND d.status IN ('queued','sent','failed')
       AND e.status NOT IN ('cancelled','resolved')
       AND (e.rule_key <> 'admin_parent_verification' OR e.source_type <> 'match_parent_access' OR EXISTS (
           SELECT 1 FROM public.match_parent_access p
            WHERE p.id::text=e.source_id
              AND p.disabled_at IS NULL
              AND p.verification_status='pending'
              AND p.verified_at IS NULL
              AND p.rejected_at IS NULL
              AND p.review_blocked_at IS NULL
       ))
       AND d.scheduled_for <= now()
       AND (
           d.status='sent'
           OR EXISTS (
               SELECT 1 FROM public.notification_rules r
                WHERE r.rule_key=e.rule_key AND r.enabled
           )
       )
       AND EXISTS (
           SELECT 1 FROM public.user_role_assignments ura
            WHERE ura.person_id=v_person_id AND ura.role_key=d.recipient_role
       );

    RETURN jsonb_build_object('success',true,'notifications',v_result);
END;
$function$;

CREATE OR REPLACE FUNCTION public.mark_personal_notification_read(
    supplied_session_token text,
    supplied_installation_id text,
    supplied_delivery_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_person_id text;
BEGIN
    IF supplied_session_token IS NULL OR supplied_installation_id IS NULL OR supplied_delivery_id IS NULL THEN
        RETURN false;
    END IF;

    SELECT s.person_id INTO v_person_id
      FROM public.user_auth_sessions s
      JOIN public.approved_users u
        ON u.person_id=s.person_id AND u.active IS TRUE
      JOIN public.installations i
        ON i.installation_id=s.installation_id
       AND i.active IS TRUE
      JOIN public.installation_user_access a
        ON a.person_id=s.person_id
       AND a.installation_id=s.installation_id
       AND a.active IS TRUE
     WHERE s.installation_id=btrim(supplied_installation_id)
       AND s.token_hash=encode(extensions.digest(convert_to(supplied_session_token,'UTF8'),'sha256'),'hex')
       AND s.revoked_at IS NULL
       AND s.expires_at>now()
     ORDER BY s.created_at DESC
     LIMIT 1;

    IF v_person_id IS NULL THEN
        RETURN false;
    END IF;

    UPDATE public.notification_deliveries d
       SET read_at=coalesce(d.read_at,now()),updated_at=now()
     WHERE d.id=supplied_delivery_id
       AND d.recipient_id=v_person_id
       AND d.channel='dashboard'
       AND d.status IN ('queued','sent','failed')
       AND d.scheduled_for<=now()
       AND EXISTS (
           SELECT 1 FROM public.notification_events e
            WHERE e.id=d.event_id
              AND e.status NOT IN ('cancelled','resolved')
              AND (e.rule_key <> 'admin_parent_verification' OR e.source_type <> 'match_parent_access' OR EXISTS (
                  SELECT 1 FROM public.match_parent_access p
                   WHERE p.id::text=e.source_id
                     AND p.disabled_at IS NULL
                     AND p.verification_status='pending'
                     AND p.verified_at IS NULL
                     AND p.rejected_at IS NULL
                     AND p.review_blocked_at IS NULL
              ))
              AND (
                  d.status='sent'
                  OR EXISTS (
                      SELECT 1 FROM public.notification_rules r
                       WHERE r.rule_key=e.rule_key AND r.enabled
                  )
              )
       )
       AND EXISTS (
           SELECT 1 FROM public.user_role_assignments ura
            WHERE ura.person_id=v_person_id AND ura.role_key=d.recipient_role
       );

    RETURN FOUND;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_personal_notification_inbox(text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_personal_notification_read(text,text,uuid) TO anon, authenticated;
