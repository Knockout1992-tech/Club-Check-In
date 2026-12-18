-- Align the processor register columns with the PIN-gated processor management RPC.
alter table public.privacy_processors add column if not exists data_location text not null default '';
alter table public.privacy_processors add column if not exists security_review_status text not null default 'needs_review';
alter table public.privacy_processors add column if not exists subprocessor_notes text not null default '';
alter table public.privacy_processors add column if not exists international_transfer boolean not null default false;
alter table public.privacy_processors add column if not exists transfer_safeguards text not null default '';
alter table public.privacy_processors add column if not exists review_due_at timestamptz;
alter table public.privacy_processors add column if not exists evidence_notes text not null default '';

update public.privacy_processors set
 data_location=coalesce(data_location,''),
 security_review_status=case when status='approved' then 'approved' when status='action_required' then 'action_required' else 'needs_review' end,
 subprocessor_notes=coalesce(nullif(subprocessor_notes,''),subprocessor_details,''),
 international_transfer=international_transfer or coalesce(international_transfer_details,'')<>'',
 transfer_safeguards=coalesce(nullif(transfer_safeguards,''),transfer_safeguard,''),
 review_due_at=coalesce(review_due_at,security_review_due_at::timestamptz),
 evidence_notes=coalesce(nullif(evidence_notes,''),notes,'');

drop function if exists public.save_privacy_processor(text,bigint,text,text,text,text,text,text,text,text,text,date,text,text);
