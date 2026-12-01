-- MESSAY Commercial - Integrite financiere V1
-- Migration transactionnelle, sans suppression de donnees.
-- Ne pas executer directement en production sans audit prealable.

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  c record;
  existing_def text;
  existing_valid boolean;
BEGIN
  FOR c IN
    SELECT *
    FROM (VALUES
      (
        'public.messay_bus_affectations',
        'messay_fin_affectation_company_uk',
        'UNIQUE (id, company_id)'
      ),
      (
        'public.messay_bus_sieges_reservations',
        'messay_fin_hold_company_affectation_uk',
        'UNIQUE (id, company_id, affectation_id)'
      ),
      (
        'public.messay_bus_sieges_reservations',
        'messay_reservation_affectation_company_gare_fk',
        'FOREIGN KEY (affectation_id, company_id, gare_id) REFERENCES messay_bus_affectations(id, company_id, gare_id) ON DELETE RESTRICT'
      ),
      (
        'public.messay_interurbain_payment_intents',
        'messay_fin_intent_affectation_company_fk',
        'FOREIGN KEY (affectation_id, company_id) REFERENCES messay_bus_affectations(id, company_id) ON DELETE RESTRICT'
      ),
      (
        'public.messay_interurbain_payment_intents',
        'messay_fin_intent_hold_company_affectation_fk',
        'FOREIGN KEY (hold_id, company_id, affectation_id) REFERENCES messay_bus_sieges_reservations(id, company_id, affectation_id) ON DELETE RESTRICT'
      ),
      (
        'public.messay_interurbain_payment_intents',
        'messay_fin_intent_ticket_relation_uk',
        'UNIQUE (id, hold_id, affectation_id, company_id)'
      ),
      (
        'public.tickets',
        'messay_fin_ticket_intent_relation_fk',
        'FOREIGN KEY (intent_id, hold_id, affectation_id, company_id) REFERENCES messay_interurbain_payment_intents(id, hold_id, affectation_id, company_id) ON DELETE RESTRICT'
      ),
      (
        'public.tickets',
        'messay_fin_ticket_links_required_check',
        'CHECK (((intent_id IS NULL) OR ((hold_id IS NOT NULL) AND (affectation_id IS NOT NULL) AND (company_id IS NOT NULL))))'
      )
    ) AS x(table_name, constraint_name, definition)
  LOOP
    IF to_regclass(c.table_name) IS NULL THEN
      RAISE EXCEPTION 'Table absente : %', c.table_name;
    END IF;

    SELECT
      pg_get_constraintdef(pc.oid),
      pc.convalidated
    INTO existing_def, existing_valid
    FROM pg_constraint pc
    WHERE pc.conrelid = to_regclass(c.table_name)
      AND pc.conname = c.constraint_name;

    IF FOUND THEN
      IF existing_def IS DISTINCT FROM c.definition
         OR existing_valid IS DISTINCT FROM true THEN
        RAISE EXCEPTION
          'Contrainte existante differente ou invalide : %',
          c.constraint_name;
      END IF;

      RAISE NOTICE 'Deja validee : %', c.constraint_name;
    ELSE
      EXECUTE format(
        'ALTER TABLE %s ADD CONSTRAINT %I %s',
        to_regclass(c.table_name),
        c.constraint_name,
        c.definition
      );

      RAISE NOTICE 'Installee : %', c.constraint_name;
    END IF;
  END LOOP;
END;
$$;

COMMIT;
