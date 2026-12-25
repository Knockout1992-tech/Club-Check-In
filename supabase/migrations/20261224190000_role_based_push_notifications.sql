begin;

-- Role-scoped push settings for ordinary Admin and First Aider accounts.
-- Dashboard deliveries remain the source of truth and are never gated by these settings.
create table if not exists public.role_push_preferences (
    person_id text not null references public.approved_users(person_id) on delete cascade,
    role_key text not null check (role_key in ('admin','first_aider')),
    push_enabled boolean not null default false,
    category_preferences jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now(),
    primary key (person_id, role_key),
    constraint role_push_preferences_object check (jsonb_typeof(category_preferences)='object')
);

create table if not exists public.role_push_subscriptions (
    id uuid primary key default gen_random_uuid(),
    person_id text not null references public.approved_users(person_id) on delete cascade,
    role_key text not null check (role_key in ('admin','first_aider')),
    installation_id text not null references public.installations(installation_id) on delete cascade,
    endpoint text not null,
    p256dh text not null,
    auth_secret text not null,
    device_label text not null default 'Registered device',
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    revoked_at timestamptz,
    constraint role_push_subscription_endpoint_role unique(endpoint,role_key)
);
create index if not exists role_push_subscriptions_person_role_idx
    on public.role_push_subscriptions(person_id,role_key,last_seen_at desc)
    where revoked_at is null;

alter table public.role_push_preferences enable row level security;
alter table public.role_push_subscriptions enable row level security;
revoke all on public.role_push_preferences, public.role_push_subscriptions from public, anon, authenticated;
grant all on public.role_push_preferences, public.role_push_subscriptions to service_role;

-- Coach keeps its established preference/device API. Add a master switch while
-- retaining the existing default-on behaviour for current Coach accounts.
alter table public.coach_notification_preferences
    add column if not exists push_enabled boolean not null default true;

-- Every ordinary Admin / First Aider dashboard alert gets an independent push
-- delivery row. The dashboard row is inserted first and remains untouched if
-- push is disabled, unavailable or fails.
create or replace function public.queue_role_push_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_rule_category text;
    v_rule_channels text[];
begin
    if new.channel <> 'dashboard' or new.recipient_role not in ('admin','first_aider') then
        return new;
    end if;

    select r.category,r.channels into v_rule_category,v_rule_channels
      from public.notification_events e
      join public.notification_rules r on r.rule_key=e.rule_key
     where e.id=new.event_id;

    if not ('push'=any(coalesce(v_rule_channels,array['dashboard']::text[]))) then
        return new;
    end if;

    if (new.recipient_role='admin' and v_rule_category <> 'admin')
       or (new.recipient_role='first_aider' and v_rule_category <> 'first_aid') then
        return new;
    end if;

    insert into public.notification_deliveries
        (event_id,recipient_role,recipient_id,installation_id,channel,status,scheduled_for,dedupe_key)
    values
        (new.event_id,new.recipient_role,new.recipient_id,'','push','queued',new.scheduled_for,
         new.event_id::text || ':' || new.recipient_role || ':' || new.recipient_id || ':push')
    on conflict (dedupe_key) do nothing;

    return new;
end;
$function$;

drop trigger if exists trg_queue_role_push_delivery on public.notification_deliveries;
create trigger trg_queue_role_push_delivery
after insert or update of status on public.notification_deliveries
for each row
when (new.channel='dashboard' and new.status='sent' and new.recipient_role in ('admin','first_aider'))
execute function public.queue_role_push_delivery();

-- Dispatch push rows asynchronously. Failure to call the push worker must not
-- roll back or alter the dashboard delivery.
create or replace function public.dispatch_role_push_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
    v_project_url text;
    v_publishable_key text;
    v_webhook_secret text;
begin
    if new.channel <> 'push' or new.recipient_role not in ('admin','first_aider') then
        return new;
    end if;

    select decrypted_secret into v_project_url
      from vault.decrypted_secrets where name='coach_push_project_url';
    select decrypted_secret into v_publishable_key
      from vault.decrypted_secrets where name='coach_push_publishable_key';
    select decrypted_secret into v_webhook_secret
      from vault.decrypted_secrets where name='coach_push_webhook_secret';

    if v_project_url is null or v_publishable_key is null or v_webhook_secret is null then
        raise warning 'Role push dispatch secrets missing; delivery % remains queued', new.id;
        return new;
    end if;

    begin
        perform net.http_post(
            url := v_project_url || '/functions/v1/role_push_dispatch',
            body := jsonb_build_object('type','INSERT','table','notification_deliveries',
                                       'schema','public','record',to_jsonb(new)),
            headers := jsonb_build_object(
                'Content-Type','application/json',
                'apikey',v_publishable_key,
                'x-role-push-secret',v_webhook_secret
            ),
            timeout_milliseconds := 5000
        );
    exception when others then
        raise warning 'Role push dispatch request failed for delivery %: %',new.id,sqlerrm;
    end;

    return new;
end;
$function$;

drop trigger if exists trg_dispatch_role_push_delivery on public.notification_deliveries;
create trigger trg_dispatch_role_push_delivery
after insert on public.notification_deliveries
for each row
when (new.channel='push' and new.recipient_role in ('admin','first_aider'))
execute function public.dispatch_role_push_delivery();

commit;
