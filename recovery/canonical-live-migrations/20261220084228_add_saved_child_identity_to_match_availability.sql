alter table public.match_availability
  add column if not exists saved_child_id bigint null;

alter table public.match_availability
  add constraint match_availability_saved_child_id_fkey
  foreign key (saved_child_id)
  references public.match_parent_saved_children(id)
  on delete set null;

create index if not exists idx_match_availability_saved_child_id
  on public.match_availability(saved_child_id);

with candidates as (
  select
    ma.id as availability_id,
    sc.id as saved_child_id,
    count(*) over (partition by ma.id) as candidate_count
  from public.match_availability ma
  join public.match_submissions ms on ms.id = ma.submission_id
  join public.match_parent_saved_children sc
    on lower(regexp_replace(trim(sc.child_name), '[[:space:]]+', ' ', 'g')) =
       lower(regexp_replace(trim(ma.child_name), '[[:space:]]+', ' ', 'g'))
   and sc.age_group_id = ma.age_group_id
   and coalesce(lower(trim(sc.school_year)), '') =
       coalesce(lower(trim(ma.school_year)), '')
   and (
     (ms.family_id is not null and sc.family_id = ms.family_id)
     or
     (ms.family_id is null and sc.family_id is null
       and sc.owner_parent_id = ms.last_updated_by_parent_id)
   )
   and sc.active = true
)
update public.match_availability ma
set saved_child_id = c.saved_child_id
from candidates c
where c.availability_id = ma.id
  and c.candidate_count = 1
  and ma.saved_child_id is null;