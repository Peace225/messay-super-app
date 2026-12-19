BEGIN;

ALTER TABLE "Course"
  ADD COLUMN "baggageSize" TEXT,
  ADD COLUMN "basePrice" INTEGER,
  ADD COLUMN "baggageSupplement" INTEGER;

ALTER TABLE "Course"
  ADD CONSTRAINT "Course_baggage_pricing_check"
  CHECK (
    (
      "baggageSize" IS NULL
      AND "basePrice" IS NULL
      AND "baggageSupplement" IS NULL
    )
    OR
    (
      "baggageSize" IS NOT NULL
      AND "basePrice" IS NOT NULL
      AND "baggageSupplement" IS NOT NULL
      AND "basePrice" = 500
      AND (
        ("baggageSize" = 'AUCUN'
          AND "baggageSupplement" = 0)
        OR
        ("baggageSize" = 'PETIT'
          AND "baggageSupplement" = 100)
        OR
        ("baggageSize" = 'MOYEN'
          AND "baggageSupplement" = 200)
        OR
        ("baggageSize" = 'GRAND'
          AND "baggageSupplement" = 500)
      )
      AND "prix" =
        "basePrice" + "baggageSupplement"
    )
  );

COMMIT;
