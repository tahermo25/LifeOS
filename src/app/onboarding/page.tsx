import { redirect } from "next/navigation";
import { DemoOnboarding } from "@/components/demo";
import { OnboardingWizard } from "@/components/onboarding";
import { supabaseConfigured } from "@/lib/supabase/env";
import { requireProfile } from "@/lib/session";

export const metadata = { title: "Onboarding" };

export default async function Page() {
  if (!supabaseConfigured()) return <DemoOnboarding />;
  const { profile } = await requireProfile();
  if (profile.onboarded_at) redirect("/");
  return <OnboardingWizard profile={profile} />;
}
