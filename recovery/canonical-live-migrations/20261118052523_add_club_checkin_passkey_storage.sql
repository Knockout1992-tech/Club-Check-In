
create table if not exists public.club_checkin_passkeys (
    id uuid primary key default gen_random_uuid(),
    person_id text not null references public.approved_users(person_id) on delete cascade,
    installation_id text not null references public.installations(installation_id) on delete cascade,
    credential_id text not null unique,
    public_key text not null,
    sign_count bigint not null default 0,
    transports text[] not null default '{}',
    device_type text,
    backed_up boolean not null default false,
    created_at timestamptz not null default now(),
    last_used_at timestamptz,
    active boolean not null default true,
    constraint club_checkin_passkeys_person_installation_unique unique(person_id, installation_id)
);

create table if not exists public.club_checkin_webauthn_challenges (
    id uuid primary key default gen_random_uuid(),
    person_id text not null references public.approved_users(person_id) on delete cascade,
    installation_id text not null references public.installations(installation_id) on delete cascade,
    operation text not null check (operation in ('registration','authentication')),
    challenge text not null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
);

create index if not exists club_checkin_webauthn_challenges_expiry_idx
    on public.club_checkin_webauthn_challenges(expires_at);

alter table public.club_checkin_passkeys enable row level security;
alter table public.club_checkin_webauthn_challenges enable row level security;

revoke all on public.club_checkin_passkeys from anon, authenticated;
revoke all on public.club_checkin_webauthn_challenges from anon, authenticated;
grant all on public.club_checkin_passkeys to service_role;
grant all on public.club_checkin_webauthn_challenges to service_role;
