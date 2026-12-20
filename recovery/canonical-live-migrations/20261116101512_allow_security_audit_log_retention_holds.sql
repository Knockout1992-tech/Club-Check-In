alter table public.retention_holds
drop constraint retention_holds_target_allowed;

alter table public.retention_holds
add constraint retention_holds_target_allowed
check (
  (policy_key = 'attendance_individual' and target_table = 'attendance_records')
  or
  (policy_key in ('match_availability','cancelled_fixture_responses') and target_table = 'match_availability')
  or
  (policy_key = 'invitation_tokens' and target_table in ('match_parent_family_invitations','match_parent_family_invites'))
  or
  (policy_key = 'security_logs' and target_table in ('installation_access_attempts','system_admin_audit_log'))
  or
  (policy_key = 'parent_portal_security_audit' and target_table = 'system_admin_audit_log')
  or
  (policy_key = 'parent_family_links' and target_table = 'match_parent_access')
  or
  (policy_key = 'archived_players' and target_table = 'players')
);