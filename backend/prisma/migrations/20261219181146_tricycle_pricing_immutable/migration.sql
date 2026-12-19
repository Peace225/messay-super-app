BEGIN;

CREATE FUNCTION public.messay_guard_tricycle_pricing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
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

CREATE TRIGGER messay_tricycle_pricing_immutable
BEFORE UPDATE ON public."Course"
FOR EACH ROW
EXECUTE FUNCTION public.messay_guard_tricycle_pricing();

COMMIT;
