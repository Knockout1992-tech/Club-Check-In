begin;

create table if not exists public.club_announcements (
    id uuid primary key default gen_random_uuid(),
    title text not null check (char_length(btrim(title)) between 1 and 180),
    body text not null check (char_length(btrim(body)) between 1 and 12000),
    status text not null default 'draft' check (status in ('draft','published','archived')),
    priority text not null default 'normal' check (priority in ('normal','important')),
    pinned boolean not null default false,
    published_at timestamptz,
    expires_at timestamptz,
    archived_at timestamptz,
    created_by_person_id text not null references public.approved_users(person_id),
    updated_by_person_id text not null references public.approved_users(person_id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint club_announcements_expiry_after_publish
        check (expires_at is null or published_at is null or expires_at > published_at)
);

create index if not exists club_announcements_feed_idx
    on public.club_announcements (status, published_at desc, pinned desc, priority);

create table if not exists public.club_announcement_attachments (
    id uuid primary key default gen_random_uuid(),
    announcement_id uuid not null references public.club_announcements(id) on delete cascade,
    storage_path text not null unique,
    file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
    content_type text not null check (content_type in ('image/jpeg','image/png','image/webp','application/pdf')),
    file_size bigint not null check (file_size > 0 and file_size <= 15728640),
    uploaded_by_person_id text not null references public.approved_users(person_id),
    created_at timestamptz not null default now()
);

create index if not exists club_announcement_attachments_announcement_idx
    on public.club_announcement_attachments (announcement_id, created_at);

create table if not exists public.club_announcement_reads (
    announcement_id uuid not null references public.club_announcements(id) on delete cascade,
    parent_access_id bigint not null references public.match_parent_access(id) on delete cascade,
    read_at timestamptz not null default now(),
    primary key (announcement_id, parent_access_id)
);

create table if not exists public.club_announcement_audit (
    id bigint generated always as identity primary key,
    announcement_id uuid references public.club_announcements(id) on delete set null,
    actor_person_id text not null references public.approved_users(person_id),
    action text not null check (action in ('created','edited','published','archived','attachment_added','attachment_removed')),
    old_values jsonb not null default '{}'::jsonb,
    new_values jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index if not exists club_announcement_audit_history_idx
    on public.club_announcement_audit (announcement_id, created_at desc);

alter table public.club_announcements enable row level security;
alter table public.club_announcement_attachments enable row level security;
alter table public.club_announcement_reads enable row level security;
alter table public.club_announcement_audit enable row level security;

revoke all on public.club_announcements from anon, authenticated;
revoke all on public.club_announcement_attachments from anon, authenticated;
revoke all on public.club_announcement_reads from anon, authenticated;
revoke all on public.club_announcement_audit from anon, authenticated;

grant all on public.club_announcements to service_role;
grant all on public.club_announcement_attachments to service_role;
grant all on public.club_announcement_reads to service_role;
grant all on public.club_announcement_audit to service_role;
grant usage, select on sequence public.club_announcement_audit_id_seq to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'club-announcements',
    'club-announcements',
    false,
    15728640,
    array['image/jpeg','image/png','image/webp','application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

commit;
