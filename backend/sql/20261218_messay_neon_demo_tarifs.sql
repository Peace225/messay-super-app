-- STAGING ONLY. Verify Neon project and branch manually before execution.
BEGIN;
DO $guard$
BEGIN
 IF current_database() <> 'neondb' OR session_user <> 'neondb_owner' THEN RAISE EXCEPTION 'WRONG DATABASE'; END IF;
 IF pg_get_functiondef(to_regprocedure('messay_demo.bloquer_place_test(uuid,uuid,uuid)')) IS DISTINCT FROM $original$CREATE OR REPLACE FUNCTION messay_demo.bloquer_place_test(p_affectation_id uuid, p_actor uuid, p_request_id uuid)
 RETURNS TABLE(reservation_id uuid, expire_le timestamp with time zone, statut text)
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
BEGIN
    IF current_database() <> 'neondb'
       OR session_user <> 'neondb_owner' THEN
        RAISE EXCEPTION 'DEMO_BASE_NON_AUTORISEE'
            USING ERRCODE = '42501';
    END IF;

    IF p_affectation_id IS NULL
       OR p_actor IS NULL
       OR p_request_id IS NULL THEN
        RAISE EXCEPTION 'DEMO_PARAMETRES_INVALIDES'
            USING ERRCODE = '22023';
    END IF;

    -- Verrou commun avec le moteur de reservation.
    PERFORM a.id
    FROM public.messay_bus_affectations a
    WHERE a.id = p_affectation_id
    FOR UPDATE OF a;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'DEMO_DEPART_INTROUVABLE';
    END IF;

    -- Verification et verrouillage des donnees DEMO.
    PERFORM a.id
    FROM public.messay_bus_affectations a

    JOIN public.messay_interurbain_departs_places_verifies cert
      ON cert.affectation_id = a.id
     AND cert.company_id = a.company_id
     AND cert.gare_id = a.gare_id

    JOIN public.companies c
      ON c.id = a.company_id

    JOIN public.gares g
      ON g.id = a.gare_id
     AND g.company_id = a.company_id

    JOIN public.destinations d
      ON d.id = a.destination_id
     AND d.company_id = a.company_id
     AND d.gare_depart_id = a.gare_id

    JOIN public.horaires h
      ON h.id = a.horaire_id
     AND h.destination_id = a.destination_id

    WHERE a.id = p_affectation_id

      AND cert.reference_audit =
          'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || a.id::text

      AND c.is_active IS TRUE
      AND c.is_verified IS TRUE
      AND d.publie IS TRUE
      AND a.statut = 'PROGRAMME'
      AND a.capacite_snapshot BETWEEN 1 AND 120
      AND d.prix BETWEEN 0 AND 2500000

      AND (a.date_depart + h.heure_depart) >
          (clock_timestamp() AT TIME ZONE 'Africa/Abidjan')

    FOR SHARE OF cert, c, g, d, h;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'DEMO_DEPART_NON_AUTORISE'
            USING ERRCODE = '42501';
    END IF;

    -- Reutilisation du moteur existant dans la meme transaction.
    RETURN QUERY
    SELECT r.reservation_id, r.expire_le, r.statut
    FROM public.messay_mobile_bloquer_place(
        p_affectation_id,
        p_actor,
        p_request_id
    ) AS r;

