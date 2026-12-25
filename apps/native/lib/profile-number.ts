/** Decimal keyboards type a comma in many locales, which `Number` rejects. */
export function parseProfileNumber(value: string) {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
