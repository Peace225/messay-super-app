BEGIN;

ALTER TABLE "Transaction"
ALTER COLUMN "statut"
SET DEFAULT 'EN_ATTENTE'::"StatutMouvement";

COMMIT;
