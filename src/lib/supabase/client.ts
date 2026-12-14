"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { demoClient } from "../demo/client";
import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "./env";

let client: SupabaseClient | undefined;

/**
 * Browser Supabase client. All reads/writes are protected by RLS.
 * Without Supabase keys, the in-browser demo store stands in (demo mode).
 */
export function supabaseBrowser(): SupabaseClient {
  if (!supabaseConfigured()) return demoClient();
  if (!client) client = createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
  return client;
}
