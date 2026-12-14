"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { translate, type DictKey, type Lang } from "@/lib/i18n/dict";
import { todayIn } from "@/lib/dates";
import type { Profile } from "@/lib/types";

// ---------------------------------------------------------------- i18n

const LangCtx = createContext<Lang>("ar");

export function useLang() {
  return useContext(LangCtx);
}
export function useT() {
  const lang = useContext(LangCtx);
  return useCallback((key: DictKey) => translate(lang, key), [lang]);
}

export function setPrefCookie(name: "lifeos_lang" | "lifeos_theme", value: string) {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
}

// ---------------------------------------------------------------- toasts

type Toast = { id: number; text: string; tone: "info" | "error" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

function Toasts({ items }: { items: Toast[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 md:bottom-6">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          dir="auto"
          className={`pointer-events-auto max-w-md rounded-xl border px-4 py-2.5 text-sm shadow-lg ${
            t.tone === "error" ? "border-danger/40 bg-surface-2 text-danger" : "border-line bg-surface-2 text-fg"
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- root

export function RootProviders({ lang, children }: { lang: Lang; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 2 },
          mutations: { retry: 2, retryDelay: (n) => Math.min(1000 * 2 ** n, 8000) },
        },
      }),
  );
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { id, text, tone }]);
    setTimeout(() => setToasts((x) => x.filter((t) => t.id !== id)), tone === "error" ? 6000 : 3000);
  }, []);

  return (
    <LangCtx.Provider value={lang}>
      <QueryClientProvider client={client}>
        <ToastCtx.Provider value={push}>
          {children}
          <Toasts items={toasts} />
        </ToastCtx.Provider>
      </QueryClientProvider>
    </LangCtx.Provider>
  );
}

// ---------------------------------------------------------------- profile

type ProfileCtxValue = { profile: Profile; email: string; today: string; demo: boolean; setProfile: (p: Profile) => void };
const ProfileCtx = createContext<ProfileCtxValue | null>(null);

export function useProfile() {
  const v = useContext(ProfileCtx);
  if (!v) throw new Error("useProfile outside ProfileProvider");
  return v;
}

const subscribeMinute = (onChange: () => void) => {
  const id = setInterval(onChange, 60_000);
  return () => clearInterval(id);
};

export function ProfileProvider({ initial, serverToday, email, demo = false, children }: { initial: Profile; serverToday: string; email: string; demo?: boolean; children: ReactNode }) {
  const [profile, setProfile] = useState(initial);
  // "Today" in the user's timezone. Hydration uses the exact value the server
  // rendered with (getServerSnapshot); afterwards the browser clock takes over
  // and rolls it over at midnight even if the tab stays open.
  const today = useSyncExternalStore(
    subscribeMinute,
    () => todayIn(profile.timezone),
    () => (profile.timezone === initial.timezone ? serverToday : todayIn(profile.timezone)),
  );

  // Keep the language/theme cookies (used for server-side dir/theme) in sync with the profile.
  useEffect(() => {
    const has = (k: string, v: string) => document.cookie.split("; ").includes(`${k}=${v}`);
    let changed = false;
    if (!has("lifeos_lang", profile.language)) {
      setPrefCookie("lifeos_lang", profile.language);
      changed = true;
    }
    if (!has("lifeos_theme", profile.theme)) {
      setPrefCookie("lifeos_theme", profile.theme);
      applyTheme(profile.theme);
    }
    if (changed) window.location.reload();
  }, [profile.language, profile.theme]);

  const value = useMemo(() => ({ profile, email, today, demo, setProfile }), [profile, email, today, demo]);
  return <ProfileCtx.Provider value={value}>{children}</ProfileCtx.Provider>;
}

/** Runs only after hydration (event handlers / effects). */
export function applyTheme(theme: string) {
  const root = document.documentElement.classList;
  root.remove("dark", "light", "system");
  root.add(theme === "light" || theme === "system" ? theme : "dark");
}
