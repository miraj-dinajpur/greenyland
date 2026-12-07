/**
 * All monetary values in GreenNest are stored and computed in integer paisa
 * (1 BDT / ৳1.00 = 100 paisa, ৳100 = 10000 paisa).
 * These helpers convert strictly for UI display or form input parsing.
 */

export function takaToPaisa(taka: number): number {
  if (!Number.isFinite(taka) || taka < 0) {
    throw new RangeError("Taka amount must be a finite non-negative number.");
  }
  return Math.round(taka * 100);
}

export function paisaToTaka(paisa: number): number {
  if (!Number.isSafeInteger(paisa)) {
    throw new RangeError("Paisa amount must be a safe integer.");
  }
  return paisa / 100;
}

export function formatBDT(
  paisa: number,
  options: { showDecimals?: boolean } = {},
): string {
  if (!Number.isSafeInteger(paisa)) {
    throw new RangeError("Paisa amount must be a safe integer.");
  }
  const isNegative = paisa < 0;
  const absPaisa = Math.abs(paisa);
  const wholeTaka = Math.floor(absPaisa / 100);
  const remainderPaisa = absPaisa % 100;
  const showDecimals = options.showDecimals ?? remainderPaisa !== 0;

  const formattedWhole = wholeTaka.toLocaleString("en-IN");
  const prefix = isNegative ? "-৳" : "৳";

  if (!showDecimals) {
    return `${prefix}${formattedWhole}`;
  }
  return `${prefix}${formattedWhole}.${String(remainderPaisa).padStart(2, "0")}`;
}

export function calculateDiscountPercent(
  pricePaisa: number,
  discountPricePaisa: number | null | undefined,
): number {
  if (
    discountPricePaisa == null ||
    pricePaisa <= 0 ||
    discountPricePaisa >= pricePaisa
  ) {
    return 0;
  }
  return Math.round(((pricePaisa - discountPricePaisa) * 100) / pricePaisa);
}
