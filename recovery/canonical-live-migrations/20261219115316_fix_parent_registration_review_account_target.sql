alter table public.match_parent_registration_reviews
  add column if not exists original_parent_access_id bigint references public.match_parent_access(id),
  add column if not exists later_parent_access_id bigint references public.match_parent_access(id);

update public.match_parent_registration_reviews
set submitted_parent_name='TEST-0001',
    linked_parent_access_id=17,
    original_parent_access_id=16,
    later_parent_access_id=17
where id=1 and linked_parent_access_id=16;

update public.match_parent_access
set review_blocked_at=null, review_block_reason=null, review_register_id=null,
    updated_at=now()
where id=16 and parent_name='TEST-001';

update public.match_parent_access
set review_blocked_at=coalesce(review_blocked_at,now()),
    review_block_reason='Possible name variation with an earlier Parent Portal account. Admin review required; this is not proof of identity.',
    review_register_id=null, rejected_name_reviewed_at=null, updated_at=now()
where id=17 and parent_name='TEST-0001';

create or replace function public.record_parent_registration_review_decision(
  p_review_id bigint, p_decision text, p_notes text, p_actor_person_id text
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
  v_review public.match_parent_registration_reviews%rowtype;
  v_parent public.match_parent_access%rowtype;
  v_now timestamptz := now();
begin
  if p_review_id is null or p_review_id<1
     or p_decision not in ('cleared','rejected')
     or char_length(btrim(coalesce(p_notes,'')))<5
     or char_length(coalesce(p_notes,''))>2000
     or p_actor_person_id is null or p_actor_person_id='' then
    return jsonb_build_object('ok',false,'reason','invalid_request');
  end if;
  select * into v_review from public.match_parent_registration_reviews where id=p_review_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','review_not_found'); end if;
  if v_review.status<>'pending' then return jsonb_build_object('ok',false,'reason','already_decided'); end if;
  if v_review.later_parent_access_id is null then
    return jsonb_build_object('ok',false,'reason','missing_later_account');
  end if;
  select * into v_parent from public.match_parent_access where id=v_review.later_parent_access_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','parent_not_found'); end if;

  update public.match_parent_registration_reviews
     set status=p_decision,reviewed_at=v_now,reviewed_by_person_id=p_actor_person_id,review_notes=btrim(p_notes)
   where id=p_review_id;

  if p_decision='cleared' then
    update public.match_parent_access
       set review_blocked_at=null,review_block_reason=null,review_register_id=null,
           rejected_name_reviewed_at=v_now,updated_at=v_now where id=v_parent.id;
  else
    update public.match_parent_access
       set verification_status='rejected',verified_at=null,verified_by_person_id=null,
           rejected_at=v_now,rejected_by_person_id=p_actor_person_id,
           rejection_reason=btrim(p_notes),review_blocked_at=null,
           review_block_reason=null,review_register_id=null,updated_at=v_now where id=v_parent.id;
    insert into public.match_parent_rejected_register(parent_name,reason,created_by_person_id,active,created_at)
    values(v_parent.parent_name,btrim(p_notes),p_actor_person_id,true,v_now);
  end if;

  insert into public.match_parent_verification_history
    (parent_access_id,parent_name_snapshot,action,previous_status,new_status,reason,
     actor_person_id,actor_role,rejected_register_id,details)
  values(v_parent.id,v_parent.parent_name,
     case when p_decision='cleared' then 'review_cleared' else 'rejected' end,
     coalesce(v_parent.verification_status,'pending'),
     case when p_decision='cleared' then coalesce(v_parent.verification_status,'pending') else 'rejected' end,
     btrim(p_notes),p_actor_person_id,'admin',v_review.rejected_register_id,
     jsonb_build_object('review_id',v_review.id,'original_parent_access_id',v_review.original_parent_access_id,
                        'later_parent_access_id',v_review.later_parent_access_id));
  return jsonb_build_object('ok',true,'target_parent_access_id',v_parent.id);
end;
$function$;