import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { DemoApp } from "@/components/demo";
import { supabaseConfigured } from "@/lib/supabase/env";
import { ProfileProvider } from "@/components/providers";
import { todayIn } from "@/lib/dates";
import { requireProfile } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // No Supabase keys → proxy only lets demo-mode users through.
  if (!supabaseConfigured()) return <DemoApp>{children}</DemoApp>;
  const { profile, email } = await requireProfile();
  if (!profile.onboarded_at) redirect("/onboarding");
  return (
    <ProfileProvider initial={profile} serverToday={todayIn(profile.timezone)} email={email}>
      <AppShell>{children}</AppShell>
    </ProfileProvider>
  );
}
