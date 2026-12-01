-- MESSAY: certification du premier inventaire d'un départ futur.
-- TESTER SUR UN CLONE LOCAL. NE PAS EXECUTER EN PRODUCTION SANS REVUE.
-- Ne certifie PAS des départs avec historique de ventes ou de réservations.
BEGIN;

CREATE OR REPLACE FUNCTION public.messay_certifier_inventaire_depart_v2(
  p_affectation_id uuid,
  p_company_id uuid,
  p_gare_id uuid,
  p_actor uuid,
  p_reference_audit text,
  p_capacite_physique_verifiee integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_depart record;
  v_cert record;
  v_ref text := btrim(coalesce(p_reference_audit,''));
  v_now timestamptz;
BEGIN
  IF p_affectation_id IS NULL OR p_company_id IS NULL OR p_gare_id IS NULL
     OR p_actor IS NULL OR char_length(v_ref) NOT BETWEEN 8 AND 300
     OR p_capacite_physique_verifiee IS NULL
  THEN
    RAISE EXCEPTION 'CERTIFICATION_PARAMETRES_INVALIDES' USING ERRCODE='22023';
  END IF;

  -- Autorisations revalidées en base : NE PAS se fier aux champs du navigateur.
  IF NOT (
    EXISTS (
      SELECT 1 FROM public.messay_company_access ca
      WHERE ca.auth_user_id=p_actor AND ca.company_id=p_company_id
        AND ca.role='DIRECTION' AND ca.actif IS TRUE
    ) OR EXISTS (
      SELECT 1 FROM public.messay_gare_staff gs
      WHERE gs.auth_user_id=p_actor AND gs.company_id=p_company_id
        AND gs.gare_id=p_gare_id AND gs.role='CHEF_GARE' AND gs.actif IS TRUE
    )
  ) THEN
    RAISE EXCEPTION 'CERTIFICATION_ACCES_REFUSE' USING ERRCODE='42501';
  END IF;

  -- Même verrou de sérialisation que messay_mobile_bloquer_place.
  SELECT a.id, a.company_id, a.gare_id, a.statut,
         a.capacite_snapshot, a.immatriculation_snapshot,
         a.date_depart + h.heure_depart AS depart_local,
         b.capacite AS capacite_bus, b.immatriculation AS immatriculation_bus,
         b.marque, b.modele, b.numero_interne,
         c.is_active, c.is_verified
  INTO v_depart
  FROM public.messay_bus_affectations a
  JOIN public.horaires h ON h.id=a.horaire_id
  JOIN public.messay_bus_vehicules b ON b.id=a.bus_id AND b.company_id=a.company_id
  JOIN public.companies c ON c.id=a.company_id
  WHERE a.id=p_affectation_id AND a.company_id=p_company_id AND a.gare_id=p_gare_id
  FOR UPDATE OF a;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CERTIFICATION_DEPART_INTROUVABLE' USING ERRCODE='P0002';
  END IF;

  -- Une répétition exacte est idempotente, même après le début des ventes.
  SELECT reference_audit, verifie_par INTO v_cert
  FROM public.messay_interurbain_departs_places_verifies
  WHERE affectation_id=p_affectation_id;
  IF FOUND THEN
    IF v_cert.reference_audit=v_ref AND v_cert.verifie_par=p_actor
       AND v_depart.capacite_snapshot=p_capacite_physique_verifiee THEN
      RETURN true;
    END IF;
    RAISE EXCEPTION 'CERTIFICATION_DEJA_EXISTANTE' USING ERRCODE='23505';
  END IF;

  v_now := clock_timestamp();
  IF v_depart.statut <> 'PROGRAMME'
     OR v_depart.depart_local IS NULL
     OR v_depart.depart_local <= (v_now AT TIME ZONE 'Africa/Abidjan')
     OR v_depart.capacite_snapshot NOT BETWEEN 1 AND 120
     OR v_depart.capacite_snapshot <> p_capacite_physique_verifiee
     OR v_depart.capacite_bus <> p_capacite_physique_verifiee
     OR v_depart.immatriculation_snapshot IS DISTINCT FROM v_depart.immatriculation_bus
     OR v_depart.is_active IS DISTINCT FROM TRUE
     OR v_depart.is_verified IS DISTINCT FROM TRUE
     OR concat_ws(' ', v_depart.marque, v_depart.modele, v_depart.numero_interne)
          ~* '(^|[[:space:]_-])(test|demo|d[eé]mo|fictif|fake)([[:space:]_-]|$)'
  THEN
    RAISE EXCEPTION 'CERTIFICATION_DEPART_NON_ELIGIBLE' USING ERRCODE='P0001';
  END IF;

  -- Premier inventaire seulement : interdiction de certifier rétroactivement.
  IF EXISTS (SELECT 1 FROM public.messay_bus_sieges_reservations r
             WHERE r.affectation_id=p_affectation_id)
     OR EXISTS (SELECT 1 FROM public.messay_interurbain_payment_intents i
                WHERE i.affectation_id=p_affectation_id)
     OR EXISTS (SELECT 1 FROM public.tickets t
                WHERE t.affectation_id=p_affectation_id)
  THEN
    RAISE EXCEPTION 'CERTIFICATION_HISTORIQUE_NON_RAPPROCHE' USING ERRCODE='P0001';
  END IF;

  INSERT INTO public.messay_interurbain_departs_places_verifies (
    affectation_id,company_id,gare_id,reference_audit,verifie_par,verifie_le
  ) VALUES (p_affectation_id,p_company_id,p_gare_id,v_ref,p_actor,v_now);
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.messay_certifier_inventaire_depart_v2(
  uuid,uuid,uuid,uuid,text,integer
) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.messay_certifier_inventaire_depart_v2(
  uuid,uuid,uuid,uuid,text,integer
) TO service_role;

-- Patch conservateur de la fonction existante : préserve sa logique actuelle,
-- ses noms et droits; refuse si le corps SQL ne correspond pas à la version examinée.
DO $patch$
DECLARE
  v_oid oid;
  v_body text;
  v_anchor text := '  -- Une réservation expirée doit sortir de l''index unique avant réattribution.';
  v_insert text := $guard$
  -- Inventaire certifié obligatoire AVANT tout blocage de capacité.
  IF NOT EXISTS (
    SELECT 1 FROM public.messay_interurbain_departs_places_verifies inv
    WHERE inv.affectation_id=p_affectation_id
      AND inv.company_id=v_company_id AND inv.gare_id=v_gare_id
  ) THEN
    RAISE EXCEPTION 'INVENTAIRE_NON_CERTIFIE' USING ERRCODE='P0001';
  END IF;

$guard$;
BEGIN
  v_oid := to_regprocedure('public.messay_mobile_bloquer_place(uuid,uuid,uuid)');
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'FONCTION_MOBILE_ABSENTE';
  END IF;
  SELECT pg_get_functiondef(v_oid) INTO v_body;
  IF position('INVENTAIRE_NON_CERTIFIE' IN v_body)>0 THEN
    RAISE NOTICE 'Garde mobile déjà installée';
  ELSE
    IF position(v_anchor IN v_body)=0
       OR position('FOR UPDATE OF a' IN v_body)=0
       OR position('FROM public.messay_bus_affectations' IN v_body)=0
    THEN
      RAISE EXCEPTION 'VERSION_FONCTION_MOBILE_INATTENDUE: ABANDON';
    END IF;
    EXECUTE replace(v_body,v_anchor,v_insert||v_anchor);
  END IF;
END;
$patch$;

-- Vérification de signature pour obtenir un résultat fail-closed.
DO $check$
DECLARE v_def text;
BEGIN
 SELECT pg_get_functiondef(to_regprocedure('public.messay_mobile_bloquer_place(uuid,uuid,uuid)')) INTO v_def;
 IF v_def IS NULL OR position('INVENTAIRE_NON_CERTIFIE' IN v_def)=0 THEN
   RAISE EXCEPTION 'GARDE_CERTIFICATION_MOBILE_ABSENTE';
 END IF;
END;
$check$;
COMMIT;
