
create or replace function public.parent_name_tokens(p_name text)
returns text[] language sql immutable parallel safe set search_path=''
as $$
 select coalesce(array_agg(t order by t),array[]::text[])
 from (select distinct lower(regexp_replace(x,'[^a-z0-9]','','g')) t
       from unnest(regexp_split_to_array(coalesce(p_name,''),'[^[:alnum:]]+')) x
       where length(regexp_replace(x,'[^a-z0-9]','','g'))>0) s
$$;

create or replace function public.parent_text_edit_distance(a text,b text)
returns integer language plpgsql immutable parallel safe set search_path=''
as $$
declare prev integer[]; curr integer[]; i integer; j integer; cost integer;
begin
 if a=b then return 0; end if;
 if length(a)=0 then return length(b); end if;
 if length(b)=0 then return length(a); end if;
 prev:=array(select generate_series(0,length(b)));
 for i in 1..length(a) loop
   curr:=array_fill(0,array[length(b)+1]);
   curr[1]:=i;
   for j in 1..length(b) loop
     cost:=case when substr(a,i,1)=substr(b,j,1) then 0 else 1 end;
     curr[j+1]:=least(curr[j]+1,prev[j+1]+1,prev[j]+cost);
   end loop;
   prev:=curr;
 end loop;
 return prev[length(b)+1];
end
$$;

create or replace function public.parent_names_may_match(p_left text,p_right text)
returns boolean language plpgsql immutable parallel safe set search_path=''
as $$
declare
 a text:=lower(regexp_replace(coalesce(p_left,''),'[^a-z0-9]','','g'));
 b text:=lower(regexp_replace(coalesce(p_right,''),'[^a-z0-9]','','g'));
 atokens text[]:=public.parent_name_tokens(p_left);
 btokens text[]:=public.parent_name_tokens(p_right);
 ta text; tb text; matched integer:=0; shorter integer;
begin
 if a='' or b='' then return false; end if;
 if a=b then return true; end if;
 if abs(length(a)-length(b))<=1 and greatest(length(a),length(b))>=5
    and public.parent_text_edit_distance(a,b)<=1 then return true; end if;
 if cardinality(atokens)=0 or cardinality(btokens)=0 then return false; end if;
 foreach ta in array atokens loop
   foreach tb in array btokens loop
     if ta=tb or (least(length(ta),length(tb))>=3 and abs(length(ta)-length(tb))<=1
       and public.parent_text_edit_distance(ta,tb)<=1) then
       matched:=matched+1; exit;
     end if;
   end loop;
 end loop;
 shorter:=least(cardinality(atokens),cardinality(btokens));
 return matched>=shorter and (matched>=2 or shorter=1);
end
$$;

create or replace function public.verify_parent_pin_attempt(p_parent_access_id bigint,p_supplied_hash text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_account public.match_parent_access%rowtype;
 v_attempts integer; v_locked_until timestamptz; v_register_id bigint; v_register_name text;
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
 where r.active=true and public.parent_names_may_match(v_account.parent_name,r.parent_name)
 order by r.created_at desc,r.id desc limit 1;
 if v_register_id is not null and
   (v_account.review_blocked_at is null or v_account.review_register_id is distinct from v_register_id) then
   update public.match_parent_access set review_blocked_at=now(),
     review_block_reason='Possible name match against rejected parent account: '||v_register_name||'. Admin review required.',
     review_register_id=v_register_id,rejected_name_reviewed_at=null,updated_at=now() where id=v_account.id;
   insert into public.match_parent_verification_history(parent_access_id,parent_name_snapshot,action,previous_status,new_status,reason,rejected_register_id,details)
   values(v_account.id,v_account.parent_name,'rejected_register_match',coalesce(v_account.verification_status,'pending'),
     coalesce(v_account.verification_status,'pending'),'Possible name variation match; Admin review required. No automatic rejection.',
     v_register_id,jsonb_build_object('matched_register_entry_id',v_register_id,'matched_name',v_register_name));
   insert into public.match_parent_registration_reviews(submitted_parent_name,rejected_register_id,status,linked_parent_access_id)
   values(v_account.parent_name,v_register_id,'pending',v_account.id)
   on conflict(normalised_name) where status='pending' do nothing;
   return jsonb_build_object('ok',false,'reason','parent_review_required');
 end if;
 if v_account.review_blocked_at is not null then return jsonb_build_object('ok',false,'reason','parent_review_required'); end if;
 return jsonb_build_object('ok',true,'parent_access_id',v_account.id,'parent_name',v_account.parent_name,'verification_status',v_account.verification_status);
end
$function$;

update public.match_parent_access p
set review_blocked_at=now(),review_block_reason='Possible name variation match against rejected parent account TEST-0001. Admin review required.',
 review_register_id=r.id,rejected_name_reviewed_at=null,updated_at=now()
from public.match_parent_rejected_register r
where p.parent_name='TEST-001' and r.parent_name='TEST-0001' and r.active=true
 and public.parent_names_may_match(p.parent_name,r.parent_name)
 and p.verification_status<>'rejected' and p.review_blocked_at is null;

insert into public.match_parent_registration_reviews(submitted_parent_name,rejected_register_id,status,linked_parent_access_id)
select p.parent_name,r.id,'pending',p.id from public.match_parent_access p
join public.match_parent_rejected_register r on r.active=true and public.parent_names_may_match(p.parent_name,r.parent_name)
where p.parent_name='TEST-001' and p.verification_status<>'rejected'
on conflict(normalised_name) where status='pending' do nothing;
