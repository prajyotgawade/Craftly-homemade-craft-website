/**
 * Converts Postgres/PostgREST errors into messages that are safe to show in
 * the UI. Raw database details are logged only on the server (structured
 * JSON, no PII/keys) or in development in the browser.
 */
import { logServerError } from "@/lib/supabase/serverLogger";

interface SupabaseErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

const DEFAULT_MESSAGE =
  "Something went wrong while talking to our servers. Please try again.";

export function toFriendlySupabaseError(
  error: SupabaseErrorLike | null | undefined,
  fallback = DEFAULT_MESSAGE
): Error {
  if (!error) return new Error(fallback);

  if (typeof window === "undefined") {
    // Server rendering / server actions: always emit one structured line so
    // production failures are observable without exposing raw errors to users.
    logServerError("supabase_error", {
      action: "supabase",
      code: error.code || "UNKNOWN",
      detail: [error.message, error.details].filter(Boolean).join(" | "),
    });
  } else if (process.env.NODE_ENV !== "production") {
    console.error("[supabase]", error.code, error.message, error.details ?? "");
  }

  switch (error.code) {
    case "42501":
      return new Error("You do not have permission to do that.");
    case "23505":
      return new Error(
        "That value is already in use. Try a different name or slug."
      );
    case "23514":
      return new Error("Some of the values you entered are not valid.");
    case "23503":
      return new Error(
        "This record is linked to other data and cannot be changed right now."
      );
    case "PGRST116":
      return new Error("We could not find that item. It may have been removed.");
    case "PGRST301":
    case "PGRST302":
      return new Error("Your session has expired. Please sign in again.");
    default:
      return new Error(fallback);
  }
}

/** Error thrown when the Supabase environment is incomplete. */
export const SUPABASE_NOT_CONFIGURED =
  "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, or set NEXT_PUBLIC_DATA_MODE=mock.";
