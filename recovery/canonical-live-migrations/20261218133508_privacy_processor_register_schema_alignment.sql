
alter table public.privacy_processors
 add column if not exists data_location text not null default '',
 add column if not exists security_review_status text not null default 'needs_review'
   check(security_review_status in ('needs_review','in_progress','approved','action_required')),
 add column if not exists subprocessor_notes text not null default '',
 add column if not exists international_transfer boolean not null default false,
 add column if not exists transfer_safeguards text not null default '',
 add column if not exists review_due_at timestamptz,
 add column if not exists evidence_notes text not null default '';

update public.privacy_processors
 set security_review_status=case
  when status='approved' then 'approved'
  when status='action_required' then 'action_required'
  else 'needs_review' end,
 data_location=coalesce(data_location, ''),
 subprocessor_notes=coalesce(subprocessor_notes, ''),
 transfer_safeguards=coalesce(transfer_safeguards, ''),
 evidence_notes=coalesce(evidence_notes, '');

drop function if exists public.save_privacy_processor(text,bigint,text,text,text,text,text,text,text,date,text,text,text);