END;
$function$
$original$ THEN RAISE EXCEPTION 'FUNCTION DRIFT: bloquer_place_test'; END IF;
 IF pg_get_functiondef(to_regprocedure('messay_demo.finaliser_billet_test(uuid,uuid,text,text)')) IS DISTINCT FROM $original$CREATE OR REPLACE FUNCTION messay_demo.finaliser_billet_test(p_hold_id uuid, p_actor uuid, p_nom text, p_telephone text)
 RETURNS TABLE(billet_id uuid, qr_payload text, montant_indicatif_xof integer, statut text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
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
  IF current_database() <> 'neondb' OR session_user <> 'neondb_owner' THEN
    RAISE EXCEPTION 'DEMO_BASE_NON_AUTORISEE' USING ERRCODE='42501';
  END IF;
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

  -- Refuser tout autre départ, y compris lors d'une reprise idempotente.
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_interurbain_departs_places_verifies cert
    WHERE cert.affectation_id=v_aid AND cert.company_id=v_company_id
      AND cert.gare_id=v_gare_id
      AND cert.reference_audit = 'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || v_aid::text
  ) THEN
    RAISE EXCEPTION 'DEMO_DEPART_NON_PHYSIQUE_REQUIS' USING ERRCODE='P0001';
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
      AND cert.reference_audit = 'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || v_aid::text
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

  UPDATE public.messay_bus_sieges_reservations AS h
  SET statut='CONFIRMEE',maj_le=clock_timestamp()
  WHERE h.id=p_hold_id AND h.statut='EN_ATTENTE';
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
$function$
$original$ THEN RAISE EXCEPTION 'FUNCTION DRIFT: finaliser_billet_test'; END IF;
 IF pg_get_functiondef(to_regprocedure('public.messay_mobile_bloquer_place(uuid,uuid,uuid)')) IS DISTINCT FROM $original$CREATE OR REPLACE FUNCTION public.messay_mobile_bloquer_place(p_affectation_id uuid, p_actor uuid, p_request_id uuid)
 RETURNS TABLE(reservation_id uuid, expire_le timestamp with time zone, statut text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_company_id uuid;
  v_gare_id uuid;
  v_capacite integer;
  v_statut_depart text;
  v_depart_local timestamp without time zone;
  v_siege_numero integer;
  v_previous public.messay_bus_sieges_reservations%ROWTYPE;
  v_new public.messay_bus_sieges_reservations%ROWTYPE;
BEGIN
  IF p_affectation_id IS NULL OR p_actor IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Paramètres de réservation incomplets' USING ERRCODE = '22023';
  END IF;

  -- Même verrou de sérialisation que les réservations du guichet.
  SELECT a.company_id, a.gare_id, a.capacite_snapshot::integer,
         a.statut::text, a.date_depart + h.heure_depart
    INTO v_company_id, v_gare_id, v_capacite,
         v_statut_depart, v_depart_local
    FROM public.messay_bus_affectations AS a
    JOIN public.horaires AS h ON h.id = a.horaire_id
   WHERE a.id = p_affectation_id
   FOR UPDATE OF a;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Départ introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF v_capacite IS NULL OR v_capacite < 1 OR v_capacite > 120 THEN
    RAISE EXCEPTION 'Capacité invalide' USING ERRCODE = '22023';
  END IF;
  -- Ces statuts doivent correspondre à la règle de publication du catalogue.
  IF upper(coalesce(v_statut_depart, '')) NOT IN ('PROGRAMME', 'PROGRAMMEE') THEN
    RAISE EXCEPTION 'Départ non ouvert aux réservations' USING ERRCODE = 'P0001';
  END IF;
  -- Les horaires sont interprétés en heure locale d'Abidjan (UTC+0).
  IF v_depart_local <= (clock_timestamp() AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'Départ déjà passé' USING ERRCODE = 'P0001';
  END IF;

  -- Une réservation expirée doit sortir de l'index unique avant réattribution.
  UPDATE public.messay_bus_sieges_reservations AS r
     SET statut = 'EXPIREE', maj_le = clock_timestamp()
   WHERE r.affectation_id = p_affectation_id
     AND r.statut = 'EN_ATTENTE'
     AND r.expire_le <= clock_timestamp();

  -- Reprise réseau idempotente : une même demande ne réserve pas deux places.
  SELECT r.* INTO v_previous
    FROM public.messay_bus_sieges_reservations AS r
   WHERE r.company_id = v_company_id
     AND r.request_id = p_request_id;

  IF FOUND THEN
    IF v_previous.affectation_id <> p_affectation_id
       OR v_previous.actor_user_id <> p_actor THEN
      RAISE EXCEPTION 'Référence de demande déjà utilisée' USING ERRCODE = '23505';
    END IF;
    IF v_previous.statut <> 'EN_ATTENTE'
       OR v_previous.expire_le <= clock_timestamp() THEN
      RAISE EXCEPTION 'Réservation expirée ou terminée' USING ERRCODE = 'P0001';
    END IF;
    RETURN QUERY SELECT v_previous.id, v_previous.expire_le, v_previous.statut;
    RETURN;
  END IF;

  -- Numéro de place uniquement technique : il ne constitue PAS une attribution
  -- définitive du siège au passager.
  SELECT series.numero INTO v_siege_numero
    FROM generate_series(1, v_capacite) AS series(numero)
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.messay_bus_sieges_reservations AS r
      WHERE r.affectation_id = p_affectation_id
        AND r.siege_numero = series.numero
        AND r.statut IN ('EN_ATTENTE', 'CONFIRMEE')
   )
   ORDER BY series.numero
   LIMIT 1;

  IF v_siege_numero IS NULL THEN
    RAISE EXCEPTION 'Aucune place disponible' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.messay_bus_sieges_reservations (
    affectation_id, company_id, gare_id, siege_numero,
    actor_user_id, request_id, expire_le
  )
  VALUES (
    p_affectation_id, v_company_id, v_gare_id, v_siege_numero,
    p_actor, p_request_id, clock_timestamp() + interval '10 minutes'
  )
  RETURNING * INTO v_new;

  RETURN QUERY SELECT v_new.id, v_new.expire_le, v_new.statut;
END;
$function$
$original$ THEN RAISE EXCEPTION 'FUNCTION DRIFT: messay_mobile_bloquer_place'; END IF;
END;
$guard$;
CREATE TABLE messay_demo.tarifs_reserves (
 hold_id uuid PRIMARY KEY REFERENCES public.messay_bus_sieges_reservations(id) ON DELETE RESTRICT,
 montant_xof integer NOT NULL CHECK (montant_xof BETWEEN 0 AND 2500000)
);
REVOKE ALL ON messay_demo.tarifs_reserves FROM PUBLIC;
CREATE OR REPLACE FUNCTION messay_demo.bloquer_place_test(p_affectation_id uuid, p_actor uuid, p_request_id uuid)
 RETURNS TABLE(reservation_id uuid, expire_le timestamp with time zone, statut text)
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
    v_price integer;
    v_previous uuid;
    v_result record;
BEGIN
    IF current_database() <> 'neondb'
       OR session_user <> 'neondb_owner' THEN
        RAISE EXCEPTION 'DEMO_BASE_NON_AUTORISEE'
            USING ERRCODE = '42501';
    END IF;

    IF p_affectation_id IS NULL
       OR p_actor IS NULL
       OR p_request_id IS NULL THEN
        RAISE EXCEPTION 'DEMO_PARAMETRES_INVALIDES'
            USING ERRCODE = '22023';
    END IF;

    -- Verrou commun avec le moteur de reservation.
    PERFORM a.id
    FROM public.messay_bus_affectations a
    WHERE a.id = p_affectation_id
    FOR UPDATE OF a;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'DEMO_DEPART_INTROUVABLE';
    END IF;

    -- Verification et verrouillage des donnees DEMO.
    SELECT d.prix INTO v_price
    FROM public.messay_bus_affectations a

    JOIN public.messay_interurbain_departs_places_verifies cert
      ON cert.affectation_id = a.id
     AND cert.company_id = a.company_id
     AND cert.gare_id = a.gare_id

    JOIN public.companies c
      ON c.id = a.company_id

    JOIN public.gares g
      ON g.id = a.gare_id
     AND g.company_id = a.company_id

    JOIN public.destinations d
      ON d.id = a.destination_id
     AND d.company_id = a.company_id
     AND d.gare_depart_id = a.gare_id

    JOIN public.horaires h
      ON h.id = a.horaire_id
     AND h.destination_id = a.destination_id

    WHERE a.id = p_affectation_id

      AND cert.reference_audit =
          'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || a.id::text

      AND c.is_active IS TRUE
      AND c.is_verified IS TRUE
      AND d.publie IS TRUE
      AND a.statut = 'PROGRAMME'
      AND a.capacite_snapshot BETWEEN 1 AND 120
      AND d.prix BETWEEN 0 AND 2500000

      AND (a.date_depart + h.heure_depart) >
          (clock_timestamp() AT TIME ZONE 'Africa/Abidjan')

    FOR SHARE OF cert, c, g, d, h;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'DEMO_DEPART_NON_AUTORISE'
            USING ERRCODE = '42501';
    END IF;

    SELECT h.id INTO v_previous
    FROM public.messay_bus_sieges_reservations h
    WHERE h.affectation_id=p_affectation_id AND h.request_id=p_request_id
      AND h.actor_user_id=p_actor;
    SELECT * INTO STRICT v_result FROM public.messay_mobile_bloquer_place(
        p_affectation_id,p_actor,p_request_id);
    IF v_previous IS NULL THEN
        INSERT INTO messay_demo.tarifs_reserves(hold_id, montant_xof)
        VALUES(v_result.reservation_id,v_price);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM messay_demo.tarifs_reserves t
                   WHERE t.hold_id=v_result.reservation_id) THEN
        RAISE EXCEPTION 'DEMO_ANCIEN_HOLD_SANS_TARIF';
    END IF;
    RETURN QUERY SELECT v_result.reservation_id,v_result.expire_le,v_result.statut;

