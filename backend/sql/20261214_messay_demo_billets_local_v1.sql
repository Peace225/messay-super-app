-- MESSAY : démonstration de billetterie, UNIQUEMENT sur messay_preprod_clone.
-- NE JAMAIS appliquer sur la base Supabase / PostgreSQL de PRODUCTION.
-- Démarrer avec : psql -X -v ON_ERROR_STOP=1 -d messay_preprod_clone -f ...
-- Les billets sont stockés dans un schéma séparé et jamais dans public.tickets.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'messay_preprod_clone' THEN
    RAISE EXCEPTION 'REFUS : migration de démonstration réservée à messay_preprod_clone';
  END IF;
END $guard$;

CREATE SCHEMA IF NOT EXISTS messay_demo;
REVOKE ALL ON SCHEMA messay_demo FROM PUBLIC;

CREATE TABLE IF NOT EXISTS messay_demo.billets_test (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id uuid NOT NULL UNIQUE,
  company_id uuid NOT NULL,
  affectation_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  passager_nom text NOT NULL CHECK (char_length(passager_nom) BETWEEN 2 AND 160),
  passager_telephone text NOT NULL CHECK (passager_telephone ~ '^\+?[0-9]{8,15}$'),
  montant_indicatif_xof integer NOT NULL CHECK (montant_indicatif_xof BETWEEN 0 AND 2500000),
  qr_code uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  statut text NOT NULL DEFAULT 'TEST' CHECK (statut='TEST'),
  siege_attribue integer NULL CHECK (siege_attribue BETWEEN 1 AND 120),
  cree_le timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT billets_test_hold_fk FOREIGN KEY (hold_id,company_id,affectation_id)
    REFERENCES public.messay_bus_sieges_reservations(id,company_id,affectation_id)
);
CREATE INDEX IF NOT EXISTS billets_test_actor_date_idx
  ON messay_demo.billets_test(actor_user_id, cree_le DESC);
REVOKE ALL ON messay_demo.billets_test FROM PUBLIC;

