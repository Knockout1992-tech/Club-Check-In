
CREATE OR REPLACE FUNCTION public.accept_parent_family_invitation(
  p_token_hash text,
  p_parent_access_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_invite public.match_parent_family_invitations%rowtype;
  v_parent public.match_parent_access%rowtype;
  v_existing_family_id bigint;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$'
     OR p_parent_access_id IS NULL OR p_parent_access_id < 1 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;

  SELECT * INTO v_invite
    FROM public.match_parent_family_invitations
   WHERE token_hash = p_token_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invitation_not_found');
  END IF;
  IF v_invite.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invitation_revoked');
  END IF;
  IF v_invite.accepted_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invitation_already_used');
  END IF;
  IF v_invite.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invitation_expired');
  END IF;

  SELECT * INTO v_parent
    FROM public.match_parent_access
   WHERE id = p_parent_access_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'parent_not_found');
  END IF;

  SELECT family_id INTO v_existing_family_id
    FROM public.match_parent_family_members
   WHERE parent_access_id = p_parent_access_id;

  IF v_existing_family_id IS NOT NULL
     AND v_existing_family_id <> v_invite.family_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_linked_to_different_family');
  END IF;

  IF v_existing_family_id IS NULL THEN
    INSERT INTO public.match_parent_family_members
      (family_id, parent_access_id, linked_by_parent_id)
    VALUES
      (v_invite.family_id, p_parent_access_id, p_parent_access_id);
  END IF;

  UPDATE public.match_parent_family_invitations
     SET accepted_at = now(),
         accepted_by_parent_id = p_parent_access_id
   WHERE id = v_invite.id
     AND accepted_at IS NULL
     AND revoked_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation acceptance could not be completed';
  END IF;

  RETURN jsonb_build_object('ok', true, 'family_id', v_invite.family_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_parent_family_invitation(text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_parent_family_invitation(text, bigint) TO service_role;