END;
$function$
;
CREATE OR REPLACE FUNCTION messay_demo.finaliser_billet_test(p_hold_id uuid, p_actor uuid, p_nom text, p_telephone text)
 RETURNS TABLE(billet_id uuid, qr_payload text, montant_indicatif_xof integer, statut text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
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
  IF current_database() <> 'neondb' OR session_user <> 'neondb_owner' THEN
    RAISE EXCEPTION 'DEMO_BASE_NON_AUTORISEE' USING ERRCODE='42501';
  END IF;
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
         a.statut,d.prix,(c.is_active AND c.is_verified AND d.publie)
  INTO v_company_id,v_gare_id,v_depart,v_statut,v_tarif,v_approuve
  FROM public.messay_bus_affectations a
  JOIN public.horaires hr ON hr.id=a.horaire_id AND hr.destination_id=a.destination_id
  JOIN public.destinations d
    ON d.id=a.destination_id
   AND d.company_id=a.company_id
   AND d.gare_depart_id=a.gare_id
  JOIN public.gares g
    ON g.id=a.gare_id
   AND g.company_id=a.company_id
  JOIN public.companies c ON c.id=a.company_id
  WHERE a.id=v_aid
  FOR UPDATE OF a
  FOR SHARE OF hr,d,c,g;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEMO_DEPART_INTROUVABLE' USING ERRCODE='P0002';
  END IF;

  SELECT h.* INTO v_hold FROM public.messay_bus_sieges_reservations h
  WHERE h.id=p_hold_id FOR UPDATE;
  IF NOT FOUND OR v_hold.affectation_id<>v_aid OR v_hold.company_id<>v_company_id
     OR v_hold.actor_user_id<>p_actor OR v_hold.gare_id<>v_gare_id THEN
    RAISE EXCEPTION 'DEMO_HOLD_NON_AUTORISE' USING ERRCODE='42501';
  END IF;

  -- Refuser tout autre départ, y compris lors d'une reprise idempotente.
  PERFORM 1
  FROM public.messay_interurbain_departs_places_verifies cert
  WHERE cert.affectation_id=v_aid
    AND cert.company_id=v_company_id
    AND cert.gare_id=v_gare_id
    AND cert.reference_audit =
      'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || v_aid::text
  FOR SHARE OF cert;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEMO_DEPART_NON_PHYSIQUE_REQUIS' USING ERRCODE='P0001';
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
      AND cert.reference_audit = 'MESSAY-DEMO-LOCAL-NON-PHYSIQUE-' || v_aid::text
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
  SELECT t.montant_xof INTO v_tarif FROM messay_demo.tarifs_reserves t WHERE t.hold_id=p_hold_id;
  IF v_tarif IS NULL OR v_tarif < 0 OR v_tarif > 2500000 THEN
    RAISE EXCEPTION 'DEMO_TARIF_NON_DISPONIBLE' USING ERRCODE='P0001';
  END IF;

  UPDATE public.messay_bus_sieges_reservations AS h
  SET statut='CONFIRMEE',maj_le=clock_timestamp()
  WHERE h.id=p_hold_id AND h.statut='EN_ATTENTE';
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
$function$
;
REVOKE ALL ON FUNCTION messay_demo.bloquer_place_test(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION messay_demo.finaliser_billet_test(uuid,uuid,text,text) FROM PUBLIC;
COMMIT;
