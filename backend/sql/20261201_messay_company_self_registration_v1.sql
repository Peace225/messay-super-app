-- EXÉCUTER SUR CLONE STAGING UNIQUEMENT, après vérification des colonnes et contraintes.
-- L'approbation reste exclusivement administrateur (route existante).
BEGIN;
CREATE OR REPLACE FUNCTION public.messay_inscrire_compagnie_autonome_v1(
  p_actor uuid, p_name text, p_telephone text, p_description text, p_responsable text
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE v_company uuid;
BEGIN
  IF p_actor IS NULL OR length(btrim(coalesce(p_name,''))) NOT BETWEEN 2 AND 140
     OR length(btrim(coalesce(p_telephone,''))) NOT BETWEEN 7 AND 35
     OR length(btrim(coalesce(p_description,''))) NOT BETWEEN 20 AND 2000
     OR length(btrim(coalesce(p_responsable,''))) NOT BETWEEN 3 AND 160 THEN
    RAISE EXCEPTION 'MESSAY_ONBOARDING: données invalides' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text, 0));
  IF EXISTS (SELECT 1 FROM public.messay_company_access WHERE auth_user_id=p_actor AND actif=true) OR
     EXISTS (SELECT 1 FROM public.messay_gare_staff WHERE auth_user_id=p_actor AND actif=true) THEN
    RAISE EXCEPTION 'MESSAY_ONBOARDING: compte déjà rattaché' USING ERRCODE='23505';
  END IF;
  v_company := pg_catalog.gen_random_uuid();
  INSERT INTO public.companies(id,name,telephone,description,is_active,is_verified)
  VALUES(v_company,btrim(p_name),btrim(p_telephone),btrim(p_description),false,false);
  INSERT INTO public.messay_company_access(company_id,auth_user_id,role,actif)
  VALUES(v_company,p_actor,'DIRECTION',true);
  RETURN v_company;
END;
$function$;
REVOKE ALL ON FUNCTION public.messay_inscrire_compagnie_autonome_v1(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.messay_inscrire_compagnie_autonome_v1(uuid,text,text,text,text) TO service_role;
COMMIT;
