begin;
alter table public.coach_push_subscriptions
  add column if not exists invalidated_at timestamptz,
  add column if not exists invalidation_reason text,
  add column if not exists last_provider_error text;

comment on column public.coach_push_subscriptions.revoked_at is
  'Set only when the Coach explicitly disables push or removes this device.';
comment on column public.coach_push_subscriptions.invalidated_at is
  'Set when the push provider confirms this endpoint is gone (HTTP 404/410); distinct from user revocation.';

commit;