-- Une seule transaction SQL : verrou du départ, puis verrou de la réservation.
-- Aucun appel à GeniusPay, aucune écriture public.tickets ou intentions financières.
CREATE OR REPLACE FUNCTION messay_demo.finaliser_billet_test(
  p_hold_id uuid, p_actor uuid, p_nom text, p_telephone text
) RETURNS TABLE(billet_id uuid, qr_payload text, montant_indicatif_xof integer, statut text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO pg_catalog, public, messay_demo
AS $func$
DECLARE
  v_aid uuid;
  v_company_id uuid;
  v_gare_id uuid;
  v_depart timestamp;
  v_statut text;
  v_tarif integer;
  v_approuve boolean;
  v_certifie boolean;
  v_hold public.messay_bus_sieges_reservations%ROWTYPE;
  v_existing messay_demo.billets_test%ROWTYPE;
  v_created messay_demo.billets_test%ROWTYPE;
BEGIN
  IF p_hold_id IS NULL OR p_actor IS NULL OR p_nom IS NULL OR p_telephone IS NULL
     OR char_length(btrim(p_nom)) NOT BETWEEN 2 AND 160
     OR btrim(p_telephone) !~ '^\+?[0-9]{8,15}$' THEN
    RAISE EXCEPTION 'DEMO_PARAMETRES_INVALIDES' USING ERRCODE='22023';
  END IF;

  -- Lecture non verrouillée uniquement pour obtenir l'identifiant du départ.
  SELECT h.affectation_id INTO v_aid
  FROM public.messay_bus_sieges_reservations h WHERE h.id=p_hold_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEMO_HOLD_INTROUVABLE' USING ERRCODE='P0002';
  END IF;

  SELECT a.company_id,a.gare_id,a.date_depart + hr.heure_depart,
         a.statut,d.prix,(c.is_active AND c.is_verified)
  INTO v_company_id,v_gare_id,v_depart,v_statut,v_tarif,v_approuve
  FROM public.messay_bus_affectations a
  JOIN public.horaires hr ON hr.id=a.horaire_id AND hr.destination_id=a.destination_id
  JOIN public.destinations d ON d.id=a.destination_id AND d.company_id=a.company_id
  JOIN public.companies c ON c.id=a.company_id
  WHERE a.id=v_aid
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEMO_DEPART_INTROUVABLE' USING ERRCODE='P0002';
  END IF;

  SELECT h.* INTO v_hold FROM public.messay_bus_sieges_reservations h
  WHERE h.id=p_hold_id FOR UPDATE;
  IF NOT FOUND OR v_hold.affectation_id<>v_aid OR v_hold.company_id<>v_company_id
     OR v_hold.actor_user_id<>p_actor OR v_hold.gare_id<>v_gare_id THEN
    RAISE EXCEPTION 'DEMO_HOLD_NON_AUTORISE' USING ERRCODE='42501';
  END IF;

  -- Reprise idempotente d'une réservation déjà confirmée par cette fonction.
  SELECT * INTO v_existing FROM messay_demo.billets_test WHERE hold_id=p_hold_id;
  IF FOUND THEN
    IF v_existing.actor_user_id<>p_actor OR v_hold.statut<>'CONFIRMEE' THEN
      RAISE EXCEPTION 'DEMO_ETAT_INCOHERENT' USING ERRCODE='P0001';
    END IF;
    RETURN QUERY SELECT v_existing.id,
      'MESSAY:BUS:DEMO:V1:' || v_existing.qr_code::text,
      v_existing.montant_indicatif_xof, 'TEST'::text;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.messay_interurbain_departs_places_verifies cert
    WHERE cert.affectation_id=v_aid AND cert.company_id=v_company_id
      AND cert.gare_id=v_gare_id
  ) INTO v_certifie;
  IF v_approuve IS DISTINCT FROM TRUE OR v_certifie IS DISTINCT FROM TRUE
     OR v_statut <> 'PROGRAMME' OR v_depart IS NULL
     OR v_depart <= (clock_timestamp() AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'DEMO_DEPART_NON_AUTORISE' USING ERRCODE='P0001';
  END IF;
  IF v_hold.statut<>'EN_ATTENTE' OR v_hold.expire_le<=clock_timestamp() THEN
    RAISE EXCEPTION 'DEMO_HOLD_EXPIRE_OU_CONFIRME' USING ERRCODE='P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.messay_interurbain_payment_intents i
             WHERE i.hold_id=p_hold_id) THEN
    RAISE EXCEPTION 'DEMO_HOLD_LIE_A_UN_PAIEMENT' USING ERRCODE='P0001';
  END IF;
  IF v_tarif IS NULL OR v_tarif < 0 OR v_tarif > 2500000 THEN
    RAISE EXCEPTION 'DEMO_TARIF_NON_DISPONIBLE' USING ERRCODE='P0001';
  END IF;

  UPDATE public.messay_bus_sieges_reservations
  SET statut='CONFIRMEE',maj_le=clock_timestamp()
  WHERE id=p_hold_id AND statut='EN_ATTENTE';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEMO_RESERVATION_CONCURRENTE' USING ERRCODE='P0001';
  END IF;

  INSERT INTO messay_demo.billets_test(
    hold_id,company_id,affectation_id,actor_user_id,
    passager_nom,passager_telephone,montant_indicatif_xof
  ) VALUES (
    p_hold_id,v_company_id,v_aid,p_actor,
    btrim(p_nom),btrim(p_telephone),v_tarif
  ) RETURNING * INTO v_created;

  RETURN QUERY SELECT v_created.id,
    'MESSAY:BUS:DEMO:V1:' || v_created.qr_code::text,
    v_created.montant_indicatif_xof, 'TEST'::text;
END;
$func$;
REVOKE ALL ON FUNCTION messay_demo.finaliser_billet_test(uuid,uuid,text,text) FROM PUBLIC;
-- Aucun GRANT aux rôles web anon/authenticated. À appeler uniquement par backend local.
COMMIT;
