-- Allow attachment-only announcements while retaining the message length limit.
-- Published announcements must still include either a message or an attachment;
-- that validation is enforced by manage_club_communications.

alter table public.club_announcements
  drop constraint if exists club_announcements_body_check;

alter table public.club_announcements
  add constraint club_announcements_body_check
  check (char_length(btrim(body)) between 0 and 12000);
