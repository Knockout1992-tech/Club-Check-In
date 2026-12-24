begin;

-- Recipient-level Coach push preferences. In-app Notification Centre deliveries
-- are intentionally unaffected by these channel preferences.
create table if not exists public.coach_notification_preferences (
    person_id text primary key
        references public.approved_users(person_id) on delete cascade,
    club_communications_enabled boolean not null default true,
    fixtures_enabled boolean not null default true,
    club_events_enabled boolean not null default true,
    updated_at timestamptz not null default now()
);

-- Store a short, derived display label only. Do not persist raw user-agent strings.
alter table public.coach_push_subscriptions
    add column if not exists device_label text not null default 'Registered device';

alter table public.coach_notification_preferences enable row level security;
revoke all on public.coach_notification_preferences from public, anon, authenticated;
grant all on public.coach_notification_preferences to service_role;

-- Access is mediated by coach_push_subscriptions Edge Function, which resolves
-- the person from a live personal Coach session and the active installation.
commit;
