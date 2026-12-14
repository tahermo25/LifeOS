"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { todayIn } from "@/lib/dates";
import { demoProfile, demoSubscribe } from "@/lib/demo/client";
import type { Profile } from "@/lib/types";
import { AppShell } from "./app-shell";
import { OnboardingWizard } from "./onboarding";
import { ProfileProvider, useT } from "./providers";
import { Button, PageLoading } from "./ui";

/** Demo data exists only in the browser: render nothing until hydrated (server snapshot = null). */
function useDemoProfile(): Profile | null {
  return useSyncExternalStore(demoSubscribe, () => demoProfile() as unknown as Profile, () => null);
}

export function DemoApp({ children }: { children: ReactNode }) {
  const profile = useDemoProfile();
  const router = useRouter();
  const needsOnboarding = !!profile && !profile.onboarded_at;
  useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding");
  }, [needsOnboarding, router]);
  if (!profile || needsOnboarding) return <PageLoading />;
  return (
    <ProfileProvider initial={profile} serverToday={todayIn(profile.timezone)} email="demo" demo>
      <AppShell>{children}</AppShell>
    </ProfileProvider>
  );
}

export function DemoOnboarding() {
  const profile = useDemoProfile();
  const router = useRouter();
  const done = !!profile?.onboarded_at;
  useEffect(() => {
    if (done) router.replace("/");
  }, [done, router]);
  if (!profile || done) return <PageLoading />;
  return <OnboardingWizard profile={profile} />;
}

export function StartDemoButton() {
  const t = useT();
  const router = useRouter();
  return (
    <Button
      variant="primary"
      className="w-full"
      onClick={() => {
        document.cookie = "lifeos_demo=1; path=/; max-age=31536000; samesite=lax";
        router.replace("/onboarding");
        router.refresh();
      }}
    >
      {t("demo.try")}
    </Button>
  );
}
