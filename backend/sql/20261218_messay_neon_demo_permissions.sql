-- MESSAY NEON STAGING UNIQUEMENT.
-- Correction appliquee et verifiee le 18/12/2026.
-- Ne pas executer en Production.

BEGIN;

DO $guard$
BEGIN
    IF current_database() <> 'neondb'
       OR session_user <> 'neondb_owner' THEN
        RAISE EXCEPTION 'BASE NON AUTORISEE';
    END IF;
END;
$guard$;

REVOKE EXECUTE
ON FUNCTION public.messay_mobile_bloquer_place(uuid, uuid, uuid)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION public.messay_mobile_bloquer_place(uuid, uuid, uuid)
TO neondb_owner;

DO $check$
BEGIN
    IF has_function_privilege(
        'public',
        'public.messay_mobile_bloquer_place(uuid,uuid,uuid)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'PUBLIC EXECUTE ENCORE AUTORISE';
    END IF;

    IF NOT has_function_privilege(
        'neondb_owner',
        'public.messay_mobile_bloquer_place(uuid,uuid,uuid)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'OWNER EXECUTE MANQUANT';
    END IF;
END;
$check$;

COMMIT;
