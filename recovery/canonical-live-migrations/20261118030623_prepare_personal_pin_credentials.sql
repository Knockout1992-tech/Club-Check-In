
do $block$
begin
    if not exists (
        select 1
        from vault.decrypted_secrets
        where name = 'club-check-in-pin-fingerprint-key'
    ) then
        perform vault.create_secret(
            encode(extensions.gen_random_bytes(32), 'hex'),
            'club-check-in-pin-fingerprint-key',
            'Server-only HMAC key for enforcing unique personal Club Check-In PINs'
        );
    end if;
end;
$block$;

create table if not exists public.user_pin_credentials (
    person_id text primary key
        references public.approved_users(person_id) on delete cascade,
    pin_hash text not null,
    pin_fingerprint text not null unique,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.user_pin_login_attempts (
    installation_id text primary key,
    failed_attempts integer not null default 0,
    locked_until timestamptz,
    updated_at timestamptz not null default now(),
    constraint user_pin_login_attempts_failed_nonnegative
        check (failed_attempts >= 0)
);

alter table public.user_pin_credentials enable row level security;
alter table public.user_pin_login_attempts enable row level security;
revoke all on table public.user_pin_credentials from anon, authenticated;
revoke all on table public.user_pin_login_attempts from anon, authenticated;
