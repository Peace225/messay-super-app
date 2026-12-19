-- MESSAY : baseline PostgreSQL 18 candidate
-- QA uniquement avant certification
BEGIN;

--
-- PostgreSQL database dump
--


-- Dumped from database version 18.7 (fc890652)
-- Dumped by pg_dump version 18.7 (Debian 18.7-1.pgdg13+5)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: auth; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA auth;


--
-- Name: messay_demo; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA messay_demo;


--
-- Name: CanalVente; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CanalVente" AS ENUM (
    'GUICHET',
    'APP',
    'WEB',
    'AGENT'
);


--
-- Name: ClasseTicket; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."ClasseTicket" AS ENUM (
    'STANDARD',
    'VIP',
    'PREMIUM'
);


--
-- Name: CommandeBTPStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CommandeBTPStatus" AS ENUM (
    'EN_ATTENTE',
    'CONFIRMEE',
    'EN_ROUTE',
    'LIVREE',
    'ANNULEE'
);


--
-- Name: CompagnieTransport; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CompagnieTransport" AS ENUM (
    'UTB',
    'AVS',
    'SBTA',
    'TCI',
    'STIF',
    'CTE',
    'UTS',
    'AUTRE'
);


--
-- Name: CourseStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."CourseStatus" AS ENUM (
    'EN_ATTENTE',
    'ACCEPTEE',
    'EN_COURS',
    'TERMINEE',
    'ANNULEE'
);


--
-- Name: EventCategorie; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."EventCategorie" AS ENUM (
    'CONCERT',
    'SPORT',
    'THEATRE',
    'CONFERENCE',
    'FESTIVAL',
    'AUTRE'
);


--
-- Name: MoyenPaiement; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."MoyenPaiement" AS ENUM (
    'CARTE_BANCAIRE',
    'ORANGE_MONEY',
    'MTN_MOMO',
    'WAVE',
    'ESPECES'
);


--
-- Name: NotificationType; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."NotificationType" AS ENUM (
    'COURSE',
    'TICKET',
    'EVENT',
    'BTP',
    'PAIEMENT',
    'SUPPORT',
    'SYSTEME'
);


--
-- Name: PaiementStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."PaiementStatus" AS ENUM (
    'EN_ATTENTE',
    'REUSSI',
    'ECHOUE',
    'REMBOURSE'
);


--
-- Name: StatutMouvement; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."StatutMouvement" AS ENUM (
    'VALIDE',
    'EN_ATTENTE',
    'ANNULE'
);


--
-- Name: SupportStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."SupportStatus" AS ENUM (
    'OUVERT',
    'EN_COURS',
    'RESOLU',
    'FERME'
);


--
-- Name: TicketStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TicketStatus" AS ENUM (
    'RESERVE',
    'PAYE',
    'UTILISE',
    'ANNULE',
    'EXPIRE'
);


--
-- Name: TricycleStatus; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TricycleStatus" AS ENUM (
    'DISPONIBLE',
    'EN_COURSE',
    'MAINTENANCE',
    'HORS_LIGNE'
);


--
-- Name: TypeCamion; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TypeCamion" AS ENUM (
    'BENNE',
    'CITERNE',
    'PLATEAU',
    'MALAXEUR'
);


--
-- Name: TypeDemande; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TypeDemande" AS ENUM (
    'QUESTION',
    'RECLAMATION',
    'OBJET_PERDU',
    'LITIGE',
    'TECHNIQUE',
    'AUTRE'
);


--
-- Name: TypeMateriau; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TypeMateriau" AS ENUM (
    'SABLE',
    'GRAVIER',
    'CIMENT',
    'PIERRE',
    'BETON'
);


--
-- Name: TypeMouvement; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TypeMouvement" AS ENUM (
    'ENTREE',
    'SORTIE'
);


--
-- Name: TypePaiement; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."TypePaiement" AS ENUM (
    'COURSE',
    'TICKET_TRANSPORT',
    'BILLET_EVENT',
    'COMMANDE_BTP',
    'RECHARGE'
);


--
-- Name: UserRole; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public."UserRole" AS ENUM (
    'USER',
    'CONDUCTEUR',
    'CHAUFFEUR',
    'ADMIN',
    'PARTENAIRE',
    'VENDEUR'
);


--
-- Name: role(); Type: FUNCTION; Schema: auth; Owner: -
--

CREATE FUNCTION auth.role() RETURNS text
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '')::text $$;


--
-- Name: bloquer_place_test(uuid, uuid, uuid); Type: FUNCTION; Schema: messay_demo; Owner: -
--

CREATE FUNCTION messay_demo.bloquer_place_test(p_affectation_id uuid, p_actor uuid, p_request_id uuid) RETURNS TABLE(reservation_id uuid, expire_le timestamp with time zone, statut text)
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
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
$$;


--
-- Name: finaliser_billet_test(uuid, uuid, text, text); Type: FUNCTION; Schema: messay_demo; Owner: -
--

