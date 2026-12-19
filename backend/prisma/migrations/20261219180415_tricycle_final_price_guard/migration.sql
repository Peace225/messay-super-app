BEGIN;

ALTER TABLE "Course"
ADD CONSTRAINT "Course_fixed_final_price_check"
CHECK (
    "baggageSize" IS NULL
    OR (
        (
            "prixFinal" IS NULL
            OR "prixFinal" = "prix"
        )
        AND (
            "statut" <> 'TERMINEE'
            OR "prixFinal" IS NOT NULL
        )
    )
);

COMMIT;
