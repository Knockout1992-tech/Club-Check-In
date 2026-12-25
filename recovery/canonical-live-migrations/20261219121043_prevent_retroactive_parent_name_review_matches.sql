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

 -- A register entry only applies to accounts created after the entry existed.
 -- This prevents later manual entries from retroactively blocking older accounts.
 select r.id,r.parent_name into v_register_id,v_register_name
 from public.match_parent_rejected_register r
 where r.active=true
   and r.created_at<=v_account.created_at
   and public.parent_names_may_match(v_account.parent_name,r.parent_name)
 order by r.created_at desc,r.id desc limit 1;

 if v_register_id is not null and
   (v_account.review_blocked_at is null or v_account.review_register_id is distinct from v_register_id) then
   select * into v_original from public.match_parent_access p
    where p.id<>v_account.id and p.disabled_at is null
      and p.created_at<v_account.created_at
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

   insert into public.match_parent_registration_reviews(
     submitted_parent_name,rejected_register_id,status,linked_parent_access_id,
     original_parent_access_id,later_parent_access_id)
   values(v_account.parent_name,v_register_id,'pending',v_account.id,
     case when v_original.id is null then null else v_original.id end,v_account.id)
   on conflict(normalised_name) where status='pending' do nothing;
   return jsonb_build_object('ok',false,'reason','parent_review_required');
 end if;
 if v_account.review_blocked_at is not null then return jsonb_build_object('ok',false,'reason','parent_review_required'); end if;
 return jsonb_build_object('ok',true,'parent_access_id',v_account.id,'parent_name',v_account.parent_name,'verification_status',v_account.verification_status);
end;
$function$;