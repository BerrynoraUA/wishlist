import type { TranslateFn } from "@/lib/translate-fn";

/** Thrown when the user backs out of a social sign-in. Callers stay silent on it. */
export class SignInCancelledError extends Error {
  constructor() {
    super("Sign-in was cancelled.");
    this.name = "SignInCancelledError";
  }
}

/**
 * Supabase auth errors carry English text, so show a translated message keyed on the error code
 * instead, and a generic one for anything unrecognized.
 */
export function getAuthErrorMessage(error: unknown, t: TranslateFn, fallback: string) {
  if (!error || typeof error !== "object") return fallback;

  if ("name" in error && error.name === "AuthRetryableFetchError") {
    return t("Check your connection and try again.");
  }

  switch ("code" in error ? error.code : undefined) {
    case "invalid_credentials":
      return t("Incorrect email or password.");
    case "email_not_confirmed":
      return t("Confirm your email address, then sign in.");
    case "user_already_exists":
    case "email_exists":
      return t("An account with this email already exists.");
    case "weak_password":
      return t("Choose a stronger password.");
    case "email_address_invalid":
      return t("Please enter a valid email address.");
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return t("Too many attempts. Try again in a few minutes.");
    default:
      return fallback;
  }
}
