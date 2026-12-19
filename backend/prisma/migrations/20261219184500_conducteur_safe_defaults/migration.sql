BEGIN;

ALTER TABLE public."Conducteur"
    ALTER COLUMN "statut" SET DEFAULT 'HORS_LIGNE',
    ALTER COLUMN "disponible" SET DEFAULT false,
    ALTER COLUMN "isAvailable" SET DEFAULT false;

COMMIT;
