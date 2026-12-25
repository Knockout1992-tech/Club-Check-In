
create table if not exists public.user_pin_migration_tokens (
    person_id text primary key references public.approved_users(person_id) on delete cascade,
    token_hash text not null,
    issued_by text not null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    consumed_at timestamptz
);
alter table public.user_pin_migration_tokens enable row level security;
revoke all on table public.user_pin_migration_tokens from anon, authenticated;
