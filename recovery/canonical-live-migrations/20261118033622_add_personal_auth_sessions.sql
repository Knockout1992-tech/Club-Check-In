
create table if not exists public.user_auth_sessions (
    id uuid primary key default extensions.gen_random_uuid(),
    person_id text not null references public.approved_users(person_id) on delete cascade,
    installation_id text not null,
    token_hash text not null unique,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    last_seen_at timestamptz not null default now(),
    revoked_at timestamptz
);

create index if not exists idx_user_auth_sessions_person
    on public.user_auth_sessions(person_id, expires_at desc);

create index if not exists idx_user_auth_sessions_installation
    on public.user_auth_sessions(installation_id, expires_at desc);

alter table public.user_auth_sessions enable row level security;
revoke all on table public.user_auth_sessions from anon, authenticated;
