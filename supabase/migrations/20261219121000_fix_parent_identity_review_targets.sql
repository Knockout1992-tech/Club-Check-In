-- Parent identity review must identify the original and later accounts explicitly.
alter table public.match_parent_registration_reviews
  add column if not exists original_parent_access_id bigint references public.match_parent_access(id),
  add column if not exists later_parent_access_id bigint references public.match_parent_access(id);

-- Reconcile pending reviews against the actual account records, not the
-- manually maintained register row as if it were proof of a rejected account.
with candidates as (
  select r.id as review_id, original.id as original_id, later.id as later_id, later.parent_name as later_name
  from public.match_parent_registration_reviews r
  join public.match_parent_rejected_register rr on rr.id=r.rejected_register_id
  join public.match_parent_access later
    on later.normalised_name=rr.normalised_name
   and later.disabled_at is null
  join lateral (
    select p.id
    from public.match_parent_access p
    where p.id<>later.id and p.disabled_at is null
      and p.created_at<later.created_at
      and public.parent_names_may_match(p.parent_name,later.parent_name)
    order by p.created_at,p.id
    limit 1
  ) original on true
  where r.status='pending'
    and (r.linked_parent_access_id is null or r.linked_parent_access_id<>later.id)
)
update public.match_parent_registration_reviews r
set submitted_parent_name=c.later_name,
    linked_parent_access_id=c.later_id,
    original_parent_access_id=c.original_id,
    later_parent_access_id=c.later_id
from candidates c
where r.id=c.review_id;

-- Transfer any temporary hold from the earlier account to the later account.
update public.match_parent_access earlier
set review_blocked_at=null,review_block_reason=null,review_register_id=null,updated_at=now()
where earlier.review_blocked_at is not null
  and exists (
    select 1 from public.match_parent_registration_reviews r
    where r.status='pending' and r.original_parent_access_id=earlier.id
  );

update public.match_parent_access later
set review_blocked_at=coalesce(later.review_blocked_at,now()),
    review_block_reason='Possible name variation with an earlier Parent Portal account. Admin review required; this is not proof of identity.',
    rejected_name_reviewed_at=null,updated_at=now()
where exists (
  select 1 from public.match_parent_registration_reviews r
  where r.status='pending' and r.later_parent_access_id=later.id
);

