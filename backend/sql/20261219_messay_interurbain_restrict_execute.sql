-- MESSAY : restriction des fonctions sensibles.
-- Valide sur Neon STAGING le 19 decembre 2026.
-- Ne pas appliquer automatiquement en production.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15s';

REVOKE EXECUTE ON FUNCTION
public.messay_interurbain_finaliser_paiement(
    uuid, jsonb
)
FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION
public.messay_interurbain_valider_embarquement(
    text, uuid, uuid, uuid
)
FROM PUBLIC;

DO $$
DECLARE
    fonction regprocedure;
BEGIN
    FOREACH fonction IN ARRAY ARRAY[
        'public.messay_interurbain_finaliser_paiement(uuid,jsonb)'::regprocedure,
        'public.messay_interurbain_valider_embarquement(text,uuid,uuid,uuid)'::regprocedure
    ]
    LOOP
        IF has_function_privilege(
            'public', fonction::oid, 'EXECUTE'
        ) THEN
            RAISE EXCEPTION
                'PUBLIC conserve EXECUTE sur %',
                fonction;
        END IF;

        IF NOT has_function_privilege(
            'neondb_owner', fonction::oid, 'EXECUTE'
        ) THEN
            RAISE EXCEPTION
                'Backend non autorise sur %',
                fonction;
        END IF;
    END LOOP;
END;
$$;

COMMIT;
