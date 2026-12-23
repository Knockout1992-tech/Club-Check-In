# Database & Access change record — 23 December 2026

## Change: require a personal session for attendance auto-close

**Supabase project:** `muxxlewtqhpckhoqeinn`  
**Migration name:** `require_personal_session_for_attendance_auto_close`  
**Recorded migration versions:** `20261223120640` and `20261223120651` (the migration tool reported success twice; both entries must be reconciled against the live migration ledger before any future migration is applied).

### Why this changed

The attendance housekeeping RPC `public.auto_close_previous_attendance_registers` was a SECURITY DEFINER function that previously relied on the legacy installation access-code verifier for Coach access. The current authentication design requires individual Coach sessions for normal Coach operations. The shared Coach PIN is intended only for one-time personal PIN setup.

### Exact live change applied

The live function is now the three-argument signature:

```sql
public.auto_close_previous_attendance_registers(
  supplied_code text,
  supplied_role text,
  supplied_installation_id text
)
```

Its body:
- permits only `coach` or `senior` roles;
- requires a non-empty installation ID and a valid active installation;
- calls `public.get_authenticated_person_id(supplied_code, supplied_role, supplied_installation_id)`;
- rejects the request if no authenticated person is returned;
- then performs the existing previous-day register close loop, taking row locks, creating the attendance history snapshot before setting `closed_automatically = true`, and returning the number closed.

The function retains `SECURITY DEFINER` and `SET search_path TO ''`.

Privileges:
- `PUBLIC` execute revoked;
- `anon` and `authenticated` execute retained so the PostgREST RPC can be called, with authorization enforced inside the function.

The obsolete zero-argument overload was revoked and dropped. A live catalogue check confirmed exactly one overload remains and that it is `auto_close_previous_attendance_registers(text,text,text)`.

### Compatibility check

The existing personal-login flow in `js/auth.js` sets `currentAccessPIN = data.session_token` after successful personal PIN/passkey authentication, then calls `autoClosePreviousAttendanceRegisters()`. The attendance client passes that value as `supplied_code`, so the personal Coach session token is accepted by `get_authenticated_person_id`.

The legacy PIN screen in `js/pin.js` still holds the shared PIN in `currentAccessPIN`. The current `js/auth.js` flow calls `showPIN("senior")` only for the protected System Admin account; no `showPIN("coach")` call site was found in the current main-branch search. If the legacy screen is nevertheless invoked for Coach login, its auto-close housekeeping request will be rejected; the client catches the RPC error and does not abort login. Do not restore shared-PIN access to this RPC.

### Verification performed

- Live catalogue confirms exactly one overload remains.
- Live catalogue confirms the retained function has `search_path=""`.
- Live ACL confirms `anon` and `authenticated` can invoke the RPC; `PUBLIC` no longer has execute.
- A direct check using an invalid credential and invalid installation returned no authenticated person (`true` for the rejection assertion).
- No attendance rows, parent/child records, user accounts, or installation records were modified by this migration.
- No application source files or production deployment were changed as part of this database migration.
- Security advisor output still contains general RLS/no-policy and SECURITY DEFINER advisories. Those are separate findings and have not been waived by this change.

### Recovery / rollback notes

**Do not roll back by granting the old shared Coach PIN route.** That would reintroduce the security weakness this migration removes.

The safe recovery path is forward-fix: if legitimate personal-session attendance auto-close fails, inspect the live function definition, `get_authenticated_person_id(text,text,text)`, installation access, and the app's `currentAuthSessionToken` flow. Reapply the corrected function body through a new, uniquely named migration after testing.

The prior function body was not preserved in this change record before replacement. Therefore this document intentionally does not invent a rollback body. Before any rollback, recover the exact prior definition from a verified database backup or migration source, review it, and obtain explicit approval.

### Operational status

**Database guard applied; targeted catalogue and invalid-credential checks passed.**  
**Not yet a full release sign-off:** verify a genuine personal Coach login and Senior/Admin login in production, confirm prior-day attendance close behaviour and history snapshots, and confirm the legacy Coach PIN route is not used. No production app deployment was performed by this change.


### Exact current function definition (recovery copy)

This is the exact definition read back from the live database after the migration. Keep it with the migration record so the secured version can be restored if a later change damages it.

```sql
CREATE OR REPLACE FUNCTION public.auto_close_previous_attendance_registers(
    supplied_code text,
    supplied_role text,
    supplied_installation_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_register_id bigint;
    v_closed_count integer := 0;
BEGIN
    IF supplied_role IS NULL
       OR supplied_role NOT IN ('coach', 'senior')
       OR supplied_installation_id IS NULL
       OR btrim(supplied_installation_id) = ''
       OR public.verify_installation_access(supplied_installation_id) IS NULL
       OR public.get_authenticated_person_id(
            supplied_code,
            supplied_role,
            supplied_installation_id
       ) IS NULL THEN
        RAISE EXCEPTION 'Not authorised to close attendance registers';
    END IF;

    FOR v_register_id IN
        SELECT id
        FROM public.attendance_registers
        WHERE register_date < CURRENT_DATE
          AND submitted = false
          AND closed_automatically = false
        FOR UPDATE
    LOOP
        IF NOT public.create_attendance_history_snapshot(v_register_id) THEN
            RAISE EXCEPTION
                'Unable to create history for register %',
                v_register_id;
        END IF;

        UPDATE public.attendance_registers
        SET closed_automatically = true,
            updated_at = now()
        WHERE id = v_register_id
          AND submitted = false
          AND closed_automatically = false;

        IF FOUND THEN
            v_closed_count := v_closed_count + 1;
        END IF;
    END LOOP;

    RETURN v_closed_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.auto_close_previous_attendance_registers(text, text, text)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auto_close_previous_attendance_registers(text, text, text)
    TO anon, authenticated;
```

To recover the secured state, execute the above definition and grants as a **new, uniquely named migration** after checking the live function signature and migration ledger. Do not use it as a reason to restore the former shared-Coach-PIN behaviour.
