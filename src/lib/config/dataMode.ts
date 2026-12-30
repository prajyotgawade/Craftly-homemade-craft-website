/**
 * Single switch between the localStorage demo and Supabase.
 *
 * Next.js inlines NEXT_PUBLIC_* values at build time, so this module can be
 * imported from both server and client code without exposing any secrets.
 */
export type DataMode = "mock" | "supabase";

export const DATA_MODE: DataMode =
  process.env.NEXT_PUBLIC_DATA_MODE === "supabase" ? "supabase" : "mock";

export function isSupabaseMode(): boolean {
  return DATA_MODE === "supabase";
}
