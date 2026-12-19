export const TRICYCLE_BASE_PRICE = 500;

export const BAGGAGE_SUPPLEMENTS = Object.freeze({
  AUCUN: 0,
  PETIT: 100,
  MOYEN: 200,
  GRAND: 500,
} as const);

export type BaggageSize =
  keyof typeof BAGGAGE_SUPPLEMENTS;

export function isBaggageSize(
  value: unknown
): value is BaggageSize {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(
      BAGGAGE_SUPPLEMENTS,
      value
    )
  );
}

export function calculateTricyclePrice(
  baggage: unknown
): number {
  if (!isBaggageSize(baggage)) {
    throw new Error('Categorie de bagage invalide');
  }

  return TRICYCLE_BASE_PRICE
    + BAGGAGE_SUPPLEMENTS[baggage];
}
