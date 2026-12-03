/**
 * The message of a caught error, or `fallback` for anything that is not an `Error`.
 *
 * Also keeps the conditional out of `catch` blocks: React Compiler cannot compile a
 * conditional inside a try/catch and skips the whole component instead.
 */
export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

// The detail RPCs use the default PL/pgSQL exception code for several outcomes.
const UNAVAILABLE_DETAIL_MESSAGES = new Set([
  "Wishlist not found",
  "Cannot access private wishlist",
  "Not friends with wishlist owner",
  "Cannot access wishlist",
  "Secret Santa event not found",
  "Secret Santa event not found or access denied",
]);

export function isNotFoundError(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return (
    error.code === "22P02" ||
    (error.code === "P0001" &&
      "message" in error &&
      typeof error.message === "string" &&
      UNAVAILABLE_DETAIL_MESSAGES.has(error.message))
  );
}
