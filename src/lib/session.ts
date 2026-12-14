import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import type { Profile } from "./types";

/** Verified user + profile for server layouts. Redirects to /login when signed out. */
export async function requireProfile(): Promise<{ profile: Profile; email: string }> {
  const supabase = await supabaseServer();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) redirect("/login");
  const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  if (!data) throw new Error("Profile row missing. Make sure all SQL migrations in supabase/migrations were applied before signing up.");
  return { profile: data as Profile, email: String(claims.claims.email ?? "") };
}
