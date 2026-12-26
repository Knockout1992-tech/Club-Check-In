begin;

insert into public.notification_rules
    (rule_key, category, title, description, trigger_type, trigger_event,
     recipient_roles, channel, channels, timing_mode, timing_offset_days,
     frequency_mode, grouping_enabled, grouping_window_minutes, sort_order)
values
    ('coach_club_communication_updated', 'coach',
     'Club communication updated',
     'Notify active Coaches when an Admin explicitly sends an update to a published Club Communication.',
     'event', 'club_communication.updated',
     array['coach'], 'push', array['dashboard','push'], 'immediate', 0,
     'once', false, 0, 72),
    ('admin_club_communication_updated', 'admin',
     'Club communication updated',
     'Notify active Admins when an Admin explicitly sends an update to a published Club Communication.',
     'event', 'club_communication.updated',
     array['admin'], 'push', array['dashboard','push'], 'immediate', 0,
     'once', false, 0, 73)
on conflict (rule_key) do update set
    category=excluded.category,
    title=excluded.title,
    description=excluded.description,
    trigger_type=excluded.trigger_type,
    trigger_event=excluded.trigger_event,
    recipient_roles=excluded.recipient_roles,
    channel=excluded.channel,
    channels=excluded.channels,
    updated_at=now();

commit;