create or replace function public.record_parent_registration_review_decision(
  p_review_id bigint, p_decision text, p_notes text, p_actor_person_id text
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
  v_review public.match_parent_registration_reviews%rowtype;
  v_parent public.match_parent_access%rowtype;
  v_target_parent_id bigint;
  v_now timestamptz := now();
begin
  if p_review_id is null or p_review_id<1 or p_decision not in ('cleared','rejected')
     or char_length(btrim(coalesce(p_notes,'')))<5 or char_length(coalesce(p_notes,''))>2000
     or p_actor_person_id is null or p_actor_person_id='' then
    return jsonb_build_object('ok',false,'reason','invalid_request');
  end if;
  select * into v_review from public.match_parent_registration_reviews where id=p_review_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','review_not_found'); end if;
  if v_review.status<>'pending' then return jsonb_build_object('ok',false,'reason','already_decided'); end if;

  -- Use the explicitly linked later account for newer reviews. Older
  -- pre-account reviews retain their 30-day name-clearance behaviour.
  v_target_parent_id:=coalesce(v_review.later_parent_access_id,v_review.linked_parent_access_id);
  if v_target_parent_id is not null then
    select * into v_parent from public.match_parent_access where id=v_target_parent_id for update;
    if not found then return jsonb_build_object('ok',false,'reason','parent_not_found'); end if;

    if p_decision='cleared' then
      update public.match_parent_access set review_blocked_at=null,review_block_reason=null,
        review_register_id=null,rejected_name_reviewed_at=v_now,updated_at=v_now where id=v_parent.id;
    else
      update public.match_parent_access set verification_status='rejected',verified_at=null,verified_by_person_id=null,
        rejected_at=v_now,rejected_by_person_id=p_actor_person_id,rejection_reason=btrim(p_notes),
        review_blocked_at=null,review_block_reason=null,review_register_id=null,updated_at=v_now where id=v_parent.id;
    end if;

    insert into public.match_parent_verification_history
      (parent_access_id,parent_name_snapshot,action,previous_status,new_status,reason,actor_person_id,actor_role,rejected_register_id,details)
    values(v_parent.id,v_parent.parent_name,case when p_decision='cleared' then 'review_cleared' else 'rejected' end,
      coalesce(v_parent.verification_status,'pending'),
      case when p_decision='cleared' then coalesce(v_parent.verification_status,'pending') else 'rejected' end,
      btrim(p_notes),p_actor_person_id,'admin',v_review.rejected_register_id,
      jsonb_build_object('review_id',v_review.id,'original_parent_access_id',v_review.original_parent_access_id,
        'later_parent_access_id',v_target_parent_id));
  elsif p_decision='cleared' then
    insert into public.match_parent_registration_name_clearances
      (normalised_name,cleared_by_person_id,clearance_reason,created_at,expires_at,consumed_at)
    values(v_review.normalised_name,p_actor_person_id,btrim(p_notes),v_now,v_now+interval '30 days',null)
    on conflict(normalised_name) do update
      set cleared_by_person_id=excluded.cleared_by_person_id,
          clearance_reason=excluded.clearance_reason,created_at=excluded.created_at,
          expires_at=excluded.expires_at,consumed_at=null;
  end if;

  update public.match_parent_registration_reviews
    set status=p_decision,reviewed_at=v_now,reviewed_by_person_id=p_actor_person_id,review_notes=btrim(p_notes)
    where id=p_review_id;
  return jsonb_build_object('ok',true,'target_parent_access_id',v_target_parent_id);
end;
$function$;

revoke all on function public.record_parent_registration_review_decision(bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.record_parent_registration_review_decision(bigint,text,text,text) to service_role;

-- Do not retroactively apply a rejected-register entry to accounts created before it.
create or replace function public.verify_parent_pin_attempt(p_parent_access_id bigint,p_supplied_hash text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_account public.match_parent_access%rowtype;
 v_attempts integer;
 v_locked_until timestamptz;
 v_register_id bigint;
 v_register_name text;
 v_original public.match_parent_access%rowtype;
begin
 if p_parent_access_id is null or p_parent_access_id<1 or p_supplied_hash is null or p_supplied_hash !~ '^[0-9a-f]{64}$'
 then return jsonb_build_object('ok',false,'reason','invalid_request'); end if;
 select * into v_account from public.match_parent_access where id=p_parent_access_id for update;
 if not found then return jsonb_build_object('ok',false,'reason','account_not_found'); end if;
 if v_account.disabled_at is not null then return jsonb_build_object('ok',false,'reason','account_disabled'); end if;
 if v_account.locked_until is not null and v_account.locked_until>now() then return jsonb_build_object('ok',false,'reason','account_locked'); end if;
 if v_account.pin_hash is distinct from p_supplied_hash then
   v_attempts:=coalesce(v_account.failed_attempts,0)+1;
   if v_attempts>=5 then
     v_locked_until:=now()+interval '10 minutes';
     update public.match_parent_access set failed_attempts=0,locked_until=v_locked_until,updated_at=now() where id=v_account.id;
     return jsonb_build_object('ok',false,'reason','five_failed_attempts');
   end if;
   update public.match_parent_access set failed_attempts=v_attempts,locked_until=null,updated_at=now() where id=v_account.id;
   return jsonb_build_object('ok',false,'reason','incorrect_pin');
 end if;
 update public.match_parent_access set failed_attempts=0,locked_until=null,updated_at=now() where id=v_account.id;
 if v_account.verification_status='rejected' then return jsonb_build_object('ok',false,'reason','parent_rejected'); end if;

 select r.id,r.parent_name into v_register_id,v_register_name
 from public.match_parent_rejected_register r
 where r.active=true and r.created_at<=v_account.created_at
   and public.parent_names_may_match(v_account.parent_name,r.parent_name)
 order by r.created_at desc,r.id desc limit 1;

 if v_register_id is not null and
   (v_account.review_blocked_at is null or v_account.review_register_id is distinct from v_register_id) then
   select * into v_original from public.match_parent_access p
    where p.id<>v_account.id and p.disabled_at is null and p.created_at<v_account.created_at
      and public.parent_names_may_match(p.parent_name,v_account.parent_name)
    order by p.created_at desc,p.id desc limit 1;

   update public.match_parent_access set review_blocked_at=now(),
     review_block_reason='Possible name variation match with an earlier Parent Portal account or register entry. Admin review required; this is not proof of identity.',
     review_register_id=v_register_id,rejected_name_reviewed_at=null,updated_at=now() where id=v_account.id;

   insert into public.match_parent_verification_history(parent_access_id,parent_name_snapshot,action,previous_status,new_status,reason,rejected_register_id,details)
   values(v_account.id,v_account.parent_name,'rejected_register_match',coalesce(v_account.verification_status,'pending'),
     coalesce(v_account.verification_status,'pending'),'Possible name variation match; Admin review required. No automatic rejection.',
     v_register_id,jsonb_build_object('matched_register_entry_id',v_register_id,'matched_name',v_register_name,
       'original_parent_access_id',case when v_original.id is null then null else v_original.id end));

   insert into public.match_parent_registration_reviews(submitted_parent_name,rejected_register_id,status,
     linked_parent_access_id,original_parent_access_id,later_parent_access_id)
   values(v_account.parent_name,v_register_id,'pending',v_account.id,
     case when v_original.id is null then null else v_original.id end,v_account.id)
   on conflict(normalised_name) where status='pending' do nothing;
   return jsonb_build_object('ok',false,'reason','parent_review_required');
 end if;
 if v_account.review_blocked_at is not null then return jsonb_build_object('ok',false,'reason','parent_review_required'); end if;
 return jsonb_build_object('ok',true,'parent_access_id',v_account.id,'parent_name',v_account.parent_name,'verification_status',v_account.verification_status);
end;
$function$;