CREATE FUNCTION messay_demo.finaliser_billet_test(p_hold_id uuid, p_actor uuid, p_nom text, p_telephone text) RETURNS TABLE(billet_id uuid, qr_payload text, montant_indicatif_xof integer, statut text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $_$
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
$_$;


--
-- Name: auto_timeline(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auto_timeline() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.reservation_timeline (reservation_id, status, actor, note, location)
    VALUES (
      NEW.id,
      'CREE',
      'App Mobile',
      'Recherche ' || COALESCE(NEW.destination_label, ''),
      (SELECT ville FROM public.gares WHERE id = NEW.gare_depart_id LIMIT 1)
    );

    INSERT INTO public.reservation_timeline (reservation_id, status, actor, note, location)
    VALUES (
      NEW.id,
      NEW.status,
      NEW.payment_method,
      'Paiement ' || NEW.prix || 'F ' || COALESCE(NEW.payment_ref, ''),
      'Paiement'
    );

    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.reservation_timeline (reservation_id, status, actor, note, location)
    VALUES (
      NEW.id,
      NEW.status,
      COALESCE(NEW.chauffeur_name, 'Système'),
      OLD.status || ' → ' || NEW.status,
      (SELECT nom FROM public.gares WHERE id = NEW.gare_depart_id LIMIT 1)
    );

    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: generate_reservation_code(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_reservation_code() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  dep_code TEXT;
  arr_code TEXT;
  seq INT;
BEGIN
  SELECT UPPER(LEFT(COALESCE(ville, 'ABJ'), 3))
  INTO dep_code
  FROM public.gares
  WHERE id = NEW.gare_depart_id;

  SELECT UPPER(LEFT(COALESCE(ville, 'AKP'), 3))
  INTO arr_code
  FROM public.gares
  WHERE id = NEW.gare_arrivee_id;

  dep_code := COALESCE(dep_code, 'ABJ');
  arr_code := COALESCE(arr_code, 'AKP');

  SELECT COUNT(*) + 1
  INTO seq
  FROM public.reservations
  WHERE date = NEW.date
    AND company_id = NEW.company_id;

  IF NEW.code IS NULL OR NEW.code = '' THEN
    NEW.code := 'MES-' || dep_code || '-' || arr_code || '-' || LPAD(seq::TEXT, 3, '0');
  END IF;

  IF NEW.qr_code IS NULL OR NEW.qr_code = '' THEN
    NEW.qr_code := NEW.code || '-QR-' || UPPER(SUBSTRING(gen_random_uuid()::TEXT, 1, 4));
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


--
-- Name: messay_activate_invitation(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_activate_invitation(p_invitation_id uuid, p_auth_user_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_invitation public.messay_gare_invitations%ROWTYPE;
  v_email TEXT;
  v_staff_id UUID;
BEGIN
  -- Verrouiller l'invitation pendant son activation.
  SELECT *
  INTO v_invitation
  FROM public.messay_gare_invitations
  WHERE id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation introuvable';
  END IF;

  IF v_invitation.statut <> 'en_attente'
     OR v_invitation.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitation expiree ou deja traitee';
  END IF;

  -- Le compte connecté doit être celui invité.
  IF v_invitation.invited_auth_user_id IS DISTINCT FROM p_auth_user_id THEN
    RAISE EXCEPTION 'Utilisateur non autorise';
  END IF;

  SELECT email
  INTO v_email
  FROM auth.users
  WHERE id = p_auth_user_id;

  IF v_email IS NULL
     OR lower(trim(v_email)) <> lower(trim(v_invitation.email)) THEN
    RAISE EXCEPTION 'Email du compte non conforme';
  END IF;

  -- Verrouiller la gare et vérifier sa compagnie.
  PERFORM 1
  FROM public.gares
  WHERE id = v_invitation.gare_id
    AND company_id = v_invitation.company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gare ou compagnie invalide';
  END IF;

  -- Empêcher un cumul avec un accès Direction actif.
  IF EXISTS (
    SELECT 1
    FROM public.messay_company_access
    WHERE auth_user_id = p_auth_user_id
      AND actif = TRUE
  ) THEN
    RAISE EXCEPTION 'Compte deja affecte a une direction';
  END IF;

  -- Ne pas modifier silencieusement une affectation existante.
  IF EXISTS (
    SELECT 1
    FROM public.messay_gare_staff
    WHERE gare_id = v_invitation.gare_id
      AND auth_user_id = p_auth_user_id
  ) THEN
    RAISE EXCEPTION 'Compte deja affecte a cette gare';
  END IF;

  -- Une gare ne peut pas avoir deux chefs actifs.
  IF v_invitation.role = 'CHEF_GARE'
     AND EXISTS (
       SELECT 1
       FROM public.messay_gare_staff
       WHERE gare_id = v_invitation.gare_id
         AND role = 'CHEF_GARE'
         AND actif = TRUE
     ) THEN
    RAISE EXCEPTION 'Un chef actif existe deja';
  END IF;

  INSERT INTO public.messay_gare_staff (
    company_id,
    gare_id,
    auth_user_id,
    role,
    actif,
    assigned_by
  )
  VALUES (
    v_invitation.company_id,
    v_invitation.gare_id,
    p_auth_user_id,
    v_invitation.role,
    TRUE,
    v_invitation.invited_by
  )
  RETURNING id INTO v_staff_id;

  UPDATE public.messay_gare_invitations
  SET
    statut = 'acceptee',
    accepted_by = p_auth_user_id,
    accepted_at = now()
  WHERE id = v_invitation.id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'staff_id', v_staff_id,
    'company_id', v_invitation.company_id,
    'gare_id', v_invitation.gare_id,
    'role', v_invitation.role
  );
END;
$$;


--
-- Name: messay_bus_affecter(uuid, uuid, uuid, uuid, date, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_bus_affecter(p_company_id uuid, p_gare_id uuid, p_destination_id uuid, p_horaire_id uuid, p_date_depart date, p_bus_id uuid, p_actor uuid) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE v_bus public.messay_bus_vehicules%ROWTYPE;
        v_id uuid; v_heure time without time zone;
BEGIN
  IF p_date_depart IS NULL OR p_date_depart < CURRENT_DATE THEN
    RAISE EXCEPTION 'DATE_DEPART_INVALIDE' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.gares g
     WHERE g.id = p_gare_id AND g.company_id = p_company_id) THEN
    RAISE EXCEPTION 'GARE_INVALIDE' USING ERRCODE = '22023';
  END IF;
  IF NOT (
    EXISTS (SELECT 1 FROM public.messay_company_access a
      WHERE a.company_id = p_company_id AND a.auth_user_id = p_actor
        AND a.role = 'DIRECTION' AND a.actif = true)
    OR EXISTS (SELECT 1 FROM public.messay_gare_staff s
      WHERE s.company_id = p_company_id AND s.gare_id = p_gare_id
        AND s.auth_user_id = p_actor AND s.role = 'CHEF_GARE' AND s.actif = true)
  ) THEN RAISE EXCEPTION 'CHEF_OU_DIRECTION_REQUIS' USING ERRCODE = '42501'; END IF;
  SELECT b.* INTO v_bus FROM public.messay_bus_vehicules b
    WHERE b.id = p_bus_id AND b.company_id = p_company_id AND b.statut = 'DISPONIBLE';
  IF NOT FOUND THEN RAISE EXCEPTION 'BUS_INDISPONIBLE' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.destinations d
     WHERE d.id = p_destination_id AND d.company_id = p_company_id
       AND d.gare_depart_id = p_gare_id AND d.publie = true) THEN
    RAISE EXCEPTION 'LIGNE_NON_PUBLIEE_OU_MAUVAIS_DEPART' USING ERRCODE = '22023';
  END IF;
  SELECT h.heure_depart INTO v_heure FROM public.horaires h
    WHERE h.id = p_horaire_id AND h.destination_id = p_destination_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'HORAIRE_HORS_LIGNE' USING ERRCODE = '22023'; END IF;
  -- Sérialise les affectations du même bus et du même jour (évite une course concurrente).
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_company_id::text || ':' || p_bus_id::text || ':' || p_date_depart::text));
  -- Empêche au minimum deux affectations pour une même heure et un même véhicule.
  -- Le contrôle de chevauchement complet dépendra des durées et horaires datés réels.
  IF EXISTS (
    SELECT 1 FROM public.messay_bus_affectations a
    JOIN public.horaires h ON h.id = a.horaire_id
    WHERE a.company_id = p_company_id AND a.bus_id = p_bus_id
      AND a.date_depart = p_date_depart AND a.statut = 'PROGRAMME'
      AND h.heure_depart = v_heure
  ) THEN RAISE EXCEPTION 'BUS_DEJA_AFFECTE_A_CETTE_HEURE' USING ERRCODE = '23505'; END IF;
  INSERT INTO public.messay_bus_affectations
    (company_id, gare_id, destination_id, horaire_id, date_depart, bus_id,
     numero_bus_snapshot, immatriculation_snapshot, capacite_snapshot, cree_par)
  VALUES (p_company_id,p_gare_id,p_destination_id,p_horaire_id,p_date_depart,p_bus_id,
          v_bus.numero_interne,v_bus.immatriculation,v_bus.capacite,p_actor)
  RETURNING id INTO v_id;
  INSERT INTO public.messay_bus_audit(company_id, bus_id, affectation_id, action, auteur_id, details)
  VALUES (p_company_id,p_bus_id,v_id,'BUS_AFFECTE',p_actor,
          jsonb_build_object('gare_id',p_gare_id,'destination_id',p_destination_id,
                             'horaire_id',p_horaire_id,'date_depart',p_date_depart,
                             'numero_bus',v_bus.numero_interne,
                             'immatriculation',v_bus.immatriculation));
  RETURN v_id;
END; $$;


--
-- Name: messay_bus_enregistrer(uuid, text, text, integer, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_bus_enregistrer(p_company_id uuid, p_numero_interne text, p_immatriculation text, p_capacite integer, p_actor uuid, p_marque text DEFAULT NULL::text, p_modele text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_company_access a
    WHERE a.company_id = p_company_id AND a.auth_user_id = p_actor
      AND a.role = 'DIRECTION' AND a.actif = true
  ) THEN RAISE EXCEPTION 'DIRECTION_NON_AUTORISEE' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.messay_bus_vehicules
    (company_id, numero_interne, immatriculation, capacite, cree_par, marque, modele)
  VALUES (p_company_id, upper(trim(p_numero_interne)), upper(trim(p_immatriculation)),
          p_capacite, p_actor, NULLIF(trim(p_marque),''), NULLIF(trim(p_modele),''))
  RETURNING id INTO v_id;
  INSERT INTO public.messay_bus_audit(company_id, bus_id, action, auteur_id, details)
  VALUES (p_company_id, v_id, 'BUS_ENREGISTRE', p_actor,
    jsonb_build_object('numero_interne', upper(trim(p_numero_interne)),
                       'immatriculation', upper(trim(p_immatriculation)), 'capacite', p_capacite));
  RETURN v_id;
END; $$;


--
-- Name: messay_check_rapport_inclusion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_check_rapport_inclusion() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE
  chef public.messay_gare_rapports_hierarchie%ROWTYPE;
  agent public.messay_gare_rapports_hierarchie%ROWTYPE;
BEGIN
  SELECT * INTO chef FROM public.messay_gare_rapports_hierarchie WHERE id = NEW.chef_report_id;
  SELECT * INTO agent FROM public.messay_gare_rapports_hierarchie WHERE id = NEW.agent_report_id;
  IF chef.id IS NULL OR agent.id IS NULL
     OR chef.type <> 'CHEF_GARE' OR agent.type <> 'AGENT'
     OR chef.company_id <> agent.company_id OR chef.gare_id <> agent.gare_id
     OR chef.date_rapport <> agent.date_rapport THEN
    RAISE EXCEPTION 'MESSAY: inclusion de rapports incompatible (compagnie, gare, date ou role)';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: messay_compagnie_attribuer_siege(uuid, uuid, uuid, uuid, uuid, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_compagnie_attribuer_siege(p_ticket_id uuid, p_affectation_id uuid, p_company_id uuid, p_gare_id uuid, p_actor uuid, p_siege_numero integer) RETURNS TABLE(billet_id uuid, siege_numero integer, resultat text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_intent public.messay_interurbain_payment_intents%ROWTYPE;
  v_affectation public.messay_bus_affectations%ROWTYPE;
  v_hold public.messay_bus_sieges_reservations%ROWTYPE;
  v_ticket public.tickets%ROWTYPE;
  v_existing integer;
  v_horaire time without time zone;
BEGIN
  IF p_ticket_id IS NULL OR p_affectation_id IS NULL OR p_company_id IS NULL
     OR p_gare_id IS NULL OR p_actor IS NULL OR p_siege_numero IS NULL
     OR p_siege_numero NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Paramètres invalides' USING ERRCODE='22023';
  END IF;

  -- Defense en profondeur: l'identite MESSAY et les droits de gare
  -- sont verifies dans SQL; un acteur arbitraire ne peut pas attribuer.
  IF NOT (
    EXISTS (
      SELECT 1 FROM public.messay_company_access x
      WHERE x.company_id=p_company_id AND x.auth_user_id=p_actor
        AND x.role='DIRECTION' AND x.actif=true
    ) OR EXISTS (
      SELECT 1 FROM public.messay_gare_staff s
      WHERE s.company_id=p_company_id AND s.gare_id=p_gare_id
        AND s.auth_user_id=p_actor AND s.actif=true
        AND s.role IN ('CHEF_GARE','AGENT_BILLETTERIE')
    )
  ) THEN
    RAISE EXCEPTION 'Actor non autorise a attribuer ce siege' USING ERRCODE='42501';
  END IF;

  -- Sérialisation : intention -> départ -> hold -> billet.
  -- Le worker d'émission verrouille aussi intention -> départ -> hold.
  SELECT i.* INTO v_intent
  FROM public.messay_interurbain_payment_intents i
  WHERE i.id=(SELECT t.intent_id FROM public.tickets t WHERE t.id=p_ticket_id)
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Intention introuvable' USING ERRCODE='P0002';
  END IF;

  SELECT a.* INTO v_affectation FROM public.messay_bus_affectations a
  WHERE a.id=p_affectation_id AND a.company_id=p_company_id AND a.gare_id=p_gare_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Départ introuvable' USING ERRCODE='P0002';
  END IF;
  IF v_affectation.capacite_snapshot NOT BETWEEN 1 AND 120
     OR p_siege_numero > v_affectation.capacite_snapshot THEN
    RAISE EXCEPTION 'Siège hors capacité' USING ERRCODE='22023';
  END IF;

  SELECT h.* INTO v_hold FROM public.messay_bus_sieges_reservations h
  WHERE h.id=v_intent.hold_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Réservation absente' USING ERRCODE='P0001';
  END IF;

  SELECT t.* INTO v_ticket FROM public.tickets t WHERE t.id=p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Billet absent' USING ERRCODE='P0002';
  END IF;

  -- Aucun siège si l'ancienne billetterie n'a pas été rapprochée pour CE départ.
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_interurbain_departs_places_verifies v
    WHERE v.affectation_id=p_affectation_id AND v.company_id=p_company_id
      AND v.gare_id=p_gare_id
  ) THEN
    RAISE EXCEPTION 'Inventaire historique non rapproché' USING ERRCODE='P0001';
  END IF;

  IF v_intent.id IS DISTINCT FROM v_ticket.intent_id
    OR v_intent.ticket_id IS DISTINCT FROM p_ticket_id::text
    OR v_intent.company_id IS DISTINCT FROM p_company_id
    OR v_intent.affectation_id IS DISTINCT FROM p_affectation_id
    OR v_intent.financial_status IS DISTINCT FROM 'SUCCEEDED'
    OR v_intent.issuance_status IS DISTINCT FROM 'ISSUED'
    OR v_intent.provider IS DISTINCT FROM 'GENIUSPAY'
    OR v_intent.environment IS DISTINCT FROM 'live'
    OR v_intent.currency IS DISTINCT FROM 'XOF'
    OR v_intent.paid_at IS NULL OR nullif(btrim(v_intent.provider_transaction_id),'') IS NULL
    OR v_ticket.company_id IS DISTINCT FROM p_company_id
    OR v_ticket.affectation_id IS DISTINCT FROM p_affectation_id
    OR v_ticket.hold_id IS DISTINCT FROM v_intent.hold_id
    OR v_ticket.status IS DISTINCT FROM 'PAYE'
    OR v_ticket.price_paid::bigint IS DISTINCT FROM v_intent.amount_xof
    OR v_ticket.seat_number IS NOT NULL
    OR v_hold.company_id IS DISTINCT FROM p_company_id
    OR v_hold.gare_id IS DISTINCT FROM p_gare_id
    OR v_hold.affectation_id IS DISTINCT FROM p_affectation_id
    OR v_hold.actor_user_id IS DISTINCT FROM v_intent.actor_user_id
    OR v_hold.request_id IS DISTINCT FROM v_intent.request_id
    OR v_hold.statut IS DISTINCT FROM 'CONFIRMEE' THEN
    RAISE EXCEPTION 'Paiement ou billet non vérifié' USING ERRCODE='P0001';
  END IF;

  -- Une attribution identique est idempotente ; aucune réaffectation implicite.
  SELECT s.siege_numero INTO v_existing
    FROM public.messay_interurbain_sieges_attribues s
   WHERE s.ticket_id=p_ticket_id FOR UPDATE;
  IF FOUND THEN
    IF v_existing = p_siege_numero THEN
      RETURN QUERY SELECT p_ticket_id, p_siege_numero, 'DEJA_ATTRIBUE'::text;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Billet déjà attribué' USING ERRCODE='P0001';
  END IF;

  SELECT h.heure_depart INTO v_horaire FROM public.horaires h
   WHERE h.id=v_affectation.horaire_id;
  IF NOT FOUND OR v_horaire IS NULL
    OR upper(coalesce(v_affectation.statut,'')) NOT IN ('PROGRAMME','PROGRAMMEE')
    OR v_affectation.date_depart+v_horaire <= (clock_timestamp() AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'Départ non attribuable' USING ERRCODE='P0001';
  END IF;

  INSERT INTO public.messay_interurbain_sieges_attribues (
    ticket_id,affectation_id,company_id,gare_id,siege_numero,attribue_par
  ) VALUES (
    p_ticket_id,p_affectation_id,p_company_id,p_gare_id,p_siege_numero,p_actor
  );
  -- La contrainte UNIQUE(affectation_id,siege_numero) empêche toute collision.
  RETURN QUERY SELECT p_ticket_id,p_siege_numero,'ATTRIBUE'::text;
END;
$$;


--
-- Name: messay_compagnie_lister_billets_attribution(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_compagnie_lister_billets_attribution(p_affectation_id uuid, p_company_id uuid, p_gare_id uuid) RETURNS TABLE(billet_id uuid, passager_nom text, siege_numero integer, statut_attribution text, prix_xof integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF p_affectation_id IS NULL OR p_company_id IS NULL OR p_gare_id IS NULL THEN
    RAISE EXCEPTION 'Paramètres manquants' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_bus_affectations a
    WHERE a.id=p_affectation_id AND a.company_id=p_company_id AND a.gare_id=p_gare_id
  ) THEN
    RAISE EXCEPTION 'Départ inaccessible' USING ERRCODE='P0002';
  END IF;

  RETURN QUERY
  SELECT t.id, i.passenger_name::text, s.siege_numero,
         (CASE WHEN s.ticket_id IS NULL THEN 'EN_ATTENTE' ELSE 'ATTRIBUE' END)::text,
         t.price_paid::integer
  FROM public.messay_interurbain_payment_intents i
  JOIN public.tickets t ON t.intent_id=i.id
    AND i.ticket_id=t.id::text AND t.hold_id=i.hold_id
    AND t.affectation_id=i.affectation_id AND t.company_id=i.company_id
    AND t.price_paid::bigint=i.amount_xof AND t.status='PAYE'
  JOIN public.messay_bus_sieges_reservations h ON h.id=i.hold_id
    AND h.company_id=i.company_id AND h.affectation_id=i.affectation_id
    AND h.actor_user_id=i.actor_user_id AND h.request_id=i.request_id
    AND h.gare_id=p_gare_id
    AND h.statut='CONFIRMEE'
  LEFT JOIN public.messay_interurbain_sieges_attribues s ON s.ticket_id=t.id
    AND s.company_id=i.company_id AND s.affectation_id=i.affectation_id
    AND s.gare_id=p_gare_id
  WHERE i.affectation_id=p_affectation_id AND i.company_id=p_company_id
    AND i.financial_status='SUCCEEDED' AND i.issuance_status='ISSUED'
    AND i.paid_at IS NOT NULL AND nullif(btrim(i.provider_transaction_id),'') IS NOT NULL
    AND i.provider='GENIUSPAY' AND i.environment='live' AND i.currency='XOF'
  ORDER BY t.created_at DESC
  LIMIT 121;
END;
$$;


--
-- Name: messay_completer_gares_ligne(uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_completer_gares_ligne(p_company_id uuid, p_ligne_id uuid, p_gare_depart_id uuid DEFAULT NULL::uuid, p_gare_arrivee_id uuid DEFAULT NULL::uuid, p_actor uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_line record;
    v_depart uuid;
    v_arrivee uuid;
    v_depart_gare record;
    v_arrivee_gare record;
    v_city text;
    v_expected text;
    v_changed boolean;
BEGIN
    IF p_company_id IS NULL OR p_ligne_id IS NULL OR p_actor IS NULL
       OR (p_gare_depart_id IS NULL AND p_gare_arrivee_id IS NULL) THEN
        RAISE EXCEPTION 'Paramètres de correction de ligne incomplets'
          USING ERRCODE = '22023';
    END IF;

    -- Verrou de la ligne : deux demandes simultanées ne s'écrasent pas.
    SELECT d.id, d.company_id, d.gare_depart_id, d.gare_arrivee_id, d.ville
      INTO v_line
      FROM public.destinations d
     WHERE d.id = p_ligne_id AND d.company_id = p_company_id
     FOR UPDATE OF d;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ligne absente de cette compagnie'
          USING ERRCODE = 'P0002';
    END IF;

    IF v_line.gare_depart_id IS NOT NULL AND p_gare_depart_id IS NOT NULL
       AND v_line.gare_depart_id <> p_gare_depart_id THEN
        RAISE EXCEPTION 'Gare de départ déjà affectée'
          USING ERRCODE = '23514';
    END IF;
    IF v_line.gare_arrivee_id IS NOT NULL AND p_gare_arrivee_id IS NOT NULL
       AND v_line.gare_arrivee_id <> p_gare_arrivee_id THEN
        RAISE EXCEPTION 'Gare d''arrivée déjà affectée'
          USING ERRCODE = '23514';
    END IF;

    v_depart := COALESCE(v_line.gare_depart_id, p_gare_depart_id);
    v_arrivee := COALESCE(v_line.gare_arrivee_id, p_gare_arrivee_id);
    IF v_depart IS NOT NULL AND v_arrivee IS NOT NULL AND v_depart = v_arrivee THEN
        RAISE EXCEPTION 'Gares de départ et d''arrivée identiques'
          USING ERRCODE = '22023';
    END IF;

    IF v_depart IS NOT NULL THEN
        SELECT g.id, g.ville INTO v_depart_gare
          FROM public.gares g
         WHERE g.id = v_depart AND g.company_id = p_company_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Gare de départ absente de la compagnie'
              USING ERRCODE = '22023';
        END IF;
    END IF;
    IF v_arrivee IS NOT NULL THEN
        SELECT g.id, g.ville INTO v_arrivee_gare
          FROM public.gares g
         WHERE g.id = v_arrivee AND g.company_id = p_company_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Gare d''arrivée absente de la compagnie'
              USING ERRCODE = '22023';
        END IF;
        -- Équivalence accent-insensible pour les noms de villes francophones.
        -- Ex.: Dédougou / Dedougou. Évite de substituer une ville différente.
        v_city := regexp_replace(
            translate(lower(btrim(v_arrivee_gare.ville)),
              'àâäáãåçèéêëìíîïñòóôöõùúûüýÿ',
              'aaaaaaceeeeiiiinooooouuuuyy'),
            '[^a-z0-9]', '', 'g');
        v_expected := regexp_replace(
            translate(lower(btrim(v_line.ville)),
              'àâäáãåçèéêëìíîïñòóôöõùúûüýÿ',
              'aaaaaaceeeeiiiinooooouuuuyy'),
            '[^a-z0-9]', '', 'g');
        IF v_expected = '' OR v_city <> v_expected THEN
            RAISE EXCEPTION 'Ville de la gare d''arrivée différente de la destination'
              USING ERRCODE = '22023';
        END IF;
    END IF;

    v_changed := (v_line.gare_depart_id IS NULL AND p_gare_depart_id IS NOT NULL)
              OR (v_line.gare_arrivee_id IS NULL AND p_gare_arrivee_id IS NOT NULL);
    IF v_changed THEN
        -- Par prudence, les lignes déjà affectées à un bus ne sont pas corrigées ici,
        -- y compris lorsqu'une ancienne affectation a été annulée.
        IF EXISTS (
            SELECT 1 FROM public.messay_bus_affectations a
             WHERE a.destination_id = p_ligne_id
               AND a.company_id = p_company_id
        ) THEN
            RAISE EXCEPTION 'La ligne possède déjà des affectations de bus'
              USING ERRCODE = '23514';
        END IF;

        -- Sérialiser aussi deux lignes DIFFERENTES tentant de créer la même liaison.
        -- Les autres endpoints de création devront partager cette protection.
        IF v_depart IS NOT NULL AND v_arrivee IS NOT NULL THEN
            PERFORM pg_advisory_xact_lock(hashtextextended(
              'messay:liaison:' || p_company_id::text || ':' ||
              v_depart::text || ':' || v_arrivee::text, 0));
        END IF;

        IF v_depart IS NOT NULL AND v_arrivee IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.destinations d
             WHERE d.company_id = p_company_id
               AND d.id <> p_ligne_id
               AND d.gare_depart_id = v_depart
               AND d.gare_arrivee_id = v_arrivee
        ) THEN
            RAISE EXCEPTION 'Une ligne existe déjà entre ces deux gares'
              USING ERRCODE = '23505';
        END IF;

        UPDATE public.destinations d
           SET gare_depart_id = v_depart,
               gare_arrivee_id = v_arrivee
         WHERE d.id = p_ligne_id AND d.company_id = p_company_id;
    END IF;

    RETURN jsonb_build_object(
      'id', p_ligne_id,
      'gare_depart_id', v_depart,
      'gare_arrivee_id', v_arrivee,
      'updated', v_changed
    );
END;
$$;


--
-- Name: messay_gare_planning_ajouter_horaire(uuid, uuid, uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_gare_planning_ajouter_horaire(p_company_id uuid, p_gare_id uuid, p_destination_id uuid, p_heure text, p_actor uuid) RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
DECLARE v_id uuid; v_role text; v_publie boolean;
BEGIN
  IF p_heure IS NULL OR p_heure !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'MESSAY_HORAIRE: format HH:MM obligatoire' USING ERRCODE = '22023';
  END IF;
  SELECT s.role INTO v_role FROM public.messay_gare_staff s
   WHERE s.auth_user_id = p_actor AND s.company_id = p_company_id
     AND s.gare_id = p_gare_id AND s.actif = true
     AND s.role IN ('CHEF_GARE','AGENT_EXPLOITATION') LIMIT 1;
  IF v_role IS NULL OR (
    v_role = 'AGENT_EXPLOITATION' AND NOT EXISTS (
      SELECT 1 FROM public.messay_gare_planning_delegations de
      WHERE de.company_id = p_company_id AND de.gare_id = p_gare_id
        AND de.auth_user_id = p_actor AND de.autorise = true
    )
  ) THEN
    RAISE EXCEPTION 'MESSAY_HORAIRE: accès non délégué' USING ERRCODE = '42501';
  END IF;
  SELECT d.publie INTO v_publie FROM public.destinations d
   WHERE d.id = p_destination_id AND d.company_id = p_company_id
     AND d.gare_depart_id = p_gare_id;
  IF NOT FOUND OR NOT v_publie THEN
    RAISE EXCEPTION 'MESSAY_HORAIRE: ligne inexistante ou non publiée' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_destination_id::text || ':' || p_heure, 0)
  );
  IF EXISTS (
    SELECT 1 FROM public.horaires h
    WHERE h.destination_id = p_destination_id AND left(h.heure_depart::text, 5) = p_heure
  ) THEN
    RAISE EXCEPTION 'MESSAY_HORAIRE: horaire déjà présent' USING ERRCODE = '23505';
  END IF;
  v_id := pg_catalog.gen_random_uuid();
  INSERT INTO public.horaires (id, destination_id, heure_depart)
    VALUES (v_id, p_destination_id, p_heure::time);
  INSERT INTO public.messay_gare_planning_audit
    (company_id, gare_id, auth_user_id, operation, details)
  VALUES (p_company_id,p_gare_id,p_actor,'HORAIRE_AJOUTE',
    pg_catalog.jsonb_build_object('destination_id',p_destination_id,'horaire_id',v_id,'heure',p_heure));
  RETURN v_id;
END;
$_$;


--
-- Name: messay_gare_planning_avis_chef(uuid, uuid, uuid, uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_gare_planning_avis_chef(p_company_id uuid, p_gare_id uuid, p_actor uuid, p_demande_id uuid, p_transmettre boolean, p_motif text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
DECLARE v public.messay_gare_planning_demandes%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.messay_gare_staff s
    WHERE s.company_id = p_company_id AND s.gare_id = p_gare_id
      AND s.auth_user_id = p_actor AND s.actif = true AND s.role = 'CHEF_GARE') THEN
    RAISE EXCEPTION 'MESSAY_PLAN: Chef de gare actif requis' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v FROM public.messay_gare_planning_demandes
    WHERE id = p_demande_id AND company_id = p_company_id AND gare_id = p_gare_id
    FOR UPDATE;
  IF NOT FOUND OR v.statut <> 'SOUMIS_CHEF' OR v.demande_par = p_actor THEN
    RAISE EXCEPTION 'MESSAY_PLAN: demande inaccessible ou déjà traitée' USING ERRCODE = '22023';
  END IF;
  IF NOT p_transmettre AND length(btrim(coalesce(p_motif,''))) < 5 THEN
    RAISE EXCEPTION 'MESSAY_PLAN: justification du refus requise' USING ERRCODE = '22023';
  END IF;
  UPDATE public.messay_gare_planning_demandes
    SET statut = CASE WHEN p_transmettre THEN 'EN_ATTENTE' ELSE 'REFUSEE' END,
      decide_par = CASE WHEN p_transmettre THEN NULL ELSE p_actor END,
      decide_le = CASE WHEN p_transmettre THEN NULL ELSE now() END,
      motif_decision = CASE WHEN p_transmettre THEN NULL ELSE p_motif END
    WHERE id = v.id;
  INSERT INTO public.messay_gare_planning_audit
    (company_id,gare_id,auth_user_id,operation,details)
  VALUES (p_company_id,p_gare_id,p_actor,
    CASE WHEN p_transmettre THEN 'DEMANDE_TRANSMISE_DIRECTION' ELSE 'DEMANDE_REFUSEE_CHEF' END,
    pg_catalog.jsonb_build_object('demande_id',v.id,'motif',p_motif));
  RETURN pg_catalog.jsonb_build_object('id',v.id,'type',v.type,
    'statut', CASE WHEN p_transmettre THEN 'EN_ATTENTE' ELSE 'REFUSEE' END);
END;
$$;


--
-- Name: messay_gare_planning_decider(uuid, uuid, uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_gare_planning_decider(p_company_id uuid, p_demande_id uuid, p_actor uuid, p_accepter boolean, p_motif text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $_$
DECLARE v public.messay_gare_planning_demandes%ROWTYPE;
  v_to public.gares%ROWTYPE; v_from public.gares%ROWTYPE;
  v_new_id uuid; v_prix_ancien integer; v_h text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_company_access a
    WHERE a.company_id = p_company_id AND a.auth_user_id = p_actor
      AND a.actif = true AND a.role = 'DIRECTION'
  ) THEN
    RAISE EXCEPTION 'MESSAY_PLAN: direction requise' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v FROM public.messay_gare_planning_demandes
    WHERE id = p_demande_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MESSAY_PLAN: demande introuvable' USING ERRCODE = '22023'; END IF;
  IF v.statut <> 'EN_ATTENTE' THEN
    RAISE EXCEPTION 'MESSAY_PLAN: demande déjà traitée' USING ERRCODE = '23505';
  END IF;
  IF p_accepter AND v.type = 'MODIFICATION_HORAIRE' THEN
    RAISE EXCEPTION 'MESSAY_PLAN: vérifier billets datés et notifications avant tout changement'
      USING ERRCODE = '22023';
  END IF;
  IF NOT p_accepter THEN
    IF length(btrim(coalesce(p_motif,''))) < 5 THEN
      RAISE EXCEPTION 'MESSAY_PLAN: motif obligatoire pour refus' USING ERRCODE = '22023';
    END IF;
  ELSIF v.type = 'CREATION_LIGNE' THEN
    SELECT * INTO v_from FROM public.gares
      WHERE id = v.gare_id AND company_id = p_company_id;
    SELECT * INTO v_to FROM public.gares
      WHERE id = v.gare_arrivee_id AND company_id = p_company_id;
    IF v_from.id IS NULL OR v_to.id IS NULL OR v_from.id = v_to.id THEN
      RAISE EXCEPTION 'MESSAY_PLAN: gares incompatibles' USING ERRCODE = '22023';
    END IF;
    IF v.prix_fcfa IS NULL OR v.prix_fcfa NOT BETWEEN 100 AND 1000000
      OR v.duree !~ '^([0-9]{1,2})h([0-5][0-9])$'
      OR cardinality(v.horaires) NOT BETWEEN 1 AND 40 THEN
      RAISE EXCEPTION 'MESSAY_PLAN: demande invalide' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        p_company_id::text || ':' || v.gare_id::text || ':' || v.gare_arrivee_id::text, 0
      )
    );
    IF EXISTS (SELECT 1 FROM public.destinations d
      WHERE d.company_id = p_company_id AND d.gare_depart_id = v.gare_id
      AND (d.gare_arrivee_id = v.gare_arrivee_id OR
        (d.gare_arrivee_id IS NULL AND lower(btrim(d.ville)) = lower(btrim(v_to.ville))))) THEN
      RAISE EXCEPTION 'MESSAY_PLAN: ligne déjà existante' USING ERRCODE = '23505';
    END IF;
    -- Valider tous les horaires AVANT l'insertion.
    IF EXISTS (SELECT 1 FROM pg_catalog.unnest(v.horaires) AS u(h)
      WHERE h !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN
      RAISE EXCEPTION 'MESSAY_PLAN: horaire invalide' USING ERRCODE = '22023';
    END IF;
    v_new_id := pg_catalog.gen_random_uuid();
    INSERT INTO public.destinations
      (id,company_id,gare_id,gare_depart_id,gare_arrivee_id,ville,ville_depart,
       prix,duree,quota,billets_vendus,publie,gestion_messay_pro)
      VALUES (v_new_id,p_company_id,v.gare_id,v.gare_id,v.gare_arrivee_id,
        v_to.ville,v_from.ville,v.prix_fcfa,v.duree,0,0,true,true);
    FOR v_h IN SELECT DISTINCT x.h FROM pg_catalog.unnest(v.horaires) AS x(h) LOOP
      INSERT INTO public.horaires (id,destination_id,heure_depart)
        VALUES (pg_catalog.gen_random_uuid(),v_new_id,v_h::time);
    END LOOP;
    UPDATE public.messay_gare_planning_demandes
      SET ligne_creee_id = v_new_id WHERE id = v.id;
  ELSIF v.type = 'CHANGEMENT_TARIF' THEN
    SELECT d.prix INTO v_prix_ancien FROM public.destinations d
      WHERE d.id = v.destination_id AND d.company_id = p_company_id
        AND d.gare_depart_id = v.gare_id AND d.publie = true FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'MESSAY_PLAN: ligne introuvable' USING ERRCODE = '22023';
    END IF;
    UPDATE public.destinations SET prix = v.prix_fcfa WHERE id = v.destination_id
      AND company_id = p_company_id AND gare_depart_id = v.gare_id;
    v_new_id := v.destination_id;
  END IF;
  UPDATE public.messay_gare_planning_demandes
    SET statut = CASE WHEN p_accepter THEN 'APPROUVEE' ELSE 'REFUSEE' END,
      decide_par = p_actor, decide_le = now(), motif_decision = p_motif
    WHERE id = v.id;
  INSERT INTO public.messay_gare_planning_audit
    (company_id,gare_id,auth_user_id,operation,details)
  VALUES (p_company_id,v.gare_id,p_actor,
    CASE WHEN p_accepter THEN 'DEMANDE_APPROUVEE' ELSE 'DEMANDE_REFUSEE' END,
    pg_catalog.jsonb_build_object('demande_id',v.id,'type',v.type,'ligne_id',v_new_id,
      'ancien_prix',v_prix_ancien,'nouveau_prix',v.prix_fcfa,'motif',p_motif));
  RETURN pg_catalog.jsonb_build_object('demande_id',v.id,
    'statut',CASE WHEN p_accepter THEN 'APPROUVEE' ELSE 'REFUSEE' END,
    'ligne_id',v_new_id);
END;
$_$;


--
-- Name: messay_gare_planning_deleguer(uuid, uuid, uuid, uuid, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_gare_planning_deleguer(p_company_id uuid, p_gare_id uuid, p_actor uuid, p_agent uuid, p_autorise boolean) RETURNS jsonb
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.messay_gare_staff s
    WHERE s.company_id = p_company_id AND s.gare_id = p_gare_id
      AND s.auth_user_id = p_actor AND s.actif = true AND s.role = 'CHEF_GARE') THEN
    RAISE EXCEPTION 'MESSAY_PLAN: Chef de gare actif requis' USING ERRCODE = '42501';
  END IF;
  IF p_agent = p_actor OR NOT EXISTS (SELECT 1 FROM public.messay_gare_staff s
    WHERE s.company_id = p_company_id AND s.gare_id = p_gare_id
      AND s.auth_user_id = p_agent AND s.actif = true AND s.role = 'AGENT_EXPLOITATION') THEN
    RAISE EXCEPTION 'MESSAY_PLAN: agent d exploitation actif introuvable' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.messay_gare_planning_delegations
    (company_id, gare_id, auth_user_id, autorise, attribue_par)
  VALUES (p_company_id,p_gare_id,p_agent,p_autorise,p_actor)
  ON CONFLICT (company_id,gare_id,auth_user_id)
  DO UPDATE SET autorise = EXCLUDED.autorise,
    attribue_par = EXCLUDED.attribue_par, modifie_le = now();
  INSERT INTO public.messay_gare_planning_audit
    (company_id,gare_id,auth_user_id,operation,details)
  VALUES (p_company_id,p_gare_id,p_actor,
    CASE WHEN p_autorise THEN 'DELEGATION_ACCORDEE' ELSE 'DELEGATION_RETIREE' END,
    pg_catalog.jsonb_build_object('agent_auth_user_id',p_agent));
  RETURN pg_catalog.jsonb_build_object('auth_user_id',p_agent,'autorise',p_autorise);
END;
$$;


--
-- Name: messay_guard_tricycle_pricing(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_guard_tricycle_pricing() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
    IF OLD."baggageSize" IS NOT NULL THEN

        IF NEW."baggageSize"
            IS DISTINCT FROM OLD."baggageSize"

        OR NEW."basePrice"
            IS DISTINCT FROM OLD."basePrice"

        OR NEW."baggageSupplement"
            IS DISTINCT FROM OLD."baggageSupplement"

        OR NEW."prix"
            IS DISTINCT FROM OLD."prix"

        THEN
            RAISE EXCEPTION
                'MESSAY_TRICYCLE_PRICING_IMMUTABLE'
                USING ERRCODE = '23514';
        END IF;

        IF OLD."prixFinal" IS NOT NULL
           AND NEW."prixFinal"
               IS DISTINCT FROM OLD."prixFinal"
        THEN
            RAISE EXCEPTION
                'MESSAY_TRICYCLE_FINAL_PRICE_IMMUTABLE'
                USING ERRCODE = '23514';
        END IF;

    END IF;

    RETURN NEW;
END;
$$;


--
-- Name: messay_guichet_bloquer_siege(uuid, uuid, uuid, uuid, integer, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_guichet_bloquer_siege(p_affectation_id uuid, p_company_id uuid, p_gare_id uuid, p_actor uuid, p_siege_numero integer, p_request_id uuid) RETURNS TABLE(reservation_id uuid, siege_numero integer, expire_le timestamp with time zone, statut text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_capacite integer;
  v_date date;
  v_depart_statut text;
  v_previous public.messay_bus_sieges_reservations%ROWTYPE;
  v_new public.messay_bus_sieges_reservations%ROWTYPE;
BEGIN
  IF p_affectation_id IS NULL OR p_company_id IS NULL OR p_gare_id IS NULL
     OR p_actor IS NULL OR p_request_id IS NULL OR p_siege_numero IS NULL THEN
    RAISE EXCEPTION 'Paramètres de réservation incomplets' USING ERRCODE='22023';
  END IF;

  SELECT a.capacite_snapshot::integer, a.date_depart, a.statut::text
    INTO v_capacite, v_date, v_depart_statut
  FROM public.messay_bus_affectations a
  WHERE a.id = p_affectation_id AND a.company_id = p_company_id AND a.gare_id = p_gare_id
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Départ introuvable pour cette compagnie/gare' USING ERRCODE='P0002';
  END IF;
  IF v_capacite IS NULL OR v_capacite < 1 OR v_capacite > 120
     OR p_siege_numero < 1 OR p_siege_numero > v_capacite THEN
    RAISE EXCEPTION 'Numéro de siège hors capacité du bus' USING ERRCODE='22023';
  END IF;
  IF v_date < (clock_timestamp() AT TIME ZONE 'Africa/Abidjan')::date THEN
    RAISE EXCEPTION 'Impossible de réserver un départ passé' USING ERRCODE='P0001';
  END IF;
  -- Liste volontairement restrictive : adapter aux statuts REELS diagnostiqués.
  -- Une affectation annulée, terminée ou en attente de validation reste bloquée.
  IF upper(coalesce(v_depart_statut,'')) NOT IN (
    'AFFECTE','AFFECTEE','CONFIRME','CONFIRMEE','PLANIFIE','PLANIFIEE',
    'PROGRAMME','PROGRAMMEE','ACTIVE','VALIDE','VALIDEE'
  ) THEN
    RAISE EXCEPTION 'Départ non ouvert aux réservations (statut: %)', v_depart_statut
      USING ERRCODE='P0001';
  END IF;

  -- Faire expirer sous le même verrou, avant d'appliquer l'index unique.
  UPDATE public.messay_bus_sieges_reservations r
     SET statut='EXPIREE', maj_le=clock_timestamp()
   WHERE r.affectation_id=p_affectation_id AND r.statut='EN_ATTENTE'
     AND r.expire_le <= clock_timestamp();

  -- Idempotence : une reprise réseau ne peut pas doubler les blocages.
  SELECT r.* INTO v_previous
    FROM public.messay_bus_sieges_reservations r
   WHERE r.company_id=p_company_id AND r.request_id=p_request_id;
  IF FOUND THEN
    IF v_previous.affectation_id<>p_affectation_id OR v_previous.gare_id<>p_gare_id
       OR v_previous.actor_user_id<>p_actor OR v_previous.siege_numero<>p_siege_numero THEN
      RAISE EXCEPTION 'Clé de demande déjà utilisée pour une autre réservation'
        USING ERRCODE='23505';
    END IF;
    IF v_previous.statut <> 'EN_ATTENTE' OR v_previous.expire_le <= clock_timestamp() THEN
      RAISE EXCEPTION 'Réservation déjà terminée; créez une nouvelle demande'
        USING ERRCODE='P0001';
    END IF;
    RETURN QUERY SELECT v_previous.id, v_previous.siege_numero,
                        v_previous.expire_le, v_previous.statut;
    RETURN;
  END IF;

  INSERT INTO public.messay_bus_sieges_reservations
    (affectation_id,company_id,gare_id,siege_numero,actor_user_id,request_id,expire_le)
  VALUES
    (p_affectation_id,p_company_id,p_gare_id,p_siege_numero,p_actor,
     p_request_id,clock_timestamp()+interval '10 minutes')
  RETURNING * INTO v_new;

  RETURN QUERY SELECT v_new.id, v_new.siege_numero, v_new.expire_le, v_new.statut;
END $$;


--
-- Name: messay_guichet_liberer_siege(uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_guichet_liberer_siege(p_reservation_id uuid, p_affectation_id uuid, p_company_id uuid, p_gare_id uuid, p_actor uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE v_affectation uuid;
BEGIN
  IF p_reservation_id IS NULL OR p_affectation_id IS NULL OR p_company_id IS NULL
      OR p_gare_id IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'Paramètres de libération incomplets' USING ERRCODE='22023';
  END IF;
  SELECT a.id INTO v_affectation
    FROM public.messay_bus_affectations a
   WHERE a.id=p_affectation_id AND a.company_id=p_company_id AND a.gare_id=p_gare_id
   FOR UPDATE OF a;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.messay_bus_sieges_reservations r
     SET statut='ANNULEE', maj_le=clock_timestamp()
   WHERE r.id=p_reservation_id AND r.affectation_id=p_affectation_id
     AND r.company_id=p_company_id AND r.gare_id=p_gare_id
     AND r.actor_user_id=p_actor AND r.statut='EN_ATTENTE';
  RETURN FOUND;
END $$;


--
-- Name: messay_interurbain_ack_reconciliation_job(uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_ack_reconciliation_job(p_intent_id uuid, p_lease_token uuid, p_outcome text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF p_intent_id IS NULL
     OR p_lease_token IS NULL
     OR p_outcome NOT IN ('DONE', 'RETRY', 'REVIEW')
  THEN
    RAISE EXCEPTION 'Acquittement invalide'
      USING ERRCODE = '22023';
  END IF;

  IF p_outcome = 'DONE'
     AND NOT EXISTS (
       SELECT 1
       FROM public.messay_interurbain_payment_intents i
       WHERE i.id = p_intent_id
         AND i.financial_status = 'SUCCEEDED'
         AND i.issuance_status = 'ISSUED'
     )
  THEN
    RAISE EXCEPTION 'Billet non confirmé'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.messay_interurbain_reconciliation_jobs j
  SET state = p_outcome,
      lease_token = NULL,
      leased_until = NULL,
      next_attempt_at = CASE
        WHEN p_outcome = 'RETRY' THEN
          clock_timestamp() + make_interval(
            secs => LEAST(3600, 30 * (2 ^ LEAST(j.attempts, 7))::integer)
          )
        ELSE clock_timestamp()
      END,
      updated_at = clock_timestamp()
  WHERE j.intent_id = p_intent_id
    AND j.lease_token = p_lease_token
    AND j.state = 'LEASED'
    AND j.leased_until > clock_timestamp();

  RETURN FOUND;
END;
$$;


--
-- Name: messay_interurbain_ack_reference_recovery_job(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_ack_reference_recovery_job(p_intent_id uuid, p_lease_token uuid, p_outcome text, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_job public.messay_interurbain_reference_recovery_jobs%ROWTYPE;
  v_ref text;
  v_now timestamptz := clock_timestamp();
  v_reason text;
  v_delay integer;
BEGIN
  IF p_intent_id IS NULL OR p_lease_token IS NULL OR
     p_outcome IS NULL OR p_outcome NOT IN ('RECOVERED','RETRY','REVIEW') OR
     (p_reason IS NOT NULL AND p_reason !~ '^[A-Z0-9_]{3,80}$') THEN
    RAISE EXCEPTION 'MESSAY_D92_ACK_PARAMETRES_INVALIDES' USING ERRCODE='22023';
  END IF;
  SELECT j.* INTO v_job
    FROM public.messay_interurbain_reference_recovery_jobs j
    WHERE j.intent_id=p_intent_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT i.provider_reference INTO v_ref
    FROM public.messay_interurbain_payment_intents i WHERE i.id=p_intent_id;

  IF v_job.state='DONE' THEN
    RETURN p_outcome='RECOVERED' AND v_ref IS NOT NULL;
  END IF;
  IF v_job.state <> 'LEASED' OR v_job.lease_token IS DISTINCT FROM p_lease_token OR
     v_job.leased_until <= v_now THEN
    RETURN false;
  END IF;
  IF p_outcome='RECOVERED' THEN
    IF v_ref IS NULL THEN
      RAISE EXCEPTION 'MESSAY_D92_RECOVERED_SANS_REFERENCE' USING ERRCODE='P0001';
    END IF;
    UPDATE public.messay_interurbain_reference_recovery_jobs
      SET state='DONE', lease_token=NULL, leased_until=NULL,
          last_reason='REFERENCE_ENREGISTREE', updated_at=v_now
      WHERE intent_id=p_intent_id;
    RETURN true;
  END IF;
  IF v_ref IS NOT NULL THEN
    RAISE EXCEPTION 'MESSAY_D92_REFERENCE_DEJA_ENREGISTREE' USING ERRCODE='P0001';
  END IF;
  v_reason:=coalesce(p_reason, CASE WHEN p_outcome='RETRY' THEN 'REPRISE_TEMPORAIRE'
                                    ELSE 'REVUE_MANUELLE' END);
  IF p_outcome='REVIEW' OR v_job.attempts >= 8 THEN
    UPDATE public.messay_interurbain_reference_recovery_jobs
       SET state='REVIEW', lease_token=NULL, leased_until=NULL,
           last_reason=CASE WHEN v_job.attempts>=8 THEN 'MAX_TENTATIVES' ELSE v_reason END,
           updated_at=v_now
     WHERE intent_id=p_intent_id;
  ELSE
    -- 30,60,120,..., 3600 secondes ; l'absence de webhook sera retentee plus tard.
    v_delay := LEAST(3600, (30 * power(2, LEAST(v_job.attempts-1,7)))::integer);
    UPDATE public.messay_interurbain_reference_recovery_jobs
       SET state='RETRY', lease_token=NULL, leased_until=NULL,
           next_attempt_at=v_now + make_interval(secs => v_delay),
           last_reason=v_reason, updated_at=v_now
     WHERE intent_id=p_intent_id;
  END IF;
  RETURN true;
END;
$_$;


--
-- Name: messay_interurbain_checkout_a_rapprocher(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_checkout_a_rapprocher(p_intent_id uuid, p_actor uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_intent public.messay_interurbain_payment_intents%ROWTYPE;
BEGIN
  IF p_intent_id IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'Paramètres invalides' USING ERRCODE = '22023';
  END IF;

  SELECT i.* INTO v_intent FROM public.messay_interurbain_payment_intents i
   WHERE i.id = p_intent_id FOR UPDATE;
  IF NOT FOUND OR v_intent.actor_user_id <> p_actor THEN
    RAISE EXCEPTION 'Intention introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF v_intent.checkout_state = 'CLAIMED' THEN
    UPDATE public.messay_interurbain_payment_intents i
       SET checkout_state = 'RECONCILE', updated_at = clock_timestamp()
     WHERE i.id = p_intent_id;
    RETURN 'RECONCILE';
  END IF;
  RETURN v_intent.checkout_state;
END;
$$;


--
-- Name: messay_interurbain_claim_reconciliation_jobs(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_claim_reconciliation_jobs(p_limit integer) RETURNS TABLE(intent_id uuid, lease_token uuid, attempts integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Limite invalide' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH candidats AS (
    SELECT j.intent_id
    FROM public.messay_interurbain_reconciliation_jobs j
    JOIN public.messay_interurbain_payment_intents i
      ON i.id = j.intent_id
    WHERE (
      (
        j.state IN ('PENDING', 'RETRY')
        AND j.next_attempt_at <= clock_timestamp()
        AND i.checkout_state IN ('READY', 'RECONCILE')
        AND i.financial_status = 'PENDING'
        AND i.issuance_status = 'NOT_ISSUED'
        AND i.provider_reference IS NOT NULL
      )
      OR (
        j.state = 'LEASED'
        AND j.leased_until <= clock_timestamp()
      )
    )
    ORDER BY j.next_attempt_at, j.intent_id
    LIMIT p_limit
    FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE public.messay_interurbain_reconciliation_jobs j
  SET state = 'LEASED',
      lease_token = gen_random_uuid(),
      leased_until = clock_timestamp() + interval '2 minutes',
      attempts = j.attempts + 1,
      updated_at = clock_timestamp()
  FROM candidats c
  WHERE j.intent_id = c.intent_id
  RETURNING j.intent_id, j.lease_token, j.attempts;
END;
$$;


--
-- Name: messay_interurbain_claim_reference_recovery_jobs(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_claim_reference_recovery_jobs(p_limit integer DEFAULT 10, p_lease_seconds integer DEFAULT 120) RETURNS TABLE(intent_id uuid, lease_token uuid, attempts integer, leased_until timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_closed integer;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 25 OR
     p_lease_seconds IS NULL OR p_lease_seconds < 30 OR p_lease_seconds > 600 THEN
    RAISE EXCEPTION 'MESSAY_D92_CLAIM_PARAMETRES_INVALIDES' USING ERRCODE='22023';
  END IF;

  -- Nettoyer un nombre borne de baux epuises, sans attendre de verrou concurrent.
  WITH exhausted AS (
    SELECT j.intent_id
    FROM public.messay_interurbain_reference_recovery_jobs j
    JOIN public.messay_interurbain_payment_intents i ON i.id=j.intent_id
    WHERE i.provider_reference IS NULL AND j.attempts >= 8 AND (
      (j.state IN ('PENDING','RETRY') AND j.next_attempt_at <= v_now)
      OR (j.state='LEASED' AND j.leased_until <= v_now)
    )
    ORDER BY j.updated_at
    LIMIT 100 FOR UPDATE OF j SKIP LOCKED
  ), closed AS (
    UPDATE public.messay_interurbain_reference_recovery_jobs j
       SET state='REVIEW', lease_token=NULL, leased_until=NULL,
           last_reason='MAX_TENTATIVES', updated_at=v_now
      FROM exhausted e WHERE j.intent_id=e.intent_id
    RETURNING j.intent_id
  )
  SELECT count(*) INTO v_closed FROM closed;

  RETURN QUERY
  WITH eligible AS (
    SELECT j.intent_id AS job_id
    FROM public.messay_interurbain_reference_recovery_jobs j
    JOIN public.messay_interurbain_payment_intents i ON i.id=j.intent_id
    WHERE i.checkout_state='RECONCILE'
      AND i.financial_status='PENDING'
      AND i.issuance_status='NOT_ISSUED'
      AND i.provider='GENIUSPAY'
      AND i.environment='live'
      AND i.currency='XOF'
      AND i.provider_reference IS NULL
      AND j.attempts < 8
      AND ((j.state IN ('PENDING','RETRY') AND j.next_attempt_at <= v_now)
        OR (j.state='LEASED' AND j.leased_until <= v_now))
    ORDER BY j.next_attempt_at, j.created_at
    LIMIT p_limit FOR UPDATE OF j SKIP LOCKED
  ), leased AS (
    UPDATE public.messay_interurbain_reference_recovery_jobs j
       SET state='LEASED', attempts=j.attempts+1,
           lease_token=gen_random_uuid(),
           leased_until=v_now + make_interval(secs => p_lease_seconds),
           updated_at=v_now
      FROM eligible e WHERE j.intent_id=e.job_id
    RETURNING j.intent_id, j.lease_token, j.attempts, j.leased_until
  )
  SELECT l.intent_id, l.lease_token, l.attempts, l.leased_until FROM leased l;
END;
$$;


--
-- Name: messay_interurbain_creer_intention_tarif(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_creer_intention_tarif(p_hold_id uuid, p_actor uuid, p_passenger_name text, p_passenger_phone text) RETURNS TABLE(intent_id uuid, company_id uuid, affectation_id uuid, amount_xof bigint, hold_expires_at timestamp with time zone, checkout_state text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_affectation_id uuid;
  v_hold public.messay_bus_sieges_reservations%ROWTYPE;
  v_existing public.messay_interurbain_payment_intents%ROWTYPE;
  v_new public.messay_interurbain_payment_intents%ROWTYPE;
  v_company_id uuid;
  v_destination_id uuid;
  v_gare_id uuid;
  v_capacite integer;
  v_depart_statut text;
  v_depart_local timestamp without time zone;
  v_company_active boolean;
  v_company_verified boolean;
  v_prix integer;
  v_tarif_company_id uuid;
  v_name text := btrim(coalesce(p_passenger_name, ''));
  v_phone text := btrim(coalesce(p_passenger_phone, ''));
  v_now timestamptz;
BEGIN
  IF p_hold_id IS NULL OR p_actor IS NULL OR
     char_length(v_name) NOT BETWEEN 2 AND 160 OR
     char_length(v_phone) NOT BETWEEN 8 AND 16 OR
     v_phone !~ '^\+?[0-9]{8,15}$' THEN
    RAISE EXCEPTION 'Informations passager ou réservation invalides'
      USING ERRCODE = '22023';
  END IF;

  -- Lecture initiale de l'affectation SANS verrou pour déterminer l'ordre
  -- de sérialisation. Elle sera recontrôlée sous verrou plus bas.
  SELECT h.affectation_id INTO v_affectation_id
  FROM public.messay_bus_sieges_reservations h
  WHERE h.id = p_hold_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Réservation introuvable' USING ERRCODE = 'P0002';
  END IF;

  -- Même ordre que messay_mobile_bloquer_place : d'abord le départ...
  SELECT a.company_id, a.destination_id, a.gare_id,
         a.capacite_snapshot, a.statut,
         a.date_depart + hr.heure_depart
    INTO v_company_id, v_destination_id, v_gare_id,
         v_capacite, v_depart_statut, v_depart_local
  FROM public.messay_bus_affectations a
  JOIN public.horaires hr ON hr.id = a.horaire_id
  WHERE a.id = v_affectation_id
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Départ introuvable' USING ERRCODE = 'P0002';
  END IF;

  -- ...puis le verrou de capacité.
  SELECT h.* INTO v_hold
  FROM public.messay_bus_sieges_reservations h
  WHERE h.id = p_hold_id
  FOR UPDATE;
  v_now := clock_timestamp();
  IF NOT FOUND OR
     v_hold.affectation_id IS DISTINCT FROM v_affectation_id OR
     v_hold.company_id IS DISTINCT FROM v_company_id OR
     v_hold.gare_id IS DISTINCT FROM v_gare_id OR
     v_hold.actor_user_id IS DISTINCT FROM p_actor OR
     v_hold.statut IS DISTINCT FROM 'EN_ATTENTE' OR
     v_hold.expire_le <= v_now OR
     v_hold.request_id IS NULL OR
     v_capacite NOT BETWEEN 1 AND 120 OR
     v_hold.siege_numero NOT BETWEEN 1 AND v_capacite THEN
    RAISE EXCEPTION 'Réservation expirée, incohérente ou non autorisée'
      USING ERRCODE = 'P0001';
  END IF;

  IF upper(coalesce(v_depart_statut, '')) NOT IN ('PROGRAMME', 'PROGRAMMEE') OR
     v_depart_local IS NULL OR
     v_depart_local <= (v_now AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'Départ annulé ou passé' USING ERRCODE = 'P0001';
  END IF;

  -- Inventaire de ce depart obligatoirement rapproche AVANT toute vente.
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_interurbain_departs_places_verifies inv
    WHERE inv.affectation_id=v_affectation_id AND inv.company_id=v_company_id
      AND inv.gare_id=v_gare_id
  ) THEN
    RAISE EXCEPTION 'Inventaire historique non rapproche' USING ERRCODE='P0001';
  END IF;

  -- Une compagnie désactivée ou non vérifiée ne peut pas vendre.
  SELECT c.is_active, c.is_verified INTO v_company_active, v_company_verified
  FROM public.companies c
  WHERE c.id = v_company_id
  FOR SHARE;
  IF NOT FOUND OR
     v_company_active IS DISTINCT FROM true OR
     v_company_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Compagnie non autorisée à vendre' USING ERRCODE = 'P0001';
  END IF;

  -- Le prix est lu en base, jamais transmis par le téléphone.
  SELECT d.prix, d.company_id INTO v_prix, v_tarif_company_id
  FROM public.destinations d
  WHERE d.id = v_destination_id
  FOR SHARE;
  IF NOT FOUND OR
     v_tarif_company_id IS DISTINCT FROM v_company_id OR
     v_prix IS NULL OR v_prix NOT BETWEEN 200 AND 2500000 THEN
    RAISE EXCEPTION 'Tarif de destination absent ou incohérent'
      USING ERRCODE = 'P0001';
  END IF;

  -- Revalidation temporelle APRES toutes les attentes de verrou, avant INSERT.
  v_now := clock_timestamp();
  IF v_hold.expire_le <= v_now OR
     v_depart_local <= (v_now AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'Réservation ou départ expiré pendant la préparation'
      USING ERRCODE = 'P0001';
  END IF;

  -- Même réservation = même intention ; aucun changement silencieux
  -- de passager, d'acteur, d'affectation ou de montant au second appel.
  SELECT i.* INTO v_existing
  FROM public.messay_interurbain_payment_intents i
  WHERE i.hold_id = p_hold_id;
  IF FOUND THEN
    IF v_existing.actor_user_id IS DISTINCT FROM p_actor OR
       v_existing.company_id IS DISTINCT FROM v_company_id OR
       v_existing.affectation_id IS DISTINCT FROM v_affectation_id OR
       v_existing.request_id IS DISTINCT FROM v_hold.request_id OR
       v_existing.hold_expires_at IS DISTINCT FROM v_hold.expire_le OR
       v_existing.passenger_name IS DISTINCT FROM v_name OR
       v_existing.passenger_phone IS DISTINCT FROM v_phone OR
       v_existing.amount_xof IS DISTINCT FROM v_prix::bigint OR
       v_existing.financial_status <> 'PENDING' OR
       v_existing.issuance_status <> 'NOT_ISSUED' OR
       v_existing.checkout_state NOT IN ('NEW', 'CLAIMED', 'READY', 'RECONCILE') THEN
      RAISE EXCEPTION 'Intention existante non réutilisable ; rapprochement requis'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_existing.company_id,
                        v_existing.affectation_id, v_existing.amount_xof,
                        v_existing.hold_expires_at, v_existing.checkout_state;
    RETURN;
  END IF;

  INSERT INTO public.messay_interurbain_payment_intents (
    company_id, affectation_id, hold_id, actor_user_id,
    request_id, amount_xof, currency, provider, environment,
    hold_expires_at, passenger_name, passenger_phone
  ) VALUES (
    v_company_id, v_affectation_id, v_hold.id, p_actor,
    v_hold.request_id, v_prix::bigint, 'XOF', 'GENIUSPAY', 'live',
    v_hold.expire_le, v_name, v_phone
  ) RETURNING * INTO v_new;

  RETURN QUERY SELECT v_new.id, v_new.company_id, v_new.affectation_id,
                      v_new.amount_xof, v_new.hold_expires_at,
                      v_new.checkout_state;
END;
$_$;


--
-- Name: messay_interurbain_enregistrer_checkout(uuid, uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_enregistrer_checkout(p_intent_id uuid, p_actor uuid, p_reference text, p_checkout_url text) RETURNS TABLE(intent_id uuid, checkout_state text, provider_reference text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_intent public.messay_interurbain_payment_intents%ROWTYPE;
  v_hold public.messay_bus_sieges_reservations%ROWTYPE;
  v_status text;
  v_depart_ouvert boolean;
  v_company_ok boolean;
  v_now timestamptz;
BEGIN
  IF p_intent_id IS NULL OR p_actor IS NULL OR
     p_reference IS NULL OR p_reference !~ '^[A-Za-z0-9_-]{4,128}$' OR
     p_checkout_url IS DISTINCT FROM ('https://geniuspay.ci/checkout/' || p_reference) THEN
    RAISE EXCEPTION 'Session fournisseur invalide' USING ERRCODE = '22023';
  END IF;

  SELECT i.* INTO v_intent
    FROM public.messay_interurbain_payment_intents i
   WHERE i.id = p_intent_id FOR UPDATE;
  IF NOT FOUND OR v_intent.actor_user_id <> p_actor THEN
    RAISE EXCEPTION 'Intention introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF v_intent.financial_status <> 'PENDING' OR
     v_intent.issuance_status <> 'NOT_ISSUED' THEN
    RAISE EXCEPTION 'Intention non admissible' USING ERRCODE = 'P0001';
  END IF;

  -- Une session déjà enregistrée ne peut être répétée qu'à l'identique.
  -- Contrairement à l'ancienne version, on ne retourne JAMAIS READY
  -- sans revérifier l'expiration du hold et la disponibilité du départ.
  IF v_intent.provider_reference IS NOT NULL
     OR v_intent.checkout_url IS NOT NULL THEN
    IF v_intent.checkout_state NOT IN ('READY', 'RECONCILE')
       OR v_intent.provider_reference IS DISTINCT FROM p_reference
       OR v_intent.checkout_url IS DISTINCT FROM p_checkout_url THEN
      RAISE EXCEPTION 'Conflit de session fournisseur'
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF v_intent.checkout_state NOT IN ('CLAIMED', 'RECONCILE') THEN
    RAISE EXCEPTION 'Conflit de session fournisseur' USING ERRCODE = 'P0001';
  END IF;

  SELECT h.* INTO v_hold
    FROM public.messay_bus_sieges_reservations h
   WHERE h.id = v_intent.hold_id FOR UPDATE;

  -- Un départ annulé, dépassé ou une compagnie suspendue interdit READY,
  -- même si le prestataire a réussi à créer une session de checkout.
  SELECT EXISTS (
    SELECT 1
    FROM public.messay_bus_affectations a
    JOIN public.horaires horaire ON horaire.id = a.horaire_id
    WHERE a.id = v_intent.affectation_id
      AND a.company_id = v_intent.company_id
      AND a.gare_id = v_hold.gare_id
      AND upper(coalesce(a.statut, '')) IN ('PROGRAMME', 'PROGRAMMEE')
      AND a.capacite_snapshot BETWEEN 1 AND 120
      AND v_hold.siege_numero BETWEEN 1 AND a.capacite_snapshot
      AND (a.date_depart + horaire.heure_depart) >
          (clock_timestamp() AT TIME ZONE 'Africa/Abidjan')
  ) INTO v_depart_ouvert;

  SELECT EXISTS (
    SELECT 1 FROM public.companies c
    WHERE c.id = v_intent.company_id
      AND c.is_active IS TRUE AND c.is_verified IS TRUE
  ) INTO v_company_ok;

  v_now := clock_timestamp();
  IF v_hold.id IS NULL
     OR v_hold.statut IS DISTINCT FROM 'EN_ATTENTE'
     OR v_hold.company_id IS DISTINCT FROM v_intent.company_id
     OR v_hold.actor_user_id IS DISTINCT FROM v_intent.actor_user_id
     OR v_hold.affectation_id IS DISTINCT FROM v_intent.affectation_id
     OR v_hold.request_id IS DISTINCT FROM v_intent.request_id
     OR v_hold.expire_le <= v_now
     OR v_hold.expire_le IS DISTINCT FROM v_intent.hold_expires_at
     OR v_intent.checkout_state = 'RECONCILE'
     OR NOT v_depart_ouvert
     OR NOT v_company_ok THEN
    v_status := 'RECONCILE';
  ELSE
    v_status := 'READY';
  END IF;

  UPDATE public.messay_interurbain_payment_intents i
     SET checkout_state = v_status,
         provider_reference = p_reference,
         checkout_url = p_checkout_url,
         updated_at = clock_timestamp()
   WHERE i.id = p_intent_id;

  -- File durable creee automatiquement apres la session fournisseur.
  -- Job durable si reference connue, meme pour RECONCILE; aucun paiement lance ici.
  IF v_status IN ('READY', 'RECONCILE') THEN
    INSERT INTO public.messay_interurbain_reconciliation_jobs (intent_id)
      VALUES (p_intent_id)
    ON CONFLICT ON CONSTRAINT messay_interurbain_reconciliation_jobs_pkey DO NOTHING;
  END IF;

  RETURN QUERY SELECT p_intent_id, v_status, p_reference;
END;
$_$;


--
-- Name: messay_interurbain_finaliser_paiement(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_finaliser_paiement(p_intent_id uuid, p_provider jsonb) RETURNS TABLE(resultat text, billet_id uuid, motif text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_intent public.messay_interurbain_payment_intents%ROWTYPE;
  v_hold public.messay_bus_sieges_reservations%ROWTYPE;
  v_date_depart date;
  v_depart_statut text;
  v_depart_local timestamp without time zone;
  v_capacite integer;
  v_active boolean;
  v_verified boolean;
  v_valid_hold boolean;
  v_review text := null;
  v_billet_id uuid;
  v_txid text;
  v_now timestamptz;
BEGIN
  IF p_intent_id IS NULL OR p_provider IS NULL OR jsonb_typeof(p_provider) <> 'object' THEN
    RAISE EXCEPTION 'Arguments invalides' USING ERRCODE = '22023';
  END IF;

  -- Première barrière : verrou sur l'intention, idempotence des reprises.
  SELECT i.* INTO v_intent
    FROM public.messay_interurbain_payment_intents i
   WHERE i.id = p_intent_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Intention introuvable' USING ERRCODE = 'P0002';
  END IF;

  -- Un webhook répété ne crée jamais un second billet.
  IF v_intent.financial_status = 'SUCCEEDED'
     AND v_intent.issuance_status = 'ISSUED' THEN
    SELECT t.id INTO v_billet_id FROM public.tickets t
     WHERE t.intent_id = p_intent_id AND t.hold_id = v_intent.hold_id;
    IF v_billet_id IS NOT NULL
       AND v_intent.ticket_id = v_billet_id::text THEN
      RETURN QUERY SELECT 'DEJA_EMIS'::text, v_billet_id, NULL::text;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Billet émis incohérent : intervention requise'
      USING ERRCODE = 'P0001';
  END IF;

  -- Vérifier la réponse serveur brute de l'API GeniusPay marchande.
  -- En cas de montant / référence divergents, ne rien déclarer comme payé.
  IF v_intent.provider <> 'GENIUSPAY' OR v_intent.environment <> 'live'
     OR v_intent.currency <> 'XOF'
     OR v_intent.provider_reference IS NULL
     OR p_provider->>'reference' IS DISTINCT FROM v_intent.provider_reference
     OR p_provider->>'environment' IS DISTINCT FROM 'live'
     OR p_provider->>'currency' IS DISTINCT FROM 'XOF'
     OR p_provider->>'status' IS DISTINCT FROM 'completed'
     OR COALESCE(p_provider->>'amount','') !~ '^[0-9]{1,10}$'
     OR (p_provider->>'amount')::bigint <> v_intent.amount_xof
     OR p_provider#>>'{metadata,order_id}' IS DISTINCT FROM v_intent.id::text
     OR p_provider#>>'{metadata,company_id}' IS DISTINCT FROM v_intent.company_id::text
     OR COALESCE(p_provider->>'id','') !~ '^[0-9]{1,20}$' THEN
    RAISE EXCEPTION 'Données GeniusPay non rapprochées' USING ERRCODE = '22023';
  END IF;
  v_txid := p_provider->>'id';

  -- Une intention déjà remboursée ne doit pas être remise en SUCCEEDED
  -- simplement parce qu'un ancien GET fournisseur dit encore completed.
  IF v_intent.financial_status = 'REFUNDED' THEN
    RETURN QUERY SELECT 'PAIEMENT_A_RAPPROCHER'::text, NULL::uuid, 'INTENTION_DEJA_REMBOURSEE'::text;
    RETURN;
  END IF;

  -- Pas de réouverture automatique d'une intention déjà en rapprochement.
  IF v_intent.financial_status = 'SUCCEEDED'
     OR v_intent.issuance_status <> 'NOT_ISSUED'
     OR v_intent.financial_status <> 'PENDING'
     OR (v_intent.checkout_state IS DISTINCT FROM 'READY' AND v_intent.checkout_state IS DISTINCT FROM 'RECONCILE') THEN
    v_review := 'ETAT_INTENTION_A_RAPPROCHER';
  END IF;

  -- L'ordre des verrous garde la même sérialisation que la réservation mobile :
  -- départ avant hold. Un autre achat ne peut pas prendre la même place
  -- pendant la confirmation.
  SELECT a.date_depart, a.statut,
         (a.date_depart + hr.heure_depart), a.capacite_snapshot
    INTO v_date_depart, v_depart_statut, v_depart_local, v_capacite
    FROM public.messay_bus_affectations a
    JOIN public.horaires hr ON hr.id = a.horaire_id
   WHERE a.id = v_intent.affectation_id AND a.company_id = v_intent.company_id
   FOR UPDATE OF a;
  IF NOT FOUND THEN
    v_review := COALESCE(v_review, 'DEPART_INTROUVABLE');
  END IF;

  SELECT h.* INTO v_hold
    FROM public.messay_bus_sieges_reservations h
   WHERE h.id = v_intent.hold_id FOR UPDATE;
  v_now := clock_timestamp();  -- après attente des verrous

  v_valid_hold := FOUND
    AND v_hold.company_id = v_intent.company_id
    AND v_hold.affectation_id = v_intent.affectation_id
    AND v_hold.actor_user_id = v_intent.actor_user_id
    AND v_hold.request_id = v_intent.request_id
    AND v_hold.statut = 'EN_ATTENTE'
    AND v_hold.expire_le = v_intent.hold_expires_at
    AND v_hold.expire_le > v_now
    AND v_capacite BETWEEN 1 AND 120
    AND v_hold.siege_numero BETWEEN 1 AND v_capacite;
  IF v_valid_hold IS DISTINCT FROM true THEN
    v_review := COALESCE(v_review, 'CAPACITE_OU_HOLD_INVALIDE');
  END IF;
  IF upper(coalesce(v_depart_statut, '')) NOT IN ('PROGRAMME','PROGRAMMEE')
     OR v_depart_local IS NULL
     OR v_depart_local <= (v_now AT TIME ZONE 'Africa/Abidjan') THEN
    v_review := COALESCE(v_review, 'DEPART_NON_VENDABLE');
  END IF;
  SELECT c.is_active, c.is_verified INTO v_active, v_verified
    FROM public.companies c WHERE c.id = v_intent.company_id;
  IF NOT FOUND OR v_active IS DISTINCT FROM true OR v_verified IS DISTINCT FROM true THEN
    v_review := COALESCE(v_review, 'COMPAGNIE_NON_AUTORISEE');
  END IF;
  IF nullif(btrim(coalesce(v_intent.passenger_name,'')), '') IS NULL
     OR nullif(btrim(coalesce(v_intent.passenger_phone,'')), '') IS NULL THEN
    v_review := COALESCE(v_review, 'PASSAGER_NON_IDENTIFIE');
  END IF;

  -- Aucune emission de billet sans rapprochement de l'inventaire.
  -- Une confirmation fournisseur tardive reste SUCCEEDED mais va en REVIEW.
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_interurbain_departs_places_verifies inv
    JOIN public.messay_bus_affectations a ON a.id=inv.affectation_id
    WHERE inv.affectation_id=v_intent.affectation_id
      AND inv.company_id=v_intent.company_id
      AND inv.gare_id=a.gare_id
  ) THEN
    v_review := COALESCE(v_review, 'INVENTAIRE_NON_RAPPROCHE');
  END IF;

  -- Quoi qu'il arrive à la place, ne pas perdre une confirmation financière
  -- réellement observée. Les erreurs métier de disponibilité ne provoquent
  -- donc PAS de ROLLBACK de cet UPDATE.
  UPDATE public.messay_interurbain_payment_intents i
     SET financial_status = 'SUCCEEDED',
         paid_at = COALESCE(i.paid_at, v_now),
         provider_transaction_id = v_txid,
         checkout_state = CASE WHEN v_review IS NULL THEN i.checkout_state ELSE 'RECONCILE' END,
         issuance_status = CASE WHEN v_review IS NULL THEN i.issuance_status ELSE 'RECONCILE' END,
         review_reason = v_review,
         updated_at = v_now
   WHERE i.id = p_intent_id;

  IF v_review IS NOT NULL THEN
    RETURN QUERY SELECT 'PAIEMENT_A_RAPPROCHER'::text, NULL::uuid, v_review;
    RETURN;
  END IF;

  -- Inventaire canonique : confirme l'unique place technique déjà bloquée.
  -- Son numéro n'est PAS communiqué au voyageur ni stocké comme siège attribué.
  UPDATE public.messay_bus_sieges_reservations h
     SET statut = 'CONFIRMEE', maj_le = v_now
   WHERE h.id = v_intent.hold_id
     AND h.statut = 'EN_ATTENTE';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conflit de capacité après verrouillage' USING ERRCODE = 'P0001';
  END IF;

  -- `tickets.user_id` cible auth.users(id), alors que actor_user_id vient du
  -- JWT backend MESSAY (Prisma User) : on n'invente PAS leur équivalence.
  -- Liaison à l'identité client à traiter explicitement dans le prochain lot.
  v_billet_id := gen_random_uuid();
  INSERT INTO public.tickets (
    id, company_id, route_id, user_id,
    passenger_name, passenger_phone, seat_number, travel_date,
    qr_code, status, price_paid, created_at,
    intent_id, hold_id, affectation_id
  ) VALUES (
    v_billet_id, v_intent.company_id, NULL, NULL,
    v_intent.passenger_name, v_intent.passenger_phone, NULL, v_date_depart,
    gen_random_uuid()::text, 'PAYE', v_intent.amount_xof::integer,
    (v_now AT TIME ZONE 'UTC'),
    v_intent.id, v_intent.hold_id, v_intent.affectation_id
  );

  UPDATE public.messay_interurbain_payment_intents i
     SET issuance_status = 'ISSUED', ticket_id = v_billet_id::text,
         issued_at = v_now, review_reason = NULL, updated_at = v_now
   WHERE i.id = p_intent_id;

  RETURN QUERY SELECT 'BILLET_EMIS'::text, v_billet_id, NULL::text;
END;
$_$;


--
-- Name: messay_interurbain_lier_evenements_webhook(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_lier_evenements_webhook(p_intent_id uuid, p_provider_reference text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_count integer := 0;
BEGIN

  IF p_intent_id IS NULL
     OR p_provider_reference IS NULL
     OR p_provider_reference !~ '^[A-Za-z0-9_-]{4,128}$'
  THEN
    RAISE EXCEPTION 'MESSAY_REFERENCE_INVALIDE'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.messay_interurbain_payment_intents i
    WHERE i.id = p_intent_id
      AND i.provider_reference = p_provider_reference
      AND i.provider = 'GENIUSPAY'
      AND i.environment = 'live'
      AND i.checkout_state IN ('READY', 'RECONCILE')
  ) THEN
    RAISE EXCEPTION 'MESSAY_INTENTION_REFERENCE_INCOHERENTE'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.messay_interurbain_geniuspay_webhook_events e
  SET intent_id = p_intent_id
  WHERE e.intent_id IS NULL
    AND e.environment = 'live'
    AND e.event_type LIKE 'payment.%'

    AND (
      e.payload ->> 'reference' = p_provider_reference
      OR e.payload #>> '{data,reference}' = p_provider_reference
      OR e.payload #>> '{data,payment,reference}' = p_provider_reference
      OR e.payload #>> '{payment,reference}' = p_provider_reference
    )

    -- Aucun autre champ de référence ne doit contredire
    -- la référence marchande attendue.
    AND NOT EXISTS (
      SELECT 1
      FROM unnest(ARRAY[
        e.payload ->> 'reference',
        e.payload #>> '{data,reference}',
        e.payload #>> '{data,payment,reference}',
        e.payload #>> '{payment,reference}'
      ]) AS r(reference_value)
      WHERE r.reference_value IS NOT NULL
        AND r.reference_value <> p_provider_reference
    )

    AND EXISTS (
      SELECT 1
      FROM public.messay_interurbain_payment_intents i
      WHERE i.id = p_intent_id
        AND i.provider_reference = p_provider_reference
        AND i.provider = 'GENIUSPAY'
        AND i.environment = 'live'
        AND i.checkout_state IN ('READY', 'RECONCILE')
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;

  -- Rattachement d'audit uniquement.
  -- Aucun changement de statut financier.
  -- Aucune émission de billet.
  RETURN v_count;

END;
$_$;


--
-- Name: messay_interurbain_rattraper_webhooks_tardifs(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_rattraper_webhooks_tardifs(p_limit integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'MESSAY_RATTRAPAGE_LIMITE_INVALIDE' USING ERRCODE='22023';
  END IF;

  WITH candidats AS (
    SELECT e.id AS event_row_id, i.id AS matched_intent_id
    FROM public.messay_interurbain_geniuspay_webhook_events AS e
    JOIN public.messay_interurbain_payment_intents AS i
      ON i.provider_reference = COALESCE(
        e.payload ->> 'reference',
        e.payload #>> '{data,reference}',
        e.payload #>> '{data,payment,reference}',
        e.payload #>> '{payment,reference}'
      )
    WHERE e.intent_id IS NULL
      AND e.environment = 'live'
      AND e.event_type LIKE 'payment.%'
      AND i.provider = 'GENIUSPAY'
      AND i.environment = 'live'
      AND i.checkout_state IN ('READY', 'RECONCILE')
      AND i.provider_reference ~ '^[A-Za-z0-9_-]{4,128}$'
      -- Un champ de reference contradictoire bloque le rattachement.
      AND NOT EXISTS (
        SELECT 1 FROM unnest(ARRAY[
          e.payload ->> 'reference',
          e.payload #>> '{data,reference}',
          e.payload #>> '{data,payment,reference}',
          e.payload #>> '{payment,reference}'
        ]) AS r(reference_value)
        WHERE r.reference_value IS NOT NULL
          AND r.reference_value <> i.provider_reference
      )
    ORDER BY e.received_at, e.id
    LIMIT p_limit
    FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE public.messay_interurbain_geniuspay_webhook_events AS e
     SET intent_id = c.matched_intent_id
    FROM candidats AS c
   WHERE e.id = c.event_row_id
     AND e.intent_id IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$_$;


--
-- Name: messay_interurbain_reclamer_checkout(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_reclamer_checkout(p_intent_id uuid, p_actor uuid) RETURNS TABLE(intent_id uuid, company_id uuid, amount_xof bigint, hold_expires_at timestamp with time zone, checkout_state text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
  v_intent public.messay_interurbain_payment_intents%ROWTYPE;
  v_hold public.messay_bus_sieges_reservations%ROWTYPE;
  v_active boolean;
  v_verified boolean;
  v_depart_statut text;
  v_depart_local timestamp without time zone;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_intent_id IS NULL OR p_actor IS NULL THEN
    RAISE EXCEPTION 'Paramètres invalides' USING ERRCODE = '22023';
  END IF;

  SELECT i.* INTO v_intent
    FROM public.messay_interurbain_payment_intents i
   WHERE i.id = p_intent_id
   FOR UPDATE;
  IF NOT FOUND OR v_intent.actor_user_id <> p_actor THEN
    RAISE EXCEPTION 'Intention introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF v_intent.checkout_state <> 'NEW'
     OR v_intent.financial_status <> 'PENDING'
     OR v_intent.issuance_status <> 'NOT_ISSUED'
     OR v_intent.provider_reference IS NOT NULL
     OR v_intent.checkout_url IS NOT NULL THEN
    RAISE EXCEPTION 'Intention déjà réclamée ou non admissible'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT h.* INTO v_hold
    FROM public.messay_bus_sieges_reservations h
   WHERE h.id = v_intent.hold_id
   FOR UPDATE;
  -- Clock recalculée APRÈS une éventuelle attente de verrou.
  v_now := clock_timestamp();
  IF NOT FOUND
     OR v_hold.company_id <> v_intent.company_id
     OR v_hold.affectation_id <> v_intent.affectation_id
     OR v_hold.actor_user_id <> v_intent.actor_user_id
     OR v_hold.request_id <> v_intent.request_id
     OR v_hold.statut <> 'EN_ATTENTE'
     OR v_hold.expire_le <= v_now
     OR v_intent.hold_expires_at <> v_hold.expire_le THEN
    RAISE EXCEPTION 'Réservation de capacité non valable'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT a.statut, a.date_depart + h.heure_depart
    INTO v_depart_statut, v_depart_local
    FROM public.messay_bus_affectations a
    JOIN public.horaires h ON h.id = a.horaire_id
   WHERE a.id = v_intent.affectation_id
     AND a.company_id = v_intent.company_id
     AND a.gare_id = v_hold.gare_id;
  IF NOT FOUND
     OR upper(coalesce(v_depart_statut, '')) NOT IN ('PROGRAMME', 'PROGRAMMEE')
     OR v_depart_local <= (v_now AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'Départ indisponible' USING ERRCODE = 'P0001';
  END IF;

  SELECT c.is_active, c.is_verified
    INTO v_active, v_verified
    FROM public.companies c WHERE c.id = v_intent.company_id;
  IF NOT FOUND OR v_active IS DISTINCT FROM true OR v_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Compagnie non autorisée' USING ERRCODE = 'P0001';
  END IF;

  -- Le contrôle doit être refait juste avant la mutation, car des locks
  -- précédents peuvent retarder la fonction jusqu'à expiration de la place.
  v_now := clock_timestamp();
  IF v_hold.expire_le <= v_now
     OR v_depart_local <= (v_now AT TIME ZONE 'Africa/Abidjan') THEN
    RAISE EXCEPTION 'Réservation ou départ expiré' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.messay_interurbain_payment_intents i
     SET checkout_state = 'CLAIMED', updated_at = v_now
   WHERE i.id = p_intent_id;

  RETURN QUERY SELECT v_intent.id, v_intent.company_id, v_intent.amount_xof,
                      v_intent.hold_expires_at, 'CLAIMED'::text;
END;
$$;


--
-- Name: messay_interurbain_recuperer_reference_webhook(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_recuperer_reference_webhook(p_intent_id uuid, p_provider jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_intent public.messay_interurbain_payment_intents%ROWTYPE;
  v_ref text;
  v_events_count integer;
  v_already boolean;
BEGIN
  IF p_intent_id IS NULL OR p_provider IS NULL OR jsonb_typeof(p_provider) <> 'object' THEN
    RAISE EXCEPTION 'MESSAY_RECUPERATION_ARGUMENTS_INVALIDES' USING ERRCODE='22023';
  END IF;

  -- Unique source de verite de l'intention; verrou avant modification.
  SELECT i.* INTO v_intent
  FROM public.messay_interurbain_payment_intents i
  WHERE i.id=p_intent_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'MESSAY_INTENTION_INTROUVABLE' USING ERRCODE='P0002';
  END IF;
  IF v_intent.checkout_state <> 'RECONCILE'
     OR v_intent.financial_status <> 'PENDING'
     OR v_intent.issuance_status <> 'NOT_ISSUED'
     OR v_intent.provider <> 'GENIUSPAY'
     OR v_intent.environment <> 'live'
     OR v_intent.currency <> 'XOF' THEN
    RAISE EXCEPTION 'MESSAY_INTENTION_NON_ADMISSIBLE' USING ERRCODE='P0001';
  END IF;

  v_ref := p_provider->>'reference';
  -- Le JSON doit avoir ete obtenu par GET serveur, jamais accepte d'un mobile.
  -- Ce controle SQL compare des champs mais NE prouve PAS son authenticite.
  IF v_ref IS NULL OR v_ref !~ '^[A-Za-z0-9_-]{4,128}$'
     OR p_provider->>'environment' IS DISTINCT FROM 'live'
     OR p_provider->>'currency' IS DISTINCT FROM 'XOF'
     OR jsonb_typeof(p_provider->'amount') IS DISTINCT FROM 'number'
     OR COALESCE(p_provider->>'amount','') !~ '^[0-9]{1,10}$'
     OR (p_provider->>'amount')::bigint <> v_intent.amount_xof
     OR p_provider#>>'{metadata,order_id}' IS DISTINCT FROM v_intent.id::text
     OR p_provider#>>'{metadata,company_id}' IS DISTINCT FROM v_intent.company_id::text
     OR NULLIF(btrim(COALESCE(p_provider->>'status','')), '') IS NULL
     OR length(p_provider->>'status') > 40 THEN
    RAISE EXCEPTION 'MESSAY_GET_FOURNISSEUR_INCOHERENT' USING ERRCODE='22023';
  END IF;
  IF v_intent.provider_reference IS NOT NULL AND v_intent.provider_reference <> v_ref THEN
    RAISE EXCEPTION 'MESSAY_REFERENCE_EXISTANTE_CONTRADICTOIRE' USING ERRCODE='P0001';
  END IF;

  -- Verrouille tous les indices signes de l'inbox portant le meme order_id.
  -- L'inbox ne doit etre accessible en ecriture qu'au service d'ingestion HMAC.
  PERFORM 1 FROM public.messay_interurbain_geniuspay_webhook_events e
  WHERE e.payload #>> '{data,metadata,order_id}'=p_intent_id::text
  FOR UPDATE;
  SELECT count(*) INTO v_events_count
  FROM public.messay_interurbain_geniuspay_webhook_events e
  WHERE e.payload #>> '{data,metadata,order_id}'=p_intent_id::text;
  IF v_events_count = 0 THEN
    RAISE EXCEPTION 'MESSAY_AUCUN_WEBHOOK_SIGNE_ASSOCIABLE' USING ERRCODE='P0001';
  END IF;
  IF v_events_count > 500 THEN
    RAISE EXCEPTION 'MESSAY_TROP_WEBHOOKS_REVUE_MANUELLE' USING ERRCODE='P0001';
  END IF;

  -- Tous les evenements matches doivent etre coherents; aucun arbitrage au hasard.
  IF EXISTS (
    SELECT 1 FROM public.messay_interurbain_geniuspay_webhook_events e
    WHERE e.payload #>> '{data,metadata,order_id}'=p_intent_id::text
      AND (
        e.environment IS DISTINCT FROM 'live'
        OR e.event_type NOT LIKE 'payment.%'
        OR e.payload->>'environment' IS DISTINCT FROM 'live'
        OR e.payload->>'event' IS DISTINCT FROM e.event_type
        OR e.payload->>'id' IS DISTINCT FROM e.provider_event_id
        OR e.raw_sha256 !~ '^[0-9a-fA-F]{64}$'
        OR e.processing_error_code IS NOT NULL
        OR (e.intent_id IS NOT NULL AND e.intent_id <> p_intent_id)
        OR e.payload #>> '{data,reference}' IS DISTINCT FROM v_ref
        OR e.payload #>> '{data,metadata,company_id}' IS DISTINCT FROM v_intent.company_id::text
        OR e.payload #>> '{data,currency}' IS DISTINCT FROM 'XOF'
        OR jsonb_typeof(e.payload #> '{data,amount}') IS DISTINCT FROM 'number'
        OR COALESCE(e.payload #>> '{data,amount}', '') !~ '^[0-9]{1,10}$'
        OR (e.payload #>> '{data,amount}')::bigint IS DISTINCT FROM v_intent.amount_xof
        OR EXISTS (
          SELECT 1 FROM unnest(ARRAY[
            e.payload ->> 'reference',
            e.payload #>> '{payment,reference}',
            e.payload #>> '{data,payment,reference}'
          ]) refs(value)
          WHERE refs.value IS NOT NULL AND refs.value <> v_ref
        )
      )
  ) THEN
    RAISE EXCEPTION 'MESSAY_WEBHOOKS_CONTRADICTOIRES_REVUE_MANUELLE' USING ERRCODE='P0001';
  END IF;

  -- Une reference dont un webhook identifie un autre order_id est suspecte.
  IF EXISTS (
    SELECT 1 FROM public.messay_interurbain_geniuspay_webhook_events e
    WHERE e.environment='live'
      AND e.payload #>> '{data,reference}'=v_ref
      AND (e.payload #>> '{data,metadata,order_id}' IS DISTINCT FROM p_intent_id::text
           OR (e.intent_id IS NOT NULL AND e.intent_id <> p_intent_id))
  ) THEN
    RAISE EXCEPTION 'MESSAY_REFERENCE_LIEE_A_AUTRE_INTENTION' USING ERRCODE='P0001';
  END IF;

  -- Ne pas ressusciter automatiquement une file fermee en REVIEW ou DONE.
  IF EXISTS (
    SELECT 1 FROM public.messay_interurbain_reconciliation_jobs j
    WHERE j.intent_id=p_intent_id AND j.state IN ('REVIEW','DONE')
  ) THEN
    RAISE EXCEPTION 'MESSAY_JOB_CLOTURE_REVUE_MANUELLE' USING ERRCODE='P0001';
  END IF;

  v_already := v_intent.provider_reference IS NOT NULL;
  IF NOT v_already THEN
    UPDATE public.messay_interurbain_payment_intents i
    SET provider_reference=v_ref, updated_at=clock_timestamp()
    WHERE i.id=p_intent_id;
  END IF;
  -- L'etat reste RECONCILE, PENDING, NOT_ISSUED: ne pas convertir en READY.
  UPDATE public.messay_interurbain_geniuspay_webhook_events e
  SET intent_id=p_intent_id
  WHERE e.intent_id IS NULL
    AND e.payload #>> '{data,metadata,order_id}'=p_intent_id::text;

  INSERT INTO public.messay_interurbain_reconciliation_jobs(intent_id)
  VALUES(p_intent_id)
  ON CONFLICT ON CONSTRAINT messay_interurbain_reconciliation_jobs_pkey DO NOTHING;

  RETURN CASE WHEN v_already THEN 'DEJA_RECUPEREE' ELSE 'REFERENCE_RECUPEREE' END;
END;
$_$;


--
-- Name: messay_interurbain_reference_recovery_on_intent(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_reference_recovery_on_intent() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
  IF NEW.checkout_state = 'RECONCILE'
     AND NEW.financial_status = 'PENDING'
     AND NEW.issuance_status = 'NOT_ISSUED'
     AND NEW.provider_reference IS NULL THEN
    INSERT INTO public.messay_interurbain_reference_recovery_jobs(intent_id)
    VALUES (NEW.id)
    ON CONFLICT ON CONSTRAINT messay_interurbain_reference_recovery_jobs_pkey
    DO NOTHING;
  END IF;

  -- DONE signifie ici : *reference retrouvee*, pas paiement confirme.
  IF NEW.provider_reference IS NOT NULL
     AND OLD.provider_reference IS DISTINCT FROM NEW.provider_reference THEN
    UPDATE public.messay_interurbain_reference_recovery_jobs j
       SET state = 'DONE', lease_token = NULL, leased_until = NULL,
           last_reason = 'REFERENCE_ENREGISTREE', updated_at = clock_timestamp()
     WHERE j.intent_id = NEW.id
       AND j.state IN ('PENDING','RETRY','LEASED');
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: messay_interurbain_valider_embarquement(text, uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_interurbain_valider_embarquement(p_qr_code text, p_company_id uuid, p_gare_id uuid, p_agent_auth_user_id uuid) RETURNS TABLE(resultat text, billet_id uuid, embarque_le timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $_$
DECLARE
  v_ticket public.tickets%ROWTYPE;
  v_existing public.messay_interurbain_embarquements%ROWTYPE;
  v_date_depart date;
  v_statut_depart text;
  v_today date := (clock_timestamp() AT TIME ZONE 'Africa/Abidjan')::date;
BEGIN
  IF p_qr_code IS NULL OR p_qr_code !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    OR p_company_id IS NULL OR p_gare_id IS NULL OR p_agent_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'E32_ARGUMENTS_INVALIDES' USING ERRCODE='22023';
  END IF;

  -- Server verified Supabase Auth, SQL additionally checks CURRENT ACTIVE grants.
  IF NOT (
    EXISTS (SELECT 1 FROM public.messay_company_access a
      WHERE a.auth_user_id = p_agent_auth_user_id AND a.company_id = p_company_id
        AND a.actif IS TRUE AND a.role = 'DIRECTION')
    OR EXISTS (SELECT 1 FROM public.messay_gare_staff s
      WHERE s.auth_user_id = p_agent_auth_user_id AND s.company_id = p_company_id
        AND s.gare_id = p_gare_id AND s.actif IS TRUE
        AND s.role IN ('CHEF_GARE','AGENT_EMBARQUEMENT'))
  ) THEN
    RAISE EXCEPTION 'E32_AGENT_NON_AUTORISE' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.gares g
                 WHERE g.id=p_gare_id AND g.company_id=p_company_id) THEN
    RAISE EXCEPTION 'E32_GARE_NON_AUTORISEE' USING ERRCODE='42501';
  END IF;

  -- Serialises simultaneous scans for this exact ticket.
  SELECT t.* INTO v_ticket FROM public.tickets t
    WHERE t.qr_code = p_qr_code FOR UPDATE;
  IF NOT FOUND OR v_ticket.company_id IS DISTINCT FROM p_company_id THEN
    RETURN QUERY SELECT 'BILLET_INTRouvable'::text, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT a.date_depart, a.statut
    INTO v_date_depart, v_statut_depart
    FROM public.messay_interurbain_payment_intents i
    JOIN public.messay_bus_affectations a ON a.id=i.affectation_id
      AND a.company_id=i.company_id AND a.gare_id=p_gare_id
    JOIN public.messay_bus_sieges_reservations h ON h.id=i.hold_id
      AND h.company_id=i.company_id AND h.affectation_id=i.affectation_id
      AND h.actor_user_id=i.actor_user_id AND h.request_id=i.request_id
    JOIN public.companies c ON c.id=i.company_id AND c.is_active IS TRUE AND c.is_verified IS TRUE
    WHERE i.id=v_ticket.intent_id AND i.company_id=p_company_id
      AND i.affectation_id=v_ticket.affectation_id
      AND i.hold_id=v_ticket.hold_id
      AND i.ticket_id=v_ticket.id::text
      AND i.amount_xof=v_ticket.price_paid::bigint
      AND i.financial_status='SUCCEEDED' AND i.issuance_status='ISSUED'
      AND h.statut='CONFIRMEE';
  IF NOT FOUND OR v_date_depart IS DISTINCT FROM v_ticket.travel_date
     OR upper(coalesce(v_statut_depart,'')) NOT IN ('PROGRAMME','PROGRAMMEE') THEN
    RETURN QUERY SELECT 'BILLET_NON_ADMISSIBLE'::text, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT b.* INTO v_existing FROM public.messay_interurbain_embarquements b
    WHERE b.ticket_id=v_ticket.id;
  IF v_ticket.status='UTILISE' THEN
    IF NOT FOUND THEN
      RAISE EXCEPTION 'E32_UTILISE_SANS_AUDIT' USING ERRCODE='P0001';
    END IF;
    RETURN QUERY SELECT 'DEJA_UTILISE'::text, v_ticket.id, v_existing.valide_le;
    RETURN;
  END IF;
  IF FOUND OR v_ticket.status IS DISTINCT FROM 'PAYE' THEN
    RETURN QUERY SELECT 'BILLET_NON_ADMISSIBLE'::text, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;
  IF v_date_depart <> v_today THEN
    RETURN QUERY SELECT 'AUTRE_JOUR_DEPART'::text, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;

  -- Atomic audit + state transition; any failure rolls back both writes.
  INSERT INTO public.messay_interurbain_embarquements
    (ticket_id,company_id,gare_id,affectation_id,agent_auth_user_id)
    VALUES (v_ticket.id,p_company_id,p_gare_id,v_ticket.affectation_id,p_agent_auth_user_id)
    RETURNING valide_le INTO embarque_le;
  UPDATE public.tickets t SET status='UTILISE'
    WHERE t.id=v_ticket.id AND t.status='PAYE';
  IF NOT FOUND THEN RAISE EXCEPTION 'E32_CONFLIT_STATUT' USING ERRCODE='P0001'; END IF;
  resultat := 'EMBARQUEMENT_VALIDE'; billet_id := v_ticket.id;
  RETURN NEXT;
END;
$_$;


--
-- Name: messay_mobile_bloquer_place(uuid, uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_mobile_bloquer_place(p_affectation_id uuid, p_actor uuid, p_request_id uuid) RETURNS TABLE(reservation_id uuid, expire_le timestamp with time zone, statut text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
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
$$;


--
-- Name: messay_reject_immutable_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.messay_reject_immutable_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
BEGIN
  RAISE EXCEPTION 'MESSAY: historique immuable; ajouter un evenement correctif';
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: users; Type: TABLE; Schema: auth; Owner: -
--

CREATE TABLE auth.users (
    id uuid NOT NULL,
    email text
);


--
-- Name: billets_test; Type: TABLE; Schema: messay_demo; Owner: -
--

CREATE TABLE messay_demo.billets_test (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hold_id uuid NOT NULL,
    company_id uuid NOT NULL,
    affectation_id uuid NOT NULL,
    actor_user_id uuid NOT NULL,
    passager_nom text NOT NULL,
    passager_telephone text NOT NULL,
    montant_indicatif_xof integer NOT NULL,
    qr_code uuid DEFAULT gen_random_uuid() NOT NULL,
    statut text DEFAULT 'TEST'::text NOT NULL,
    siege_attribue integer,
    cree_le timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT billets_test_montant_indicatif_xof_check CHECK (((montant_indicatif_xof >= 0) AND (montant_indicatif_xof <= 2500000))),
    CONSTRAINT billets_test_passager_nom_check CHECK (((char_length(passager_nom) >= 2) AND (char_length(passager_nom) <= 160))),
    CONSTRAINT billets_test_passager_telephone_check CHECK ((passager_telephone ~ '^\+?[0-9]{8,15}$'::text)),
    CONSTRAINT billets_test_siege_attribue_check CHECK (((siege_attribue >= 1) AND (siege_attribue <= 120))),
    CONSTRAINT billets_test_statut_check CHECK ((statut = 'TEST'::text))
);


--
-- Name: tarifs_reserves; Type: TABLE; Schema: messay_demo; Owner: -
--

CREATE TABLE messay_demo.tarifs_reserves (
    hold_id uuid NOT NULL,
    montant_xof integer NOT NULL,
    CONSTRAINT tarifs_reserves_montant_xof_check CHECK (((montant_xof >= 0) AND (montant_xof <= 2500000)))
);


--
-- Name: AccountDeletionRequest; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AccountDeletionRequest" (
    id text NOT NULL,
    "userId" text,
    "sourceTicketId" text,
    status text DEFAULT 'PENDING_VERIFICATION'::text NOT NULL,
    "verificationMethod" text,
    "verifiedAt" timestamp(3) without time zone,
    "reviewedAt" timestamp(3) without time zone,
    "completedAt" timestamp(3) without time zone,
    "retentionReason" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: BilletEvent; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletEvent" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "eventId" text NOT NULL,
    quantite integer DEFAULT 1 NOT NULL,
    "prixTotal" double precision NOT NULL,
    "qrCode" text NOT NULL,
    statut text DEFAULT 'VALIDE'::text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: Camion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Camion" (
    id text NOT NULL,
    type public."TypeCamion" NOT NULL,
    capacite double precision NOT NULL,
    immatriculation text NOT NULL,
    marque text,
    modele text,
    annee integer,
    statut text DEFAULT 'DISPONIBLE'::text NOT NULL,
    disponible boolean DEFAULT true NOT NULL,
    "positionLatitude" double precision,
    "positionLongitude" double precision,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: Chauffeur; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Chauffeur" (
    id text NOT NULL,
    "userId" text NOT NULL,
    permis text NOT NULL,
    "numeroPermis" text NOT NULL,
    photo text,
    experience integer DEFAULT 0 NOT NULL,
    notation double precision DEFAULT 5.0 NOT NULL,
    "nombreLivraisons" integer DEFAULT 0 NOT NULL,
    statut text DEFAULT 'DISPONIBLE'::text NOT NULL,
    disponible boolean DEFAULT true NOT NULL,
    "positionLatitude" double precision,
    "positionLongitude" double precision,
    "isVerified" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: CommandeBTP; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CommandeBTP" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "typeMateriau" public."TypeMateriau" NOT NULL,
    quantite double precision NOT NULL,
    unite text DEFAULT 'TONNE'::text NOT NULL,
    "typeCamion" public."TypeCamion" NOT NULL,
    "adresseLivraison" text NOT NULL,
    "latitudeLivraison" double precision NOT NULL,
    "longitudeLivraison" double precision NOT NULL,
    "dateLivraison" timestamp(3) without time zone NOT NULL,
    "heurePreferee" text,
    prix double precision NOT NULL,
    statut public."CommandeBTPStatus" DEFAULT 'EN_ATTENTE'::public."CommandeBTPStatus" NOT NULL,
    priorite integer DEFAULT 1 NOT NULL,
    "dateAssignation" timestamp(3) without time zone,
    "chauffeurId" text,
    "camionId" text,
    "positionLiveLatitude" double precision,
    "positionLiveLongitude" double precision,
    "etaMinutes" integer,
    "noteChauffeur" double precision,
    commentaire text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: Conducteur; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Conducteur" (
    id text NOT NULL,
    "userId" text NOT NULL,
    permis text NOT NULL,
    "numeroPermis" text NOT NULL,
    "vehiculeType" text DEFAULT 'TRICYCLE'::text NOT NULL,
    immatriculation text NOT NULL,
    statut text DEFAULT 'HORS_LIGNE'::text NOT NULL,
    disponible boolean DEFAULT false NOT NULL,
    "positionLatitude" double precision,
    "positionLongitude" double precision,
    note double precision DEFAULT 5.0 NOT NULL,
    "nombreCourses" integer DEFAULT 0 NOT NULL,
    "selfieVerification" text,
    "isVerified" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "isAvailable" boolean DEFAULT false NOT NULL,
    rating double precision DEFAULT 5.0 NOT NULL
);


--
-- Name: Configuration; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Configuration" (
    id text NOT NULL,
    cle text NOT NULL,
    valeur text NOT NULL,
    description text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: Course; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Course" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "conducteurId" text,
    "departLatitude" double precision NOT NULL,
    "departLongitude" double precision NOT NULL,
    "departAdresse" text NOT NULL,
    "destinationLatitude" double precision NOT NULL,
    "destinationLongitude" double precision NOT NULL,
    "destinationAdresse" text NOT NULL,
    distance double precision NOT NULL,
    "dureeEstimee" integer NOT NULL,
    prix double precision NOT NULL,
    statut public."CourseStatus" DEFAULT 'EN_ATTENTE'::public."CourseStatus" NOT NULL,
    "partageTrajet" boolean DEFAULT false NOT NULL,
    "noteConducteur" double precision,
    commentaire text,
    "positionLiveLatitude" double precision,
    "positionLiveLongitude" double precision,
    "heureDebut" timestamp(3) without time zone,
    "heureFin" timestamp(3) without time zone,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "destAddress" text,
    duree integer,
    "estimatedPrice" double precision,
    "pickupAddress" text,
    "prixFinal" double precision,
    type text DEFAULT 'STANDARD'::text NOT NULL,
    "baggageSize" text,
    "basePrice" integer,
    "baggageSupplement" integer,
    CONSTRAINT "Course_baggage_pricing_check" CHECK (((("baggageSize" IS NULL) AND ("basePrice" IS NULL) AND ("baggageSupplement" IS NULL)) OR (("baggageSize" IS NOT NULL) AND ("basePrice" IS NOT NULL) AND ("baggageSupplement" IS NOT NULL) AND ("basePrice" = 500) AND ((("baggageSize" = 'AUCUN'::text) AND ("baggageSupplement" = 0)) OR (("baggageSize" = 'PETIT'::text) AND ("baggageSupplement" = 100)) OR (("baggageSize" = 'MOYEN'::text) AND ("baggageSupplement" = 200)) OR (("baggageSize" = 'GRAND'::text) AND ("baggageSupplement" = 500))) AND (prix = (("basePrice" + "baggageSupplement"))::double precision)))),
    CONSTRAINT "Course_fixed_final_price_check" CHECK ((("baggageSize" IS NULL) OR ((("prixFinal" IS NULL) OR ("prixFinal" = prix)) AND ((statut <> 'TERMINEE'::public."CourseStatus") OR ("prixFinal" IS NOT NULL)))))
);


--
-- Name: Event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Event" (
    id text NOT NULL,
    titre text NOT NULL,
    description text NOT NULL,
    categorie public."EventCategorie" NOT NULL,
    date timestamp(3) without time zone NOT NULL,
    "heureDebut" text NOT NULL,
    lieu text NOT NULL,
    adresse text NOT NULL,
    latitude double precision,
    longitude double precision,
    prix double precision NOT NULL,
    image text,
    "placesDisponibles" integer NOT NULL,
    "placesTotal" integer NOT NULL,
    organisateur text NOT NULL,
    "isActif" boolean DEFAULT true NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: LegalAcceptance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LegalAcceptance" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "documentId" text NOT NULL,
    "acceptedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    source text NOT NULL
);


--
-- Name: LegalDocument; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LegalDocument" (
    id text NOT NULL,
    "documentType" text NOT NULL,
    version text NOT NULL,
    language text DEFAULT 'fr'::text NOT NULL,
    content text NOT NULL,
    sha256 text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: Notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Notification" (
    id text NOT NULL,
    "userId" text NOT NULL,
    type public."NotificationType" NOT NULL,
    titre text NOT NULL,
    message text NOT NULL,
    data text,
    "isRead" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: Paiement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Paiement" (
    id text NOT NULL,
    "userId" text NOT NULL,
    montant double precision NOT NULL,
    moyen public."MoyenPaiement" NOT NULL,
    "referenceId" text NOT NULL,
    statut public."PaiementStatus" DEFAULT 'EN_ATTENTE'::public."PaiementStatus" NOT NULL,
    "transactionId" text,
    "stripePaymentId" text,
    recu text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "typeTransaction" public."TypePaiement" NOT NULL
);


--
-- Name: PassengerOtpChallenge; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PassengerOtpChallenge" (
    telephone text NOT NULL,
    "codeHash" text NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "nextSendAt" timestamp with time zone NOT NULL,
    "windowStartedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "sendCount" integer DEFAULT 1 NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "sendPending" boolean DEFAULT true NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "PassengerOtpChallenge_attempts_check" CHECK (((attempts >= 0) AND (attempts <= 5))),
    CONSTRAINT "PassengerOtpChallenge_sendCount_check" CHECK ((("sendCount" >= 1) AND ("sendCount" <= 10)))
);


--
-- Name: Rapport; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Rapport" (
    id text NOT NULL,
    type text NOT NULL,
    titre text NOT NULL,
    contenu text NOT NULL,
    periode text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: StagingTesterAccess; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StagingTesterAccess" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "invitationId" text NOT NULL,
    "grantedAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "revokedAt" timestamp(3) without time zone
);


--
-- Name: StagingTesterInvitation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StagingTesterInvitation" (
    id text NOT NULL,
    "tokenHash" text NOT NULL,
    telephone text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "expiresAt" timestamp(3) without time zone NOT NULL,
    "consumedAt" timestamp(3) without time zone,
    "revokedAt" timestamp(3) without time zone
);


--
-- Name: SupportMessage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SupportMessage" (
    id text NOT NULL,
    "ticketId" text NOT NULL,
    "senderId" text NOT NULL,
    "senderRole" text NOT NULL,
    message text NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: SupportTicket; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SupportTicket" (
    id text NOT NULL,
    "userId" text NOT NULL,
    "typeDemande" public."TypeDemande" NOT NULL,
    sujet text NOT NULL,
    message text NOT NULL,
    statut public."SupportStatus" DEFAULT 'OUVERT'::public."SupportStatus" NOT NULL,
    priorite text DEFAULT 'NORMALE'::text NOT NULL,
    "assigneA" text,
    reponse text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: TarifCourse; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TarifCourse" (
    id text NOT NULL,
    "prixBase" double precision DEFAULT 500 NOT NULL,
    "prixParKm" double precision DEFAULT 200 NOT NULL,
    "prixParMinute" double precision DEFAULT 50 NOT NULL,
    "fraisService" double precision DEFAULT 0.15 NOT NULL,
    "isActif" boolean DEFAULT true NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: Ticket; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Ticket" (
    id text NOT NULL,
    "userId" text,
    compagnie public."CompagnieTransport" NOT NULL,
    "passagerNom" text NOT NULL,
    "passagerPrenom" text,
    telephone text NOT NULL,
    email text,
    depart text NOT NULL,
    destination text NOT NULL,
    "gareDepart" text,
    "gareArrivee" text,
    "dateDepart" timestamp(3) without time zone NOT NULL,
    "heureDepart" text NOT NULL,
    "numeroBus" text,
    siege text,
    classe public."ClasseTicket" DEFAULT 'STANDARD'::public."ClasseTicket" NOT NULL,
    prix double precision NOT NULL,
    "methodePaiement" public."MoyenPaiement",
    "referencePaiement" text,
    "qrCode" text NOT NULL,
    statut public."TicketStatus" DEFAULT 'RESERVE'::public."TicketStatus" NOT NULL,
    "codeValidation" text,
    "dateValidation" timestamp(3) without time zone,
    "canalVente" public."CanalVente" DEFAULT 'GUICHET'::public."CanalVente" NOT NULL,
    "vendeurId" text,
    "paiementId" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL,
    "affectationId" uuid,
    "siegeNumero" integer
);


--
-- Name: Trajet; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Trajet" (
    id text NOT NULL,
    "courseId" text,
    distance double precision NOT NULL,
    duree integer NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: Transaction; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Transaction" (
    id text NOT NULL,
    montant double precision NOT NULL,
    type public."TypeMouvement" NOT NULL,
    statut public."StatutMouvement" DEFAULT 'EN_ATTENTE'::public."StatutMouvement" NOT NULL,
    motif text,
    "conducteurId" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: Tricycle; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Tricycle" (
    id text NOT NULL,
    immatriculation text NOT NULL,
    "conducteurId" text,
    modele text DEFAULT 'TVS King'::text NOT NULL,
    annee integer,
    batterie integer DEFAULT 100 NOT NULL,
    vitesse integer DEFAULT 0 NOT NULL,
    latitude double precision DEFAULT 5.345 NOT NULL,
    longitude double precision DEFAULT '-4.024'::numeric NOT NULL,
    status public."TricycleStatus" DEFAULT 'HORS_LIGNE'::public."TricycleStatus" NOT NULL,
    "coursesAujourdhui" integer DEFAULT 0 NOT NULL,
    "distanceParcourue" double precision DEFAULT 0 NOT NULL,
    "derniereActivite" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: User; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."User" (
    id text NOT NULL,
    nom text NOT NULL,
    prenom text,
    email text,
    telephone text NOT NULL,
    password text,
    role public."UserRole" DEFAULT 'USER'::public."UserRole" NOT NULL,
    photo text,
    "moyenPaiement" public."MoyenPaiement",
    "isVerified" boolean DEFAULT false NOT NULL,
    "isBlocked" boolean DEFAULT false NOT NULL,
    "deviceToken" text,
    "otpCode" text,
    "otpExpiry" timestamp(3) without time zone,
    "refreshToken" text,
    "createdAt" timestamp(3) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updatedAt" timestamp(3) without time zone NOT NULL
);


--
-- Name: cities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    region text
);


--
-- Name: companies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.companies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    gare_name text,
    gare_address text,
    color text,
    telephone text,
    couleur text,
    description text,
    logo text,
    logo_url text,
    bus_image_url text,
    balance double precision DEFAULT 0,
    is_active boolean DEFAULT false NOT NULL,
    is_verified boolean DEFAULT false NOT NULL
);


--
-- Name: departs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.departs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid,
    ville text NOT NULL,
    gare_name text,
    actif boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: destinations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.destinations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid,
    ville text NOT NULL,
    prix integer,
    duree text,
    gare_id uuid,
    gare_arrivee_id uuid,
    gare_depart_id uuid,
    ville_depart text,
    quota integer DEFAULT 50,
    billets_vendus integer DEFAULT 0,
    publie boolean DEFAULT false NOT NULL,
    gestion_messay_pro boolean DEFAULT false NOT NULL
);


--
-- Name: gare_clotures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gare_clotures (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gare_id uuid NOT NULL,
    date_caisse date NOT NULL,
    submitted_by uuid NOT NULL,
    montant_especes_declare_fcfa bigint NOT NULL,
    montant_especes_attendu_fcfa bigint,
    ecart_fcfa bigint,
    notes text,
    statut text DEFAULT 'soumise'::text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gare_clotures_montant_especes_declare_fcfa_check CHECK ((montant_especes_declare_fcfa >= 0)),
    CONSTRAINT gare_clotures_statut_check CHECK ((statut = ANY (ARRAY['soumise'::text, 'validee'::text, 'rejetee'::text])))
);


--
-- Name: gare_responsables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gare_responsables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gare_id uuid NOT NULL,
    auth_user_id uuid,
    nom text NOT NULL,
    fonction text NOT NULL,
    telephone text,
    email text,
    actif boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT gare_responsables_fonction_check CHECK ((fonction = ANY (ARRAY['ADJOINT'::text, 'BILLETTERIE'::text, 'EMBARQUEMENT'::text, 'EXPLOITATION'::text, 'CAISSE'::text]))),
    CONSTRAINT gare_responsables_nom_check CHECK ((length(TRIM(BOTH FROM nom)) >= 3))
);


--
-- Name: gares; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gares (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid,
    nom text NOT NULL,
    ville text NOT NULL,
    adresse text,
    telephone text,
    latitude double precision,
    longitude double precision,
    created_at timestamp with time zone DEFAULT now(),
    chef_nom text,
    chef_tel text
);


--
-- Name: horaires; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.horaires (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    destination_id uuid,
    heure_depart time without time zone NOT NULL
);


--
-- Name: messay_auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_auth_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id text NOT NULL,
    refresh_token_hash text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT messay_auth_sessions_expiry_check CHECK ((expires_at > created_at)),
    CONSTRAINT messay_auth_sessions_revocation_check CHECK (((revoked_at IS NULL) OR (revoked_at >= created_at)))
);


--
-- Name: messay_bus_affectations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_bus_affectations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    destination_id uuid NOT NULL,
    horaire_id uuid NOT NULL,
    date_depart date NOT NULL,
    bus_id uuid NOT NULL,
    numero_bus_snapshot text NOT NULL,
    immatriculation_snapshot text NOT NULL,
    capacite_snapshot integer NOT NULL,
    statut text DEFAULT 'PROGRAMME'::text NOT NULL,
    cree_par uuid NOT NULL,
    cree_le timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_bus_affectations_capacite_snapshot_check CHECK (((capacite_snapshot >= 1) AND (capacite_snapshot <= 120))),
    CONSTRAINT messay_bus_affectations_statut_check CHECK ((statut = ANY (ARRAY['PROGRAMME'::text, 'REMPLACE'::text, 'ANNULE'::text])))
);


--
-- Name: messay_bus_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_bus_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    bus_id uuid,
    affectation_id uuid,
    action text NOT NULL,
    auteur_id uuid NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    cree_le timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: messay_bus_sieges_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_bus_sieges_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    affectation_id uuid NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    siege_numero integer NOT NULL,
    actor_user_id uuid NOT NULL,
    request_id uuid NOT NULL,
    statut text DEFAULT 'EN_ATTENTE'::text NOT NULL,
    expire_le timestamp with time zone NOT NULL,
    cree_le timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    maj_le timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT messay_bus_sieges_reservations_siege_numero_check CHECK (((siege_numero >= 1) AND (siege_numero <= 120))),
    CONSTRAINT messay_bus_sieges_reservations_statut_check CHECK ((statut = ANY (ARRAY['EN_ATTENTE'::text, 'CONFIRMEE'::text, 'ANNULEE'::text, 'EXPIREE'::text])))
);


--
-- Name: messay_bus_vehicules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_bus_vehicules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    numero_interne text NOT NULL,
    immatriculation text NOT NULL,
    immatriculation_cle text GENERATED ALWAYS AS (regexp_replace(upper(immatriculation), '[[:space:]-]+'::text, ''::text, 'g'::text)) STORED,
    capacite integer NOT NULL,
    marque text,
    modele text,
    statut text DEFAULT 'DISPONIBLE'::text NOT NULL,
    cree_par uuid NOT NULL,
    cree_le timestamp with time zone DEFAULT now() NOT NULL,
    modifie_le timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_bus_vehicules_capacite_check CHECK (((capacite >= 1) AND (capacite <= 120))),
    CONSTRAINT messay_bus_vehicules_immatriculation_check CHECK (((length(TRIM(BOTH FROM immatriculation)) >= 3) AND (length(TRIM(BOTH FROM immatriculation)) <= 32))),
    CONSTRAINT messay_bus_vehicules_numero_interne_check CHECK (((length(TRIM(BOTH FROM numero_interne)) >= 1) AND (length(TRIM(BOTH FROM numero_interne)) <= 40))),
    CONSTRAINT messay_bus_vehicules_statut_check CHECK ((statut = ANY (ARRAY['DISPONIBLE'::text, 'MAINTENANCE'::text, 'HORS_SERVICE'::text])))
);


--
-- Name: messay_chauffeurs_interurbains; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_chauffeurs_interurbains (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    nom character varying(160) NOT NULL,
    prenom character varying(160),
    telephone character varying(25),
    numero_permis character varying(80) NOT NULL,
    categorie_permis character varying(24),
    date_expiration_permis date,
    statut character varying(16) DEFAULT 'ACTIF'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_chauffeurs_interurbains_nom_check CHECK ((length(btrim((nom)::text)) >= 2)),
    CONSTRAINT messay_chauffeurs_interurbains_numero_permis_check CHECK ((length(btrim((numero_permis)::text)) >= 3)),
    CONSTRAINT messay_chauffeurs_interurbains_statut_check CHECK (((statut)::text = ANY (ARRAY[('ACTIF'::character varying)::text, ('INACTIF'::character varying)::text])))
);


--
-- Name: TABLE messay_chauffeurs_interurbains; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.messay_chauffeurs_interurbains IS 'Registre séparé des chauffeurs de bus interurbains, consulté seulement via le backend MESSAY vérifiant company_id.';


--
-- Name: messay_company_access; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_company_access (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    auth_user_id uuid NOT NULL,
    role text DEFAULT 'DIRECTION'::text NOT NULL,
    actif boolean DEFAULT true NOT NULL,
    granted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_company_access_role_check CHECK ((role = 'DIRECTION'::text))
);


--
-- Name: messay_gare_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    operation text NOT NULL,
    target_type text NOT NULL,
    target_id uuid,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: messay_gare_invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    nom text NOT NULL,
    email text NOT NULL,
    role text NOT NULL,
    statut text DEFAULT 'en_attente'::text NOT NULL,
    invited_by uuid NOT NULL,
    accepted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '01:00:00'::interval) NOT NULL,
    invited_auth_user_id uuid,
    accepted_at timestamp with time zone,
    telephone text,
    CONSTRAINT messay_gare_invitations_email_check CHECK ((length(TRIM(BOTH FROM email)) >= 5)),
    CONSTRAINT messay_gare_invitations_nom_check CHECK ((length(TRIM(BOTH FROM nom)) >= 3)),
    CONSTRAINT messay_gare_invitations_role_check CHECK ((role = ANY (ARRAY['CHEF_GARE'::text, 'AGENT_BILLETTERIE'::text, 'AGENT_CAISSE'::text, 'AGENT_EMBARQUEMENT'::text, 'AGENT_EXPLOITATION'::text]))),
    CONSTRAINT messay_gare_invitations_statut_check CHECK ((statut = ANY (ARRAY['en_attente'::text, 'acceptee'::text, 'expiree'::text, 'revoquee'::text])))
);


--
-- Name: messay_gare_planning_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_planning_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    auth_user_id uuid NOT NULL,
    operation text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    cree_le timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: messay_gare_planning_delegations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_planning_delegations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    auth_user_id uuid NOT NULL,
    autorise boolean DEFAULT false NOT NULL,
    attribue_par uuid NOT NULL,
    modifie_le timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: messay_gare_planning_demandes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_planning_demandes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    type text NOT NULL,
    statut text DEFAULT 'EN_ATTENTE'::text NOT NULL,
    destination_id uuid,
    gare_arrivee_id uuid,
    horaire_id uuid,
    prix_fcfa integer,
    duree text,
    horaires text[] DEFAULT '{}'::text[] NOT NULL,
    nouvel_horaire text,
    motif text,
    demande_par uuid NOT NULL,
    cree_le timestamp with time zone DEFAULT now() NOT NULL,
    decide_par uuid,
    decide_le timestamp with time zone,
    motif_decision text,
    ligne_creee_id uuid,
    CONSTRAINT messay_gare_planning_demandes_prix_fcfa_check CHECK (((prix_fcfa IS NULL) OR ((prix_fcfa >= 100) AND (prix_fcfa <= 1000000)))),
    CONSTRAINT messay_gare_planning_demandes_statut_check CHECK ((statut = ANY (ARRAY['SOUMIS_CHEF'::text, 'EN_ATTENTE'::text, 'APPROUVEE'::text, 'REFUSEE'::text]))),
    CONSTRAINT messay_gare_planning_demandes_type_check CHECK ((type = ANY (ARRAY['CREATION_LIGNE'::text, 'CHANGEMENT_TARIF'::text, 'MODIFICATION_HORAIRE'::text]))),
    CONSTRAINT messay_planning_demandes_forme CHECK ((((type = 'CREATION_LIGNE'::text) AND (destination_id IS NULL) AND (gare_arrivee_id IS NOT NULL) AND (prix_fcfa IS NOT NULL) AND (duree IS NOT NULL) AND ((cardinality(horaires) >= 1) AND (cardinality(horaires) <= 40))) OR ((type = 'CHANGEMENT_TARIF'::text) AND (destination_id IS NOT NULL) AND (prix_fcfa IS NOT NULL)) OR ((type = 'MODIFICATION_HORAIRE'::text) AND (destination_id IS NOT NULL) AND (horaire_id IS NOT NULL) AND (nouvel_horaire IS NOT NULL) AND (length(COALESCE(motif, ''::text)) >= 8))))
);


--
-- Name: messay_gare_rapports_hierarchie; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_rapports_hierarchie (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    auteur_id uuid NOT NULL,
    type text NOT NULL,
    date_rapport date NOT NULL,
    especes_declarees_fcfa bigint NOT NULL,
    observation text,
    statut text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    review_motif text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    billets_declares integer DEFAULT 0 NOT NULL,
    CONSTRAINT messay_gare_rapports_hierarchie_billets_declares_check CHECK ((billets_declares >= 0)),
    CONSTRAINT messay_gare_rapports_hierarchie_especes_declarees_fcfa_check CHECK ((especes_declarees_fcfa >= 0)),
    CONSTRAINT messay_gare_rapports_hierarchie_statut_check CHECK ((statut = ANY (ARRAY['SOUMIS_CHEF'::text, 'RETOURNE_AGENT'::text, 'VALIDE_CHEF'::text, 'SOUMIS_DIRECTION'::text, 'RETOURNE_CHEF'::text, 'VALIDE_DIRECTION'::text]))),
    CONSTRAINT messay_gare_rapports_hierarchie_type_check CHECK ((type = ANY (ARRAY['AGENT'::text, 'CHEF_GARE'::text])))
);


--
-- Name: messay_gare_staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_staff (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    auth_user_id uuid NOT NULL,
    role text NOT NULL,
    actif boolean DEFAULT true NOT NULL,
    assigned_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_gare_staff_role_check CHECK ((role = ANY (ARRAY['CHEF_GARE'::text, 'AGENT_BILLETTERIE'::text, 'AGENT_CAISSE'::text, 'AGENT_EMBARQUEMENT'::text, 'AGENT_EXPLOITATION'::text])))
);


--
-- Name: messay_gare_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_gare_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    source_system text NOT NULL,
    source_event_id text NOT NULL,
    reference_billet text,
    type_mouvement text NOT NULL,
    canal text NOT NULL,
    mode_paiement text NOT NULL,
    agent_auth_user_id uuid,
    original_transaction_id uuid,
    montant_brut_fcfa bigint NOT NULL,
    commission_messay_fcfa bigint NOT NULL,
    part_compagnie_fcfa bigint NOT NULL,
    frais_prestataire_fcfa bigint DEFAULT 0 NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_gare_transactions_canal_check CHECK ((canal = ANY (ARRAY['MOBILE'::text, 'GUICHET'::text]))),
    CONSTRAINT messay_gare_transactions_commission_messay_fcfa_check CHECK ((commission_messay_fcfa >= 0)),
    CONSTRAINT messay_gare_transactions_frais_prestataire_fcfa_check CHECK ((frais_prestataire_fcfa >= 0)),
    CONSTRAINT messay_gare_transactions_montant_brut_fcfa_check CHECK ((montant_brut_fcfa > 0)),
    CONSTRAINT messay_gare_transactions_part_compagnie_fcfa_check CHECK ((part_compagnie_fcfa >= 0)),
    CONSTRAINT messay_gare_transactions_source_event_id_check CHECK ((length(TRIM(BOTH FROM source_event_id)) >= 3)),
    CONSTRAINT messay_gare_transactions_source_system_check CHECK ((length(TRIM(BOTH FROM source_system)) >= 2)),
    CONSTRAINT messay_gare_transactions_type_mouvement_check CHECK ((type_mouvement = ANY (ARRAY['VENTE'::text, 'REMBOURSEMENT'::text]))),
    CONSTRAINT messay_gare_tx_channel_agent CHECK ((((canal = 'MOBILE'::text) AND (agent_auth_user_id IS NULL)) OR ((canal = 'GUICHET'::text) AND (agent_auth_user_id IS NOT NULL)))),
    CONSTRAINT messay_gare_tx_parts_valid CHECK ((montant_brut_fcfa = ((commission_messay_fcfa + part_compagnie_fcfa) + frais_prestataire_fcfa))),
    CONSTRAINT messay_gare_tx_refund_link CHECK ((((type_mouvement = 'VENTE'::text) AND (original_transaction_id IS NULL)) OR ((type_mouvement = 'REMBOURSEMENT'::text) AND (original_transaction_id IS NOT NULL))))
);


--
-- Name: messay_interurbain_departs_places_verifies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_departs_places_verifies (
    affectation_id uuid CONSTRAINT messay_interurbain_departs_places_verif_affectation_id_not_null NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    reference_audit text CONSTRAINT messay_interurbain_departs_places_veri_reference_audit_not_null NOT NULL,
    verifie_par uuid NOT NULL,
    verifie_le timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_interurbain_departs_places_verifie_reference_audit_check CHECK (((char_length(btrim(reference_audit)) >= 8) AND (char_length(btrim(reference_audit)) <= 300)))
);


--
-- Name: messay_interurbain_embarquements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_embarquements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ticket_id uuid NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    affectation_id uuid NOT NULL,
    agent_auth_user_id uuid NOT NULL,
    valide_le timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: messay_interurbain_geniuspay_webhook_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_geniuspay_webhook_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_event_id text CONSTRAINT messay_interurbain_geniuspay_webhook_provider_event_id_not_null NOT NULL,
    intent_id uuid,
    event_type text NOT NULL,
    environment text DEFAULT 'live'::text CONSTRAINT messay_interurbain_geniuspay_webhook_event_environment_not_null NOT NULL,
    raw_sha256 text NOT NULL,
    payload jsonb NOT NULL,
    received_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT messay_interurbain_geniuspay_webhook_event_received_at_not_null NOT NULL,
    processed_at timestamp with time zone,
    processing_error_code text,
    CONSTRAINT messay_interurbain_geniuspay_webhook_events_environment_check CHECK ((environment = 'live'::text)),
    CONSTRAINT messay_interurbain_geniuspay_webhook_events_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT messay_interurbain_geniuspay_webhook_events_raw_sha256_check CHECK ((raw_sha256 ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: messay_interurbain_payment_intents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_payment_intents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    affectation_id uuid NOT NULL,
    hold_id uuid NOT NULL,
    actor_user_id uuid NOT NULL,
    request_id uuid NOT NULL,
    amount_xof bigint NOT NULL,
    currency text DEFAULT 'XOF'::text NOT NULL,
    provider text DEFAULT 'GENIUSPAY'::text NOT NULL,
    environment text DEFAULT 'live'::text NOT NULL,
    hold_expires_at timestamp with time zone NOT NULL,
    checkout_state text DEFAULT 'NEW'::text NOT NULL,
    financial_status text DEFAULT 'PENDING'::text NOT NULL,
    issuance_status text DEFAULT 'NOT_ISSUED'::text NOT NULL,
    provider_reference text,
    provider_transaction_id text,
    ticket_id text,
    paid_at timestamp with time zone,
    issued_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    checkout_url text,
    passenger_name text,
    passenger_phone text,
    review_reason text,
    CONSTRAINT messay_interurbain_intent_issuance_consistency CHECK (((issuance_status <> 'ISSUED'::text) OR ((ticket_id IS NOT NULL) AND (issued_at IS NOT NULL) AND (financial_status = 'SUCCEEDED'::text)))),
    CONSTRAINT messay_interurbain_intent_paid_consistency CHECK (((financial_status <> 'SUCCEEDED'::text) OR (paid_at IS NOT NULL))),
    CONSTRAINT messay_interurbain_payment_intents_amount_xof_check CHECK (((amount_xof >= 200) AND (amount_xof <= 2500000))),
    CONSTRAINT messay_interurbain_payment_intents_checkout_state_check CHECK ((checkout_state = ANY (ARRAY['NEW'::text, 'CLAIMED'::text, 'READY'::text, 'RECONCILE'::text, 'FAILED'::text]))),
    CONSTRAINT messay_interurbain_payment_intents_currency_check CHECK ((currency = 'XOF'::text)),
    CONSTRAINT messay_interurbain_payment_intents_environment_check CHECK ((environment = 'live'::text)),
    CONSTRAINT messay_interurbain_payment_intents_financial_status_check CHECK ((financial_status = ANY (ARRAY['PENDING'::text, 'SUCCEEDED'::text, 'FAILED'::text, 'REVIEW'::text, 'REFUNDED'::text]))),
    CONSTRAINT messay_interurbain_payment_intents_issuance_status_check CHECK ((issuance_status = ANY (ARRAY['NOT_ISSUED'::text, 'ISSUED'::text, 'RECONCILE'::text]))),
    CONSTRAINT messay_interurbain_payment_intents_provider_check CHECK ((provider = 'GENIUSPAY'::text))
);


--
-- Name: messay_interurbain_reconciliation_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_reconciliation_jobs (
    intent_id uuid NOT NULL,
    state text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    lease_token uuid,
    leased_until timestamp with time zone,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_interurbain_reconciliation_jobs_attempts_check CHECK (((attempts >= 0) AND (attempts <= 1000))),
    CONSTRAINT messay_interurbain_reconciliation_jobs_state_check CHECK ((state = ANY (ARRAY['PENDING'::text, 'RETRY'::text, 'LEASED'::text, 'DONE'::text, 'REVIEW'::text]))),
    CONSTRAINT messay_reconciliation_lease_consistency CHECK ((((state = 'LEASED'::text) AND (lease_token IS NOT NULL) AND (leased_until IS NOT NULL)) OR ((state <> 'LEASED'::text) AND (lease_token IS NULL) AND (leased_until IS NULL))))
);


--
-- Name: messay_interurbain_reference_recovery_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_reference_recovery_jobs (
    intent_id uuid NOT NULL,
    state text DEFAULT 'PENDING'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    lease_token uuid,
    leased_until timestamp with time zone,
    next_attempt_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT messay_interurbain_reference_recovery__next_attempt_at_not_null NOT NULL,
    last_reason text,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT messay_ref_recovery_attempts_check CHECK (((attempts >= 0) AND (attempts <= 1000))),
    CONSTRAINT messay_ref_recovery_lease_check CHECK ((((state = 'LEASED'::text) AND (lease_token IS NOT NULL) AND (leased_until IS NOT NULL)) OR ((state <> 'LEASED'::text) AND (lease_token IS NULL) AND (leased_until IS NULL)))),
    CONSTRAINT messay_ref_recovery_state_check CHECK ((state = ANY (ARRAY['PENDING'::text, 'LEASED'::text, 'RETRY'::text, 'REVIEW'::text, 'DONE'::text])))
);


--
-- Name: messay_interurbain_sieges_attribues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_interurbain_sieges_attribues (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ticket_id uuid,
    legacy_ticket_id text,
    affectation_id uuid NOT NULL,
    company_id uuid NOT NULL,
    gare_id uuid NOT NULL,
    siege_numero integer NOT NULL,
    attribue_par uuid,
    attribue_le timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_attribution_origine_coherente CHECK ((((ticket_id IS NOT NULL) AND (legacy_ticket_id IS NULL) AND (attribue_par IS NOT NULL)) OR ((ticket_id IS NULL) AND (legacy_ticket_id IS NOT NULL) AND ((char_length(btrim(legacy_ticket_id)) >= 1) AND (char_length(btrim(legacy_ticket_id)) <= 160))))),
    CONSTRAINT messay_interurbain_sieges_attribues_siege_numero_check CHECK (((siege_numero >= 1) AND (siege_numero <= 120)))
);


--
-- Name: messay_push_devices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_push_devices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id text NOT NULL,
    expo_push_token text NOT NULL,
    platform text NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid,
    CONSTRAINT messay_push_devices_platform_check CHECK ((platform = ANY (ARRAY['android'::text, 'ios'::text])))
);


--
-- Name: messay_rapport_inclusions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.messay_rapport_inclusions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    chef_report_id uuid NOT NULL,
    agent_report_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT messay_rapport_inclusions_check CHECK ((chef_report_id <> agent_report_id))
);


--
-- Name: messay_rapports_ventes_gares; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.messay_rapports_ventes_gares WITH (security_invoker='true') AS
 SELECT company_id,
    gare_id,
    ((occurred_at AT TIME ZONE 'Africa/Abidjan'::text))::date AS date_vente,
    count(*) FILTER (WHERE (type_mouvement = 'VENTE'::text)) AS nombre_ventes,
    count(*) FILTER (WHERE (type_mouvement = 'REMBOURSEMENT'::text)) AS nombre_remboursements,
    (COALESCE(sum(
        CASE
            WHEN (type_mouvement = 'VENTE'::text) THEN montant_brut_fcfa
            ELSE (- montant_brut_fcfa)
        END), (0)::numeric))::bigint AS ventes_nettes_fcfa,
    (COALESCE(sum(
        CASE
            WHEN (type_mouvement = 'VENTE'::text) THEN commission_messay_fcfa
            ELSE (- commission_messay_fcfa)
        END), (0)::numeric))::bigint AS commissions_nettes_fcfa,
    (COALESCE(sum(
        CASE
            WHEN (type_mouvement = 'VENTE'::text) THEN part_compagnie_fcfa
            ELSE (- part_compagnie_fcfa)
        END), (0)::numeric))::bigint AS part_compagnie_nette_fcfa
   FROM public.messay_gare_transactions t
  GROUP BY company_id, gare_id, (((occurred_at AT TIME ZONE 'Africa/Abidjan'::text))::date);


--
-- Name: reservation_timeline; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservation_timeline (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reservation_id uuid NOT NULL,
    status text NOT NULL,
    actor text NOT NULL,
    note text,
    location text,
    created_at timestamp with time zone DEFAULT now(),
    CONSTRAINT reservation_timeline_status_check CHECK ((status = ANY (ARRAY['CREE'::text, 'PAYE'::text, 'VALIDE'::text, 'EMBARQUE'::text, 'EN_COURS'::text, 'ARRIVE'::text, 'ANNULE'::text])))
);


--
-- Name: reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text,
    company_id uuid NOT NULL,
    destination_id uuid,
    gare_depart_id uuid NOT NULL,
    gare_arrivee_id uuid,
    passenger_name text NOT NULL,
    passenger_phone text NOT NULL,
    passenger_email text,
    passenger_photo text,
    date date DEFAULT CURRENT_DATE NOT NULL,
    heure time without time zone DEFAULT '07:00:00'::time without time zone NOT NULL,
    destination_label text,
    prix integer DEFAULT 5000 NOT NULL,
    seat text DEFAULT 'A1'::text NOT NULL,
    payment_method text DEFAULT 'WAVE'::text,
    payment_status text DEFAULT 'PAYE'::text,
    payment_ref text,
    status text DEFAULT 'PAYE'::text,
    chauffeur_id text,
    chauffeur_name text,
    bus text,
    qr_code text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    user_id text,
    CONSTRAINT reservations_payment_method_check CHECK ((payment_method = ANY (ARRAY['WAVE'::text, 'OM'::text, 'MOMO'::text, 'CASH'::text]))),
    CONSTRAINT reservations_payment_status_check CHECK ((payment_status = ANY (ARRAY['PAYE'::text, 'EN_ATTENTE'::text, 'ECHOUE'::text]))),
    CONSTRAINT reservations_status_check CHECK ((status = ANY (ARRAY['PAYE'::text, 'VALIDE'::text, 'EMBARQUE'::text, 'EN_COURS'::text, 'ARRIVE'::text, 'ANNULE'::text])))
);


--
-- Name: reservations_dashboard; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.reservations_dashboard AS
 SELECT r.id,
    r.code,
    r.company_id,
    r.destination_id,
    r.gare_depart_id,
    r.gare_arrivee_id,
    r.passenger_name,
    r.passenger_phone,
    r.passenger_email,
    r.passenger_photo,
    r.date,
    r.heure,
    r.destination_label,
    r.prix,
    r.seat,
    r.payment_method,
    r.payment_status,
    r.payment_ref,
    r.status,
    r.chauffeur_id,
    r.chauffeur_name,
    r.bus,
    r.qr_code,
    r.created_at,
    r.updated_at,
    gd.nom AS gare_depart_nom,
    gd.ville AS gare_depart_ville,
    ga.nom AS gare_arrivee_nom,
    ga.ville AS gare_arrivee_ville,
    c.name AS company_name
   FROM (((public.reservations r
     LEFT JOIN public.gares gd ON ((gd.id = r.gare_depart_id)))
     LEFT JOIN public.gares ga ON ((ga.id = r.gare_arrivee_id)))
     LEFT JOIN public.companies c ON ((c.id = r.company_id)));


--
-- Name: routes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.routes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid,
    from_city_id uuid,
    to_city_id uuid,
    departure_time time without time zone,
    arrival_time time without time zone,
    price integer,
    bus_type text,
    seats_total integer DEFAULT 50,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tickets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    route_id uuid,
    company_id uuid,
    passenger_name text,
    passenger_phone text,
    seat_number text,
    travel_date date,
    qr_code text,
    status text DEFAULT 'valid'::text,
    price_paid integer,
    created_at timestamp without time zone DEFAULT now(),
    affectation_id uuid,
    hold_id uuid,
    intent_id uuid,
    CONSTRAINT messay_fin_ticket_links_required_check CHECK (((intent_id IS NULL) OR ((hold_id IS NOT NULL) AND (affectation_id IS NOT NULL) AND (company_id IS NOT NULL))))
);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: auth; Owner: -
--

ALTER TABLE ONLY auth.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: billets_test billets_test_hold_id_key; Type: CONSTRAINT; Schema: messay_demo; Owner: -
--

ALTER TABLE ONLY messay_demo.billets_test
    ADD CONSTRAINT billets_test_hold_id_key UNIQUE (hold_id);


--
-- Name: billets_test billets_test_pkey; Type: CONSTRAINT; Schema: messay_demo; Owner: -
--

ALTER TABLE ONLY messay_demo.billets_test
    ADD CONSTRAINT billets_test_pkey PRIMARY KEY (id);


--
-- Name: billets_test billets_test_qr_code_key; Type: CONSTRAINT; Schema: messay_demo; Owner: -
--

ALTER TABLE ONLY messay_demo.billets_test
    ADD CONSTRAINT billets_test_qr_code_key UNIQUE (qr_code);


--
-- Name: tarifs_reserves tarifs_reserves_pkey; Type: CONSTRAINT; Schema: messay_demo; Owner: -
--

ALTER TABLE ONLY messay_demo.tarifs_reserves
    ADD CONSTRAINT tarifs_reserves_pkey PRIMARY KEY (hold_id);


--
-- Name: AccountDeletionRequest AccountDeletionRequest_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AccountDeletionRequest"
    ADD CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY (id);


--
-- Name: BilletEvent BilletEvent_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvent"
    ADD CONSTRAINT "BilletEvent_pkey" PRIMARY KEY (id);


--
-- Name: Camion Camion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Camion"
    ADD CONSTRAINT "Camion_pkey" PRIMARY KEY (id);


--
-- Name: Chauffeur Chauffeur_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Chauffeur"
    ADD CONSTRAINT "Chauffeur_pkey" PRIMARY KEY (id);


--
-- Name: CommandeBTP CommandeBTP_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CommandeBTP"
    ADD CONSTRAINT "CommandeBTP_pkey" PRIMARY KEY (id);


--
-- Name: Conducteur Conducteur_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Conducteur"
    ADD CONSTRAINT "Conducteur_pkey" PRIMARY KEY (id);


--
-- Name: Configuration Configuration_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Configuration"
    ADD CONSTRAINT "Configuration_pkey" PRIMARY KEY (id);


--
-- Name: Course Course_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Course"
    ADD CONSTRAINT "Course_pkey" PRIMARY KEY (id);


--
-- Name: Event Event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Event"
    ADD CONSTRAINT "Event_pkey" PRIMARY KEY (id);


--
-- Name: LegalAcceptance LegalAcceptance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LegalAcceptance"
    ADD CONSTRAINT "LegalAcceptance_pkey" PRIMARY KEY (id);


--
-- Name: LegalDocument LegalDocument_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LegalDocument"
    ADD CONSTRAINT "LegalDocument_pkey" PRIMARY KEY (id);


--
-- Name: Notification Notification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Notification"
    ADD CONSTRAINT "Notification_pkey" PRIMARY KEY (id);


--
-- Name: Paiement Paiement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Paiement"
    ADD CONSTRAINT "Paiement_pkey" PRIMARY KEY (id);


--
-- Name: PassengerOtpChallenge PassengerOtpChallenge_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PassengerOtpChallenge"
    ADD CONSTRAINT "PassengerOtpChallenge_pkey" PRIMARY KEY (telephone);


--
-- Name: Rapport Rapport_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Rapport"
    ADD CONSTRAINT "Rapport_pkey" PRIMARY KEY (id);


--
-- Name: StagingTesterAccess StagingTesterAccess_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StagingTesterAccess"
    ADD CONSTRAINT "StagingTesterAccess_pkey" PRIMARY KEY (id);


--
-- Name: StagingTesterInvitation StagingTesterInvitation_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StagingTesterInvitation"
    ADD CONSTRAINT "StagingTesterInvitation_pkey" PRIMARY KEY (id);


--
-- Name: SupportMessage SupportMessage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SupportMessage"
    ADD CONSTRAINT "SupportMessage_pkey" PRIMARY KEY (id);


--
-- Name: SupportTicket SupportTicket_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SupportTicket"
    ADD CONSTRAINT "SupportTicket_pkey" PRIMARY KEY (id);


--
-- Name: TarifCourse TarifCourse_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TarifCourse"
    ADD CONSTRAINT "TarifCourse_pkey" PRIMARY KEY (id);


--
-- Name: Ticket Ticket_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Ticket"
    ADD CONSTRAINT "Ticket_pkey" PRIMARY KEY (id);


--
-- Name: Trajet Trajet_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Trajet"
    ADD CONSTRAINT "Trajet_pkey" PRIMARY KEY (id);


--
-- Name: Transaction Transaction_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Transaction"
    ADD CONSTRAINT "Transaction_pkey" PRIMARY KEY (id);


--
-- Name: Tricycle Tricycle_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tricycle"
    ADD CONSTRAINT "Tricycle_pkey" PRIMARY KEY (id);


--
-- Name: User User_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."User"
    ADD CONSTRAINT "User_pkey" PRIMARY KEY (id);


--
-- Name: cities cities_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cities
    ADD CONSTRAINT cities_name_key UNIQUE (name);


--
-- Name: cities cities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cities
    ADD CONSTRAINT cities_pkey PRIMARY KEY (id);


--
-- Name: companies companies_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_name_key UNIQUE (name);


--
-- Name: companies companies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.companies
    ADD CONSTRAINT companies_pkey PRIMARY KEY (id);


--
-- Name: departs departs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departs
    ADD CONSTRAINT departs_pkey PRIMARY KEY (id);


--
-- Name: destinations destinations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT destinations_pkey PRIMARY KEY (id);


--
-- Name: gare_clotures gare_clotures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_clotures
    ADD CONSTRAINT gare_clotures_pkey PRIMARY KEY (id);


--
-- Name: gare_responsables gare_responsables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_responsables
    ADD CONSTRAINT gare_responsables_pkey PRIMARY KEY (id);


--
-- Name: gares gares_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gares
    ADD CONSTRAINT gares_pkey PRIMARY KEY (id);


--
-- Name: horaires horaires_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horaires
    ADD CONSTRAINT horaires_pkey PRIMARY KEY (id);


--
-- Name: messay_auth_sessions messay_auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_auth_sessions
    ADD CONSTRAINT messay_auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: messay_bus_affectations messay_bus_affectations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_bus_affectations_pkey PRIMARY KEY (id);


--
-- Name: messay_bus_audit messay_bus_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_audit
    ADD CONSTRAINT messay_bus_audit_pkey PRIMARY KEY (id);


--
-- Name: messay_bus_sieges_reservations messay_bus_sieges_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_sieges_reservations
    ADD CONSTRAINT messay_bus_sieges_reservations_pkey PRIMARY KEY (id);


--
-- Name: messay_bus_vehicules messay_bus_vehicules_company_id_immatriculation_cle_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_vehicules
    ADD CONSTRAINT messay_bus_vehicules_company_id_immatriculation_cle_key UNIQUE (company_id, immatriculation_cle);


--
-- Name: messay_bus_vehicules messay_bus_vehicules_company_id_numero_interne_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_vehicules
    ADD CONSTRAINT messay_bus_vehicules_company_id_numero_interne_key UNIQUE (company_id, numero_interne);


--
-- Name: messay_bus_vehicules messay_bus_vehicules_id_company_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_vehicules
    ADD CONSTRAINT messay_bus_vehicules_id_company_id_key UNIQUE (id, company_id);


--
-- Name: messay_bus_vehicules messay_bus_vehicules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_vehicules
    ADD CONSTRAINT messay_bus_vehicules_pkey PRIMARY KEY (id);


--
-- Name: messay_bus_affectations messay_c_affectations_id_company_gare_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_c_affectations_id_company_gare_uk UNIQUE (id, company_id, gare_id);


--
-- Name: destinations messay_c_destinations_id_company_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT messay_c_destinations_id_company_uk UNIQUE (id, company_id);


--
-- Name: gares messay_c_gares_id_company_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gares
    ADD CONSTRAINT messay_c_gares_id_company_uk UNIQUE (id, company_id);


--
-- Name: horaires messay_c_horaires_id_destination_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horaires
    ADD CONSTRAINT messay_c_horaires_id_destination_uk UNIQUE (id, destination_id);


--
-- Name: messay_chauffeurs_interurbains messay_chauffeurs_interurbains_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_chauffeurs_interurbains
    ADD CONSTRAINT messay_chauffeurs_interurbains_pkey PRIMARY KEY (id);


--
-- Name: messay_chauffeurs_interurbains messay_chauffeurs_unique_permis_company; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_chauffeurs_interurbains
    ADD CONSTRAINT messay_chauffeurs_unique_permis_company UNIQUE (company_id, numero_permis);


--
-- Name: messay_company_access messay_company_access_company_id_auth_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_company_access
    ADD CONSTRAINT messay_company_access_company_id_auth_user_id_key UNIQUE (company_id, auth_user_id);


--
-- Name: messay_company_access messay_company_access_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_company_access
    ADD CONSTRAINT messay_company_access_pkey PRIMARY KEY (id);


--
-- Name: messay_bus_affectations messay_fin_affectation_company_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_fin_affectation_company_uk UNIQUE (id, company_id);


--
-- Name: messay_bus_sieges_reservations messay_fin_hold_company_affectation_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_sieges_reservations
    ADD CONSTRAINT messay_fin_hold_company_affectation_uk UNIQUE (id, company_id, affectation_id);


--
-- Name: messay_interurbain_payment_intents messay_fin_intent_ticket_relation_uk; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_fin_intent_ticket_relation_uk UNIQUE (id, hold_id, affectation_id, company_id);


--
-- Name: messay_gare_audit messay_gare_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_audit
    ADD CONSTRAINT messay_gare_audit_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_invitations messay_gare_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_planning_audit messay_gare_planning_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_audit
    ADD CONSTRAINT messay_gare_planning_audit_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_planning_delegations messay_gare_planning_delegati_company_id_gare_id_auth_user__key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_delegations
    ADD CONSTRAINT messay_gare_planning_delegati_company_id_gare_id_auth_user__key UNIQUE (company_id, gare_id, auth_user_id);


--
-- Name: messay_gare_planning_delegations messay_gare_planning_delegations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_delegations
    ADD CONSTRAINT messay_gare_planning_delegations_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_planning_demandes messay_gare_planning_demandes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_demandes
    ADD CONSTRAINT messay_gare_planning_demandes_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_rapports_hierarchie messay_gare_rapports_hierarchie_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_rapports_hierarchie
    ADD CONSTRAINT messay_gare_rapports_hierarchie_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_staff messay_gare_staff_gare_id_auth_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_gare_id_auth_user_id_key UNIQUE (gare_id, auth_user_id);


--
-- Name: messay_gare_staff messay_gare_staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_transactions messay_gare_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_pkey PRIMARY KEY (id);


--
-- Name: messay_gare_transactions messay_gare_transactions_source_system_source_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_source_system_source_event_id_key UNIQUE (source_system, source_event_id);


--
-- Name: messay_interurbain_departs_places_verifies messay_interurbain_departs_places_verifies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_departs_places_verifies
    ADD CONSTRAINT messay_interurbain_departs_places_verifies_pkey PRIMARY KEY (affectation_id);


--
-- Name: messay_interurbain_embarquements messay_interurbain_embarquements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_embarquements
    ADD CONSTRAINT messay_interurbain_embarquements_pkey PRIMARY KEY (id);


--
-- Name: messay_interurbain_embarquements messay_interurbain_embarquements_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_embarquements
    ADD CONSTRAINT messay_interurbain_embarquements_ticket_id_key UNIQUE (ticket_id);


--
-- Name: messay_interurbain_geniuspay_webhook_events messay_interurbain_geniuspay_webhook_even_provider_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_geniuspay_webhook_events
    ADD CONSTRAINT messay_interurbain_geniuspay_webhook_even_provider_event_id_key UNIQUE (provider_event_id);


--
-- Name: messay_interurbain_geniuspay_webhook_events messay_interurbain_geniuspay_webhook_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_geniuspay_webhook_events
    ADD CONSTRAINT messay_interurbain_geniuspay_webhook_events_pkey PRIMARY KEY (id);


--
-- Name: messay_interurbain_payment_intents messay_interurbain_intent_hold_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_intent_hold_unique UNIQUE (hold_id);


--
-- Name: messay_interurbain_payment_intents messay_interurbain_intent_request_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_intent_request_unique UNIQUE (company_id, request_id);


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_pkey PRIMARY KEY (id);


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_provider_reference_key UNIQUE (provider_reference);


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_provider_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_provider_transaction_id_key UNIQUE (provider_transaction_id);


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_ticket_id_key UNIQUE (ticket_id);


--
-- Name: messay_interurbain_reconciliation_jobs messay_interurbain_reconciliation_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_reconciliation_jobs
    ADD CONSTRAINT messay_interurbain_reconciliation_jobs_pkey PRIMARY KEY (intent_id);


--
-- Name: messay_interurbain_reference_recovery_jobs messay_interurbain_reference_recovery_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_reference_recovery_jobs
    ADD CONSTRAINT messay_interurbain_reference_recovery_jobs_pkey PRIMARY KEY (intent_id);


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_legacy_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_legacy_ticket_id_key UNIQUE (legacy_ticket_id);


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_pkey PRIMARY KEY (id);


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_ticket_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_ticket_id_key UNIQUE (ticket_id);


--
-- Name: messay_push_devices messay_push_devices_expo_push_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_push_devices
    ADD CONSTRAINT messay_push_devices_expo_push_token_key UNIQUE (expo_push_token);


--
-- Name: messay_push_devices messay_push_devices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_push_devices
    ADD CONSTRAINT messay_push_devices_pkey PRIMARY KEY (id);


--
-- Name: messay_rapport_inclusions messay_rapport_inclusions_chef_report_id_agent_report_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_rapport_inclusions
    ADD CONSTRAINT messay_rapport_inclusions_chef_report_id_agent_report_id_key UNIQUE (chef_report_id, agent_report_id);


--
-- Name: messay_rapport_inclusions messay_rapport_inclusions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_rapport_inclusions
    ADD CONSTRAINT messay_rapport_inclusions_pkey PRIMARY KEY (id);


--
-- Name: messay_interurbain_sieges_attribues messay_siege_unique_par_depart; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_siege_unique_par_depart UNIQUE (affectation_id, siege_numero);


--
-- Name: reservation_timeline reservation_timeline_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_timeline
    ADD CONSTRAINT reservation_timeline_pkey PRIMARY KEY (id);


--
-- Name: reservations reservations_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_code_key UNIQUE (code);


--
-- Name: reservations reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (id);


--
-- Name: reservations reservations_qr_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_qr_code_key UNIQUE (qr_code);


--
-- Name: routes routes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.routes
    ADD CONSTRAINT routes_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_pkey PRIMARY KEY (id);


--
-- Name: tickets tickets_qr_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_qr_code_key UNIQUE (qr_code);


--
-- Name: gares unique_gare_company_nom_ville; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gares
    ADD CONSTRAINT unique_gare_company_nom_ville UNIQUE (company_id, nom, ville);


--
-- Name: billets_test_actor_date_idx; Type: INDEX; Schema: messay_demo; Owner: -
--

CREATE INDEX billets_test_actor_date_idx ON messay_demo.billets_test USING btree (actor_user_id, cree_le DESC);


--
-- Name: AccountDeletionRequest_one_active_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "AccountDeletionRequest_one_active_user_idx" ON public."AccountDeletionRequest" USING btree ("userId") WHERE (("userId" IS NOT NULL) AND (status = ANY (ARRAY['PENDING_VERIFICATION'::text, 'BLOCKED_ACTIVE_SERVICES'::text, 'PENDING_REVIEW'::text, 'PROCESSING'::text])));


--
-- Name: AccountDeletionRequest_status_createdAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "AccountDeletionRequest_status_createdAt_idx" ON public."AccountDeletionRequest" USING btree (status, "createdAt");


--
-- Name: AccountDeletionRequest_userId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "AccountDeletionRequest_userId_idx" ON public."AccountDeletionRequest" USING btree ("userId");


--
-- Name: BilletEvent_qrCode_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "BilletEvent_qrCode_key" ON public."BilletEvent" USING btree ("qrCode");


--
-- Name: Camion_immatriculation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Camion_immatriculation_key" ON public."Camion" USING btree (immatriculation);


--
-- Name: Chauffeur_numeroPermis_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Chauffeur_numeroPermis_key" ON public."Chauffeur" USING btree ("numeroPermis");


--
-- Name: Chauffeur_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Chauffeur_userId_key" ON public."Chauffeur" USING btree ("userId");


--
-- Name: Conducteur_immatriculation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Conducteur_immatriculation_key" ON public."Conducteur" USING btree (immatriculation);


--
-- Name: Conducteur_numeroPermis_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Conducteur_numeroPermis_key" ON public."Conducteur" USING btree ("numeroPermis");


--
-- Name: Conducteur_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Conducteur_userId_key" ON public."Conducteur" USING btree ("userId");


--
-- Name: Configuration_cle_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Configuration_cle_key" ON public."Configuration" USING btree (cle);


--
-- Name: LegalAcceptance_documentId_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "LegalAcceptance_documentId_idx" ON public."LegalAcceptance" USING btree ("documentId");


--
-- Name: LegalAcceptance_userId_documentId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "LegalAcceptance_userId_documentId_key" ON public."LegalAcceptance" USING btree ("userId", "documentId");


--
-- Name: LegalDocument_documentType_version_language_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "LegalDocument_documentType_version_language_key" ON public."LegalDocument" USING btree ("documentType", version, language);


--
-- Name: Paiement_transactionId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Paiement_transactionId_key" ON public."Paiement" USING btree ("transactionId");


--
-- Name: PassengerOtpChallenge_expiresAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "PassengerOtpChallenge_expiresAt_idx" ON public."PassengerOtpChallenge" USING btree ("expiresAt");


--
-- Name: StagingTesterAccess_expiresAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "StagingTesterAccess_expiresAt_idx" ON public."StagingTesterAccess" USING btree ("expiresAt");


--
-- Name: StagingTesterAccess_invitationId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "StagingTesterAccess_invitationId_key" ON public."StagingTesterAccess" USING btree ("invitationId");


--
-- Name: StagingTesterAccess_userId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "StagingTesterAccess_userId_key" ON public."StagingTesterAccess" USING btree ("userId");


--
-- Name: StagingTesterInvitation_expiresAt_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "StagingTesterInvitation_expiresAt_idx" ON public."StagingTesterInvitation" USING btree ("expiresAt");


--
-- Name: StagingTesterInvitation_telephone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "StagingTesterInvitation_telephone_idx" ON public."StagingTesterInvitation" USING btree (telephone);


--
-- Name: StagingTesterInvitation_tokenHash_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "StagingTesterInvitation_tokenHash_key" ON public."StagingTesterInvitation" USING btree ("tokenHash");


--
-- Name: Ticket_affectationId_siegeNumero_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "Ticket_affectationId_siegeNumero_idx" ON public."Ticket" USING btree ("affectationId", "siegeNumero");


--
-- Name: Ticket_codeValidation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Ticket_codeValidation_key" ON public."Ticket" USING btree ("codeValidation");


--
-- Name: Ticket_qrCode_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Ticket_qrCode_key" ON public."Ticket" USING btree ("qrCode");


--
-- Name: Tricycle_conducteurId_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Tricycle_conducteurId_key" ON public."Tricycle" USING btree ("conducteurId");


--
-- Name: Tricycle_immatriculation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "Tricycle_immatriculation_key" ON public."Tricycle" USING btree (immatriculation);


--
-- Name: User_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_email_key" ON public."User" USING btree (email);


--
-- Name: User_telephone_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "User_telephone_key" ON public."User" USING btree (telephone);


--
-- Name: idx_dest_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dest_company ON public.destinations USING btree (company_id);


--
-- Name: idx_dest_gare_arrivee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dest_gare_arrivee ON public.destinations USING btree (gare_arrivee_id);


--
-- Name: idx_dest_gare_depart; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dest_gare_depart ON public.destinations USING btree (gare_depart_id);


--
-- Name: idx_dest_ville; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dest_ville ON public.destinations USING btree (ville);


--
-- Name: idx_gares_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gares_company ON public.gares USING btree (company_id);


--
-- Name: idx_gares_ville; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gares_ville ON public.gares USING btree (ville);


--
-- Name: idx_horaires_dest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_horaires_dest ON public.horaires USING btree (destination_id);


--
-- Name: idx_res_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_res_code ON public.reservations USING btree (code);


--
-- Name: idx_res_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_res_company ON public.reservations USING btree (company_id);


--
-- Name: idx_res_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_res_date ON public.reservations USING btree (date DESC);


--
-- Name: idx_res_gare_arrivee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_res_gare_arrivee ON public.reservations USING btree (gare_arrivee_id);


--
-- Name: idx_res_gare_depart; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_res_gare_depart ON public.reservations USING btree (gare_depart_id);


--
-- Name: idx_res_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_res_status ON public.reservations USING btree (status);


--
-- Name: idx_reservations_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservations_user_id ON public.reservations USING btree (user_id);


--
-- Name: idx_timeline_res; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_timeline_res ON public.reservation_timeline USING btree (reservation_id);


--
-- Name: messay_auth_sessions_refresh_hash_uidx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_auth_sessions_refresh_hash_uidx ON public.messay_auth_sessions USING btree (refresh_token_hash) WHERE (refresh_token_hash IS NOT NULL);


--
-- Name: messay_auth_sessions_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_auth_sessions_user_active_idx ON public.messay_auth_sessions USING btree (user_id, expires_at) WHERE (revoked_at IS NULL);


--
-- Name: messay_bus_affectations_bus_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_bus_affectations_bus_date ON public.messay_bus_affectations USING btree (company_id, bus_id, date_depart);


--
-- Name: messay_bus_affectations_gare_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_bus_affectations_gare_date ON public.messay_bus_affectations USING btree (company_id, gare_id, date_depart);


--
-- Name: messay_bus_audit_compagnie_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_bus_audit_compagnie_date ON public.messay_bus_audit USING btree (company_id, cree_le DESC);


--
-- Name: messay_bus_sieges_affectation_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_bus_sieges_affectation_idx ON public.messay_bus_sieges_reservations USING btree (affectation_id, statut, expire_le);


--
-- Name: messay_bus_sieges_request_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_bus_sieges_request_unique_idx ON public.messay_bus_sieges_reservations USING btree (company_id, request_id);


--
-- Name: messay_bus_sieges_unique_actif_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_bus_sieges_unique_actif_idx ON public.messay_bus_sieges_reservations USING btree (affectation_id, siege_numero) WHERE (statut = ANY (ARRAY['EN_ATTENTE'::text, 'CONFIRMEE'::text]));


--
-- Name: messay_bus_un_depart_programme; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_bus_un_depart_programme ON public.messay_bus_affectations USING btree (company_id, date_depart, horaire_id) WHERE (statut = 'PROGRAMME'::text);


--
-- Name: messay_chauffeurs_company_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_chauffeurs_company_idx ON public.messay_chauffeurs_interurbains USING btree (company_id, nom);


--
-- Name: messay_company_access_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_company_access_user_idx ON public.messay_company_access USING btree (auth_user_id, actif);


--
-- Name: messay_embarquements_company_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_embarquements_company_date_idx ON public.messay_interurbain_embarquements USING btree (company_id, gare_id, valide_le DESC);


--
-- Name: messay_gare_audit_company_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_audit_company_date_idx ON public.messay_gare_audit USING btree (company_id, gare_id, created_at DESC);


--
-- Name: messay_gare_clotures_gare_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_clotures_gare_date_idx ON public.gare_clotures USING btree (gare_id, date_caisse DESC);


--
-- Name: messay_gare_invitations_scope_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_invitations_scope_idx ON public.messay_gare_invitations USING btree (company_id, gare_id, statut);


--
-- Name: messay_gare_invite_pending_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_gare_invite_pending_unique ON public.messay_gare_invitations USING btree (gare_id, lower(email)) WHERE (statut = 'en_attente'::text);


--
-- Name: messay_gare_one_active_chief_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_gare_one_active_chief_idx ON public.messay_gare_staff USING btree (gare_id) WHERE ((actif = true) AND (role = 'CHEF_GARE'::text));


--
-- Name: messay_gare_reports_company_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_reports_company_date_idx ON public.messay_gare_rapports_hierarchie USING btree (company_id, gare_id, date_rapport DESC);


--
-- Name: messay_gare_reports_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_reports_pending_idx ON public.messay_gare_rapports_hierarchie USING btree (company_id, statut, created_at DESC);


--
-- Name: messay_gare_responsables_gare_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_responsables_gare_idx ON public.gare_responsables USING btree (gare_id, actif);


--
-- Name: messay_gare_staff_company_gare_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_staff_company_gare_idx ON public.messay_gare_staff USING btree (company_id, gare_id, actif);


--
-- Name: messay_gare_staff_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_staff_user_idx ON public.messay_gare_staff USING btree (auth_user_id, actif);


--
-- Name: messay_gare_tx_agent_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_tx_agent_date_idx ON public.messay_gare_transactions USING btree (agent_auth_user_id, occurred_at DESC) WHERE (agent_auth_user_id IS NOT NULL);


--
-- Name: messay_gare_tx_company_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_tx_company_date_idx ON public.messay_gare_transactions USING btree (company_id, occurred_at DESC, id);


--
-- Name: messay_gare_tx_gare_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_gare_tx_gare_date_idx ON public.messay_gare_transactions USING btree (gare_id, occurred_at DESC, id);


--
-- Name: messay_gares_id_company_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_gares_id_company_uq ON public.gares USING btree (id, company_id);


--
-- Name: messay_interurbain_intents_company_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_interurbain_intents_company_status_idx ON public.messay_interurbain_payment_intents USING btree (company_id, financial_status, created_at DESC);


--
-- Name: messay_interurbain_intents_hold_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_interurbain_intents_hold_expiry_idx ON public.messay_interurbain_payment_intents USING btree (hold_expires_at, financial_status);


--
-- Name: messay_interurbain_tickets_qr_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_interurbain_tickets_qr_unique ON public.tickets USING btree (qr_code) WHERE (qr_code IS NOT NULL);


--
-- Name: messay_interurbain_webhook_intent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_interurbain_webhook_intent_idx ON public.messay_interurbain_geniuspay_webhook_events USING btree (intent_id, received_at DESC);


--
-- Name: messay_planning_audit_scope_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_planning_audit_scope_idx ON public.messay_gare_planning_audit USING btree (company_id, gare_id, cree_le DESC);


--
-- Name: messay_planning_delegations_gare_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_planning_delegations_gare_idx ON public.messay_gare_planning_delegations USING btree (company_id, gare_id);


--
-- Name: messay_planning_demandes_new_pending_uniq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_planning_demandes_new_pending_uniq ON public.messay_gare_planning_demandes USING btree (company_id, gare_id, gare_arrivee_id) WHERE ((statut = ANY (ARRAY['SOUMIS_CHEF'::text, 'EN_ATTENTE'::text])) AND (type = 'CREATION_LIGNE'::text));


--
-- Name: messay_planning_demandes_scope_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_planning_demandes_scope_idx ON public.messay_gare_planning_demandes USING btree (company_id, gare_id, cree_le DESC);


--
-- Name: messay_push_devices_session_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_push_devices_session_idx ON public.messay_push_devices USING btree (session_id) WHERE (session_id IS NOT NULL);


--
-- Name: messay_push_devices_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_push_devices_user_id_idx ON public.messay_push_devices USING btree (user_id) WHERE (enabled = true);


--
-- Name: messay_reconciliation_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_reconciliation_due_idx ON public.messay_interurbain_reconciliation_jobs USING btree (state, next_attempt_at);


--
-- Name: messay_reconciliation_lease_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_reconciliation_lease_idx ON public.messay_interurbain_reconciliation_jobs USING btree (leased_until) WHERE (state = 'LEASED'::text);


--
-- Name: messay_ref_recovery_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_ref_recovery_due_idx ON public.messay_interurbain_reference_recovery_jobs USING btree (state, next_attempt_at) WHERE (state = ANY (ARRAY['PENDING'::text, 'RETRY'::text]));


--
-- Name: messay_ref_recovery_expired_lease_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_ref_recovery_expired_lease_idx ON public.messay_interurbain_reference_recovery_jobs USING btree (leased_until) WHERE (state = 'LEASED'::text);


--
-- Name: messay_tickets_hold_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_tickets_hold_unique_idx ON public.tickets USING btree (hold_id) WHERE (hold_id IS NOT NULL);


--
-- Name: messay_tickets_intent_unique_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX messay_tickets_intent_unique_idx ON public.tickets USING btree (intent_id) WHERE (intent_id IS NOT NULL);


--
-- Name: messay_webhook_order_id_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messay_webhook_order_id_lookup_idx ON public.messay_interurbain_geniuspay_webhook_events USING btree (((payload #>> '{data,metadata,order_id}'::text[]))) WHERE (environment = 'live'::text);


--
-- Name: messay_rapport_inclusions messay_check_rapport_inclusion_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER messay_check_rapport_inclusion_trigger BEFORE INSERT OR UPDATE ON public.messay_rapport_inclusions FOR EACH ROW EXECUTE FUNCTION public.messay_check_rapport_inclusion();


--
-- Name: messay_gare_audit messay_gare_audit_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER messay_gare_audit_immutable BEFORE DELETE OR UPDATE ON public.messay_gare_audit FOR EACH ROW EXECUTE FUNCTION public.messay_reject_immutable_change();


--
-- Name: messay_gare_transactions messay_gare_transactions_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER messay_gare_transactions_immutable BEFORE DELETE OR UPDATE ON public.messay_gare_transactions FOR EACH ROW EXECUTE FUNCTION public.messay_reject_immutable_change();


--
-- Name: messay_interurbain_payment_intents messay_interurbain_reference_recovery_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER messay_interurbain_reference_recovery_trigger AFTER UPDATE OF checkout_state, provider_reference, financial_status, issuance_status ON public.messay_interurbain_payment_intents FOR EACH ROW EXECUTE FUNCTION public.messay_interurbain_reference_recovery_on_intent();


--
-- Name: Course messay_tricycle_pricing_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER messay_tricycle_pricing_immutable BEFORE UPDATE ON public."Course" FOR EACH ROW EXECUTE FUNCTION public.messay_guard_tricycle_pricing();


--
-- Name: reservations trg_auto_timeline_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auto_timeline_insert AFTER INSERT ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.auto_timeline();


--
-- Name: reservations trg_auto_timeline_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auto_timeline_update BEFORE UPDATE ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.auto_timeline();


--
-- Name: reservations trg_generate_code; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_generate_code BEFORE INSERT ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.generate_reservation_code();


--
-- Name: billets_test billets_test_hold_fk; Type: FK CONSTRAINT; Schema: messay_demo; Owner: -
--

ALTER TABLE ONLY messay_demo.billets_test
    ADD CONSTRAINT billets_test_hold_fk FOREIGN KEY (hold_id, company_id, affectation_id) REFERENCES public.messay_bus_sieges_reservations(id, company_id, affectation_id);


--
-- Name: tarifs_reserves tarifs_reserves_hold_id_fkey; Type: FK CONSTRAINT; Schema: messay_demo; Owner: -
--

ALTER TABLE ONLY messay_demo.tarifs_reserves
    ADD CONSTRAINT tarifs_reserves_hold_id_fkey FOREIGN KEY (hold_id) REFERENCES public.messay_bus_sieges_reservations(id) ON DELETE RESTRICT;


--
-- Name: AccountDeletionRequest AccountDeletionRequest_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AccountDeletionRequest"
    ADD CONSTRAINT "AccountDeletionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletEvent BilletEvent_eventId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvent"
    ADD CONSTRAINT "BilletEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES public."Event"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: BilletEvent BilletEvent_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvent"
    ADD CONSTRAINT "BilletEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Chauffeur Chauffeur_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Chauffeur"
    ADD CONSTRAINT "Chauffeur_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: CommandeBTP CommandeBTP_camionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CommandeBTP"
    ADD CONSTRAINT "CommandeBTP_camionId_fkey" FOREIGN KEY ("camionId") REFERENCES public."Camion"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: CommandeBTP CommandeBTP_chauffeurId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CommandeBTP"
    ADD CONSTRAINT "CommandeBTP_chauffeurId_fkey" FOREIGN KEY ("chauffeurId") REFERENCES public."Chauffeur"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: CommandeBTP CommandeBTP_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CommandeBTP"
    ADD CONSTRAINT "CommandeBTP_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Conducteur Conducteur_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Conducteur"
    ADD CONSTRAINT "Conducteur_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Course Course_conducteurId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Course"
    ADD CONSTRAINT "Course_conducteurId_fkey" FOREIGN KEY ("conducteurId") REFERENCES public."Conducteur"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Course Course_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Course"
    ADD CONSTRAINT "Course_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: LegalAcceptance LegalAcceptance_documentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LegalAcceptance"
    ADD CONSTRAINT "LegalAcceptance_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES public."LegalDocument"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: LegalAcceptance LegalAcceptance_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LegalAcceptance"
    ADD CONSTRAINT "LegalAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Notification Notification_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Notification"
    ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Paiement Paiement_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Paiement"
    ADD CONSTRAINT "Paiement_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: StagingTesterAccess StagingTesterAccess_invitationId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StagingTesterAccess"
    ADD CONSTRAINT "StagingTesterAccess_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES public."StagingTesterInvitation"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: StagingTesterAccess StagingTesterAccess_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StagingTesterAccess"
    ADD CONSTRAINT "StagingTesterAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: SupportMessage SupportMessage_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SupportMessage"
    ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."SupportTicket"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: SupportTicket SupportTicket_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SupportTicket"
    ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: Ticket Ticket_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Ticket"
    ADD CONSTRAINT "Ticket_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Transaction Transaction_conducteurId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Transaction"
    ADD CONSTRAINT "Transaction_conducteurId_fkey" FOREIGN KEY ("conducteurId") REFERENCES public."Conducteur"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Tricycle Tricycle_conducteurId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tricycle"
    ADD CONSTRAINT "Tricycle_conducteurId_fkey" FOREIGN KEY ("conducteurId") REFERENCES public."Conducteur"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: departs departs_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.departs
    ADD CONSTRAINT departs_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;


--
-- Name: destinations destinations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT destinations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: destinations destinations_gare_arrivee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT destinations_gare_arrivee_id_fkey FOREIGN KEY (gare_arrivee_id) REFERENCES public.gares(id) ON DELETE SET NULL;


--
-- Name: destinations destinations_gare_depart_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT destinations_gare_depart_id_fkey FOREIGN KEY (gare_depart_id) REFERENCES public.gares(id) ON DELETE CASCADE;


--
-- Name: destinations destinations_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT destinations_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE SET NULL;


--
-- Name: gare_clotures gare_clotures_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_clotures
    ADD CONSTRAINT gare_clotures_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: gare_clotures gare_clotures_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_clotures
    ADD CONSTRAINT gare_clotures_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: gare_clotures gare_clotures_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_clotures
    ADD CONSTRAINT gare_clotures_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: gare_responsables gare_responsables_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_responsables
    ADD CONSTRAINT gare_responsables_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: gare_responsables gare_responsables_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gare_responsables
    ADD CONSTRAINT gare_responsables_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: gares gares_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gares
    ADD CONSTRAINT gares_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;


--
-- Name: horaires horaires_destination_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horaires
    ADD CONSTRAINT horaires_destination_id_fkey FOREIGN KEY (destination_id) REFERENCES public.destinations(id) ON DELETE CASCADE;


--
-- Name: messay_auth_sessions messay_auth_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_auth_sessions
    ADD CONSTRAINT messay_auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."User"(id) ON DELETE CASCADE;


--
-- Name: messay_bus_affectations messay_bus_affectations_bus_id_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_bus_affectations_bus_id_company_id_fkey FOREIGN KEY (bus_id, company_id) REFERENCES public.messay_bus_vehicules(id, company_id);


--
-- Name: messay_bus_affectations messay_bus_affectations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_bus_affectations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: messay_bus_affectations messay_bus_affectations_destination_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_bus_affectations_destination_id_fkey FOREIGN KEY (destination_id) REFERENCES public.destinations(id);


--
-- Name: messay_bus_affectations messay_bus_affectations_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_bus_affectations_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id);


--
-- Name: messay_bus_affectations messay_bus_affectations_horaire_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_bus_affectations_horaire_id_fkey FOREIGN KEY (horaire_id) REFERENCES public.horaires(id);


--
-- Name: messay_bus_audit messay_bus_audit_affectation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_audit
    ADD CONSTRAINT messay_bus_audit_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id);


--
-- Name: messay_bus_audit messay_bus_audit_bus_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_audit
    ADD CONSTRAINT messay_bus_audit_bus_id_fkey FOREIGN KEY (bus_id) REFERENCES public.messay_bus_vehicules(id);


--
-- Name: messay_bus_audit messay_bus_audit_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_audit
    ADD CONSTRAINT messay_bus_audit_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: messay_bus_sieges_reservations messay_bus_sieges_reservations_affectation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_sieges_reservations
    ADD CONSTRAINT messay_bus_sieges_reservations_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id) ON DELETE RESTRICT;


--
-- Name: messay_bus_vehicules messay_bus_vehicules_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_vehicules
    ADD CONSTRAINT messay_bus_vehicules_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: messay_bus_affectations messay_c_affectation_destination_company_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_c_affectation_destination_company_fk FOREIGN KEY (destination_id, company_id) REFERENCES public.destinations(id, company_id);


--
-- Name: messay_bus_affectations messay_c_affectation_gare_company_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_c_affectation_gare_company_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id);


--
-- Name: messay_bus_affectations messay_c_affectation_horaire_destination_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_affectations
    ADD CONSTRAINT messay_c_affectation_horaire_destination_fk FOREIGN KEY (horaire_id, destination_id) REFERENCES public.horaires(id, destination_id);


--
-- Name: messay_interurbain_departs_places_verifies messay_c_certif_affectation_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_departs_places_verifies
    ADD CONSTRAINT messay_c_certif_affectation_company_gare_fk FOREIGN KEY (affectation_id, company_id, gare_id) REFERENCES public.messay_bus_affectations(id, company_id, gare_id);


--
-- Name: destinations messay_c_destination_arrivee_company_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT messay_c_destination_arrivee_company_fk FOREIGN KEY (gare_arrivee_id, company_id) REFERENCES public.gares(id, company_id);


--
-- Name: destinations messay_c_destination_depart_company_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT messay_c_destination_depart_company_fk FOREIGN KEY (gare_depart_id, company_id) REFERENCES public.gares(id, company_id);


--
-- Name: destinations messay_c_destination_gare_company_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.destinations
    ADD CONSTRAINT messay_c_destination_gare_company_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id);


--
-- Name: messay_company_access messay_company_access_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_company_access
    ADD CONSTRAINT messay_company_access_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_company_access messay_company_access_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_company_access
    ADD CONSTRAINT messay_company_access_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_company_access messay_company_access_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_company_access
    ADD CONSTRAINT messay_company_access_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: messay_interurbain_payment_intents messay_fin_intent_affectation_company_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_fin_intent_affectation_company_fk FOREIGN KEY (affectation_id, company_id) REFERENCES public.messay_bus_affectations(id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_payment_intents messay_fin_intent_hold_company_affectation_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_fin_intent_hold_company_affectation_fk FOREIGN KEY (hold_id, company_id, affectation_id) REFERENCES public.messay_bus_sieges_reservations(id, company_id, affectation_id) ON DELETE RESTRICT;


--
-- Name: tickets messay_fin_ticket_intent_relation_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT messay_fin_ticket_intent_relation_fk FOREIGN KEY (intent_id, hold_id, affectation_id, company_id) REFERENCES public.messay_interurbain_payment_intents(id, hold_id, affectation_id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_gare_audit messay_gare_audit_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_audit
    ADD CONSTRAINT messay_gare_audit_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_audit messay_gare_audit_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_audit
    ADD CONSTRAINT messay_gare_audit_company_gare_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_gare_audit messay_gare_audit_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_audit
    ADD CONSTRAINT messay_gare_audit_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_audit messay_gare_audit_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_audit
    ADD CONSTRAINT messay_gare_audit_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_invitations messay_gare_invitations_accepted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_invitations messay_gare_invitations_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_company_gare_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_gare_invitations messay_gare_invitations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_invitations messay_gare_invitations_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_invitations messay_gare_invitations_invited_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_invited_auth_user_id_fkey FOREIGN KEY (invited_auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: messay_gare_invitations messay_gare_invitations_invited_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_invitations
    ADD CONSTRAINT messay_gare_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_planning_delegations messay_gare_planning_delegations_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_delegations
    ADD CONSTRAINT messay_gare_planning_delegations_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id);


--
-- Name: messay_gare_planning_demandes messay_gare_planning_demandes_destination_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_demandes
    ADD CONSTRAINT messay_gare_planning_demandes_destination_id_fkey FOREIGN KEY (destination_id) REFERENCES public.destinations(id);


--
-- Name: messay_gare_planning_demandes messay_gare_planning_demandes_gare_arrivee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_demandes
    ADD CONSTRAINT messay_gare_planning_demandes_gare_arrivee_id_fkey FOREIGN KEY (gare_arrivee_id) REFERENCES public.gares(id);


--
-- Name: messay_gare_planning_demandes messay_gare_planning_demandes_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_demandes
    ADD CONSTRAINT messay_gare_planning_demandes_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id);


--
-- Name: messay_gare_planning_demandes messay_gare_planning_demandes_horaire_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_demandes
    ADD CONSTRAINT messay_gare_planning_demandes_horaire_id_fkey FOREIGN KEY (horaire_id) REFERENCES public.horaires(id);


--
-- Name: messay_gare_planning_demandes messay_gare_planning_demandes_ligne_creee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_planning_demandes
    ADD CONSTRAINT messay_gare_planning_demandes_ligne_creee_id_fkey FOREIGN KEY (ligne_creee_id) REFERENCES public.destinations(id);


--
-- Name: messay_gare_rapports_hierarchie messay_gare_rapports_hierarchie_auteur_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_rapports_hierarchie
    ADD CONSTRAINT messay_gare_rapports_hierarchie_auteur_id_fkey FOREIGN KEY (auteur_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_rapports_hierarchie messay_gare_rapports_hierarchie_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_rapports_hierarchie
    ADD CONSTRAINT messay_gare_rapports_hierarchie_company_gare_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_gare_rapports_hierarchie messay_gare_rapports_hierarchie_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_rapports_hierarchie
    ADD CONSTRAINT messay_gare_rapports_hierarchie_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_rapports_hierarchie messay_gare_rapports_hierarchie_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_rapports_hierarchie
    ADD CONSTRAINT messay_gare_rapports_hierarchie_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_rapports_hierarchie messay_gare_rapports_hierarchie_reviewed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_rapports_hierarchie
    ADD CONSTRAINT messay_gare_rapports_hierarchie_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_staff messay_gare_staff_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: messay_gare_staff messay_gare_staff_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_staff messay_gare_staff_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_company_gare_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_gare_staff messay_gare_staff_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_staff messay_gare_staff_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_staff
    ADD CONSTRAINT messay_gare_staff_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_transactions messay_gare_transactions_agent_auth_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_agent_auth_user_id_fkey FOREIGN KEY (agent_auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_transactions messay_gare_transactions_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_company_gare_fk FOREIGN KEY (gare_id, company_id) REFERENCES public.gares(id, company_id) ON DELETE RESTRICT;


--
-- Name: messay_gare_transactions messay_gare_transactions_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_transactions messay_gare_transactions_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_gare_transactions messay_gare_transactions_original_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_gare_transactions
    ADD CONSTRAINT messay_gare_transactions_original_transaction_id_fkey FOREIGN KEY (original_transaction_id) REFERENCES public.messay_gare_transactions(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_departs_places_verifies messay_interurbain_departs_places_verifies_affectation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_departs_places_verifies
    ADD CONSTRAINT messay_interurbain_departs_places_verifies_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_departs_places_verifies messay_interurbain_departs_places_verifies_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_departs_places_verifies
    ADD CONSTRAINT messay_interurbain_departs_places_verifies_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_departs_places_verifies messay_interurbain_departs_places_verifies_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_departs_places_verifies
    ADD CONSTRAINT messay_interurbain_departs_places_verifies_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_embarquements messay_interurbain_embarquements_affectation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_embarquements
    ADD CONSTRAINT messay_interurbain_embarquements_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id);


--
-- Name: messay_interurbain_embarquements messay_interurbain_embarquements_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_embarquements
    ADD CONSTRAINT messay_interurbain_embarquements_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id);


--
-- Name: messay_interurbain_embarquements messay_interurbain_embarquements_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_embarquements
    ADD CONSTRAINT messay_interurbain_embarquements_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id);


--
-- Name: messay_interurbain_embarquements messay_interurbain_embarquements_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_embarquements
    ADD CONSTRAINT messay_interurbain_embarquements_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_geniuspay_webhook_events messay_interurbain_geniuspay_webhook_events_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_geniuspay_webhook_events
    ADD CONSTRAINT messay_interurbain_geniuspay_webhook_events_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.messay_interurbain_payment_intents(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_affectation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_payment_intents messay_interurbain_payment_intents_hold_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_payment_intents
    ADD CONSTRAINT messay_interurbain_payment_intents_hold_id_fkey FOREIGN KEY (hold_id) REFERENCES public.messay_bus_sieges_reservations(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_reconciliation_jobs messay_interurbain_reconciliation_jobs_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_reconciliation_jobs
    ADD CONSTRAINT messay_interurbain_reconciliation_jobs_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.messay_interurbain_payment_intents(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_reference_recovery_jobs messay_interurbain_reference_recovery_jobs_intent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_reference_recovery_jobs
    ADD CONSTRAINT messay_interurbain_reference_recovery_jobs_intent_id_fkey FOREIGN KEY (intent_id) REFERENCES public.messay_interurbain_payment_intents(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_affectation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_affectation_id_fkey FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_gare_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_gare_id_fkey FOREIGN KEY (gare_id) REFERENCES public.gares(id) ON DELETE RESTRICT;


--
-- Name: messay_interurbain_sieges_attribues messay_interurbain_sieges_attribues_ticket_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_interurbain_sieges_attribues
    ADD CONSTRAINT messay_interurbain_sieges_attribues_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE RESTRICT;


--
-- Name: messay_push_devices messay_push_devices_session_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_push_devices
    ADD CONSTRAINT messay_push_devices_session_fk FOREIGN KEY (session_id) REFERENCES public.messay_auth_sessions(id) ON DELETE CASCADE;


--
-- Name: messay_rapport_inclusions messay_rapport_inclusions_agent_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_rapport_inclusions
    ADD CONSTRAINT messay_rapport_inclusions_agent_report_id_fkey FOREIGN KEY (agent_report_id) REFERENCES public.messay_gare_rapports_hierarchie(id) ON DELETE RESTRICT;


--
-- Name: messay_rapport_inclusions messay_rapport_inclusions_chef_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_rapport_inclusions
    ADD CONSTRAINT messay_rapport_inclusions_chef_report_id_fkey FOREIGN KEY (chef_report_id) REFERENCES public.messay_gare_rapports_hierarchie(id) ON DELETE RESTRICT;


--
-- Name: messay_bus_sieges_reservations messay_reservation_affectation_company_gare_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.messay_bus_sieges_reservations
    ADD CONSTRAINT messay_reservation_affectation_company_gare_fk FOREIGN KEY (affectation_id, company_id, gare_id) REFERENCES public.messay_bus_affectations(id, company_id, gare_id) ON DELETE RESTRICT;


--
-- Name: tickets messay_tickets_affectation_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT messay_tickets_affectation_fk FOREIGN KEY (affectation_id) REFERENCES public.messay_bus_affectations(id) ON DELETE RESTRICT;


--
-- Name: tickets messay_tickets_hold_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT messay_tickets_hold_fk FOREIGN KEY (hold_id) REFERENCES public.messay_bus_sieges_reservations(id) ON DELETE RESTRICT;


--
-- Name: tickets messay_tickets_intent_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT messay_tickets_intent_fk FOREIGN KEY (intent_id) REFERENCES public.messay_interurbain_payment_intents(id) ON DELETE RESTRICT;


--
-- Name: reservation_timeline reservation_timeline_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservation_timeline
    ADD CONSTRAINT reservation_timeline_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.reservations(id) ON DELETE CASCADE;


--
-- Name: reservations reservations_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;


--
-- Name: reservations reservations_destination_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_destination_id_fkey FOREIGN KEY (destination_id) REFERENCES public.destinations(id) ON DELETE SET NULL;


--
-- Name: reservations reservations_gare_arrivee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_gare_arrivee_id_fkey FOREIGN KEY (gare_arrivee_id) REFERENCES public.gares(id) ON DELETE SET NULL;


--
-- Name: reservations reservations_gare_depart_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_gare_depart_id_fkey FOREIGN KEY (gare_depart_id) REFERENCES public.gares(id) ON DELETE CASCADE;


--
-- Name: reservations reservations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."User"(id) ON DELETE RESTRICT;


--
-- Name: routes routes_from_city_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.routes
    ADD CONSTRAINT routes_from_city_id_fkey FOREIGN KEY (from_city_id) REFERENCES public.cities(id);


--
-- Name: routes routes_to_city_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.routes
    ADD CONSTRAINT routes_to_city_id_fkey FOREIGN KEY (to_city_id) REFERENCES public.cities(id);


--
-- Name: tickets tickets_route_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_route_id_fkey FOREIGN KEY (route_id) REFERENCES public.routes(id);


--
-- Name: tickets tickets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tickets
    ADD CONSTRAINT tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);


--
-- Name: BilletEvent; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."BilletEvent" ENABLE ROW LEVEL SECURITY;

--
-- Name: Camion; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Camion" ENABLE ROW LEVEL SECURITY;

--
-- Name: Chauffeur; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Chauffeur" ENABLE ROW LEVEL SECURITY;

--
-- Name: CommandeBTP; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."CommandeBTP" ENABLE ROW LEVEL SECURITY;

--
-- Name: Conducteur; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Conducteur" ENABLE ROW LEVEL SECURITY;

--
-- Name: Configuration; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Configuration" ENABLE ROW LEVEL SECURITY;

--
-- Name: Course; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Course" ENABLE ROW LEVEL SECURITY;

--
-- Name: Event; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Event" ENABLE ROW LEVEL SECURITY;

--
-- Name: Notification; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;

--
-- Name: Paiement; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Paiement" ENABLE ROW LEVEL SECURITY;

--
-- Name: PassengerOtpChallenge; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."PassengerOtpChallenge" ENABLE ROW LEVEL SECURITY;

--
-- Name: Rapport; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Rapport" ENABLE ROW LEVEL SECURITY;

--
-- Name: SupportMessage; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."SupportMessage" ENABLE ROW LEVEL SECURITY;

--
-- Name: SupportTicket; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."SupportTicket" ENABLE ROW LEVEL SECURITY;

--
-- Name: TarifCourse; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."TarifCourse" ENABLE ROW LEVEL SECURITY;

--
-- Name: Ticket; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Ticket" ENABLE ROW LEVEL SECURITY;

--
-- Name: Trajet; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Trajet" ENABLE ROW LEVEL SECURITY;

--
-- Name: Transaction; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Transaction" ENABLE ROW LEVEL SECURITY;

--
-- Name: Tricycle; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Tricycle" ENABLE ROW LEVEL SECURITY;

--
-- Name: User; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;

--
-- Name: companies admin write companies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin write companies" ON public.companies USING ((auth.role() = 'authenticated'::text)) WITH CHECK ((auth.role() = 'authenticated'::text));


--
-- Name: destinations admin write dest; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin write dest" ON public.destinations USING ((auth.role() = 'authenticated'::text)) WITH CHECK ((auth.role() = 'authenticated'::text));


--
-- Name: horaires admin write horaires; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "admin write horaires" ON public.horaires USING ((auth.role() = 'authenticated'::text)) WITH CHECK ((auth.role() = 'authenticated'::text));


--
-- Name: cities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;

--
-- Name: companies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

--
-- Name: departs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.departs ENABLE ROW LEVEL SECURITY;

--
-- Name: destinations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.destinations ENABLE ROW LEVEL SECURITY;

--
-- Name: gare_clotures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.gare_clotures ENABLE ROW LEVEL SECURITY;

--
-- Name: gare_responsables; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.gare_responsables ENABLE ROW LEVEL SECURITY;

--
-- Name: gares; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.gares ENABLE ROW LEVEL SECURITY;

--
-- Name: horaires; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.horaires ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_bus_affectations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_bus_affectations ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_bus_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_bus_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_bus_sieges_reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_bus_sieges_reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_bus_vehicules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_bus_vehicules ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_chauffeurs_interurbains; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_chauffeurs_interurbains ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_company_access; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_company_access ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_invitations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_planning_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_planning_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_planning_delegations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_planning_delegations ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_planning_demandes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_planning_demandes ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_rapports_hierarchie; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_rapports_hierarchie ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_staff; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_staff ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_gare_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_gare_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_departs_places_verifies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_departs_places_verifies ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_embarquements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_embarquements ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_geniuspay_webhook_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_geniuspay_webhook_events ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_payment_intents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_payment_intents ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_reconciliation_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_reconciliation_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_reference_recovery_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_reference_recovery_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_interurbain_sieges_attribues; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_interurbain_sieges_attribues ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_push_devices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_push_devices ENABLE ROW LEVEL SECURITY;

--
-- Name: messay_rapport_inclusions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.messay_rapport_inclusions ENABLE ROW LEVEL SECURITY;

--
-- Name: companies public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read" ON public.companies FOR SELECT USING (true);


--
-- Name: departs public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read" ON public.departs FOR SELECT USING (true);


--
-- Name: destinations public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read" ON public.destinations FOR SELECT USING (true);


--
-- Name: horaires public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read" ON public.horaires FOR SELECT USING (true);


--
-- Name: companies public read companies; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read companies" ON public.companies FOR SELECT USING (true);


--
-- Name: destinations public read dest; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read dest" ON public.destinations FOR SELECT USING (true);


--
-- Name: gares public read gares; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read gares" ON public.gares FOR SELECT USING (true);


--
-- Name: horaires public read horaires; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "public read horaires" ON public.horaires FOR SELECT USING (true);


--
-- Name: companies read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "read all" ON public.companies FOR SELECT USING (true);


--
-- Name: departs read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "read all" ON public.departs FOR SELECT USING (true);


--
-- Name: destinations read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "read all" ON public.destinations FOR SELECT USING (true);


--
-- Name: gares read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "read all" ON public.gares FOR SELECT USING (true);


--
-- Name: horaires read all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "read all" ON public.horaires FOR SELECT USING (true);


--
-- Name: gares read gares; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "read gares" ON public.gares FOR SELECT USING (true);


--
-- Name: reservation_timeline; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservation_timeline ENABLE ROW LEVEL SECURITY;

--
-- Name: reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: routes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.routes ENABLE ROW LEVEL SECURITY;

--
-- Name: tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--




-- MESSAY : protection des fonctions sensibles
REVOKE ALL ON FUNCTION messay_demo.bloquer_place_test(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION messay_demo.finaliser_billet_test(uuid,uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.messay_interurbain_finaliser_paiement(uuid,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.messay_interurbain_valider_embarquement(text,uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.messay_mobile_bloquer_place(uuid,uuid,uuid) FROM PUBLIC;

-- Restauration du contexte de session Prisma
SET search_path TO public;
SET row_security TO on;
SET check_function_bodies TO on;
SET client_min_messages TO notice;

COMMIT;
