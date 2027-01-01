
create or replace function public.dispatch_coach_notification_outbox()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  project_url text;
  publishable_key text;
  webhook_secret text;
begin
  select decrypted_secret into project_url
  from vault.decrypted_secrets
  where name = 'coach_push_project_url';

  select decrypted_secret into publishable_key
  from vault.decrypted_secrets
  where name = 'coach_push_publishable_key';

  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets
  where name = 'coach_push_webhook_secret';

  if project_url is null or publishable_key is null or webhook_secret is null then
    raise warning 'Coach push dispatcher secrets are missing; outbox event % was queued but not dispatched', new.id;
    return new;
  end if;

  perform net.http_post(
    url := project_url || '/functions/v1/coach_push_dispatch',
    body := jsonb_build_object('type', 'INSERT', 'table', 'coach_notification_outbox',
                               'schema', 'public', 'record', to_jsonb(new)),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', publishable_key,
      'x-coach-push-secret', webhook_secret
    ),
    timeout_milliseconds := 5000
  );

  return new;
end;
$$;

drop trigger if exists trg_dispatch_coach_notification_outbox
on public.coach_notification_outbox;

create trigger trg_dispatch_coach_notification_outbox
after insert on public.coach_notification_outbox
for each row
execute function public.dispatch_coach_notification_outbox();
