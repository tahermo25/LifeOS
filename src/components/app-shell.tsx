"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, Compass, Flag, LayoutDashboard, LogOut, Menu, NotebookPen, Repeat, Settings, Shapes, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { DictKey } from "@/lib/i18n/dict";
import { useProfile, useT } from "./providers";
import { cx } from "./ui";

type Item = { href: string; key: DictKey; icon: typeof Compass };

const DESKTOP: Item[] = [
  { href: "/", key: "nav.overview", icon: LayoutDashboard },
  { href: "/checkin", key: "nav.checkin", icon: CalendarCheck },
  { href: "/goals", key: "nav.goals", icon: Flag },
  { href: "/areas", key: "nav.areas", icon: Shapes },
  { href: "/habits", key: "nav.habits", icon: Repeat },
  { href: "/journal", key: "nav.journal", icon: NotebookPen },
  { href: "/settings", key: "nav.settings", icon: Settings },
];
const LATER: DictKey[] = ["nav.projects", "nav.skills", "nav.reviews", "nav.analytics"];

const MOBILE: Item[] = [
  { href: "/checkin", key: "nav.today", icon: CalendarCheck },
  { href: "/goals", key: "nav.goals", icon: Flag },
  { href: "/habits", key: "nav.progress", icon: TrendingUp },
  { href: "/journal", key: "nav.journal", icon: NotebookPen },
];
const MORE: Item[] = [
  { href: "/", key: "nav.overview", icon: LayoutDashboard },
  { href: "/areas", key: "nav.areas", icon: Shapes },
  { href: "/habits", key: "nav.habits", icon: Repeat },
  { href: "/settings", key: "nav.settings", icon: Settings },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

function useSignOut() {
  const router = useRouter();
  const qc = useQueryClient();
  return async () => {
    await supabaseBrowser().auth.signOut();
    qc.clear();
    router.replace("/login");
    router.refresh();
  };
}

export function AppShell({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const { profile, email, demo } = useProfile();
  const signOut = useSignOut();
  const [more, setMore] = useState(false);

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-line bg-surface-1/60 px-3 py-5 md:flex">
        <Link href="/" className="mb-6 flex items-center gap-2 px-2">
          <span className="flex size-8 items-center justify-center rounded-xl bg-accent/15 font-bold text-accent">L</span>
          <span className="text-lg font-semibold">LifeOS</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-0.5">
          {DESKTOP.map(({ href, key, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                isActive(path, href) ? "bg-accent/12 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <Icon className={cx("size-4", isActive(path, href) && "text-accent")} />
              {t(key)}
            </Link>
          ))}
          <p className="mt-6 px-3 text-[11px] font-medium uppercase tracking-wide text-faint">{t("nav.comingLater")}</p>
          {LATER.map((k) => (
            <span key={k} className="px-3 py-1.5 text-sm text-faint/70">
              {t(k)}
            </span>
          ))}
        </nav>
        <div className="border-t border-line pt-3">
          <p className="truncate px-3 text-sm font-medium" dir="auto">
            {profile.display_name || email}
          </p>
          <button onClick={signOut} className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-fg">
            <LogOut className="size-4 rtl:-scale-x-100" /> {t("nav.signout")}
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-10 lg:px-10">
        {demo && (
          <div role="note" className="mx-auto mb-4 max-w-5xl rounded-xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-xs text-fg/90">
            {t("demo.banner")}
          </div>
        )}
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface-1/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {MOBILE.map(({ href, key, icon: Icon }) => (
            <Link key={href} href={href} className={cx("flex flex-col items-center gap-1 py-2.5 text-[11px]", isActive(path, href) ? "text-accent" : "text-muted")}>
              <Icon className="size-5" />
              {t(key)}
            </Link>
          ))}
          <button onClick={() => setMore(true)} className="flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted">
            <Menu className="size-5" />
            {t("nav.more")}
          </button>
        </div>
      </nav>

      {more && (
        <div className="fixed inset-0 z-50 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-surface-1 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <span className="truncate text-sm font-medium" dir="auto">
                {profile.display_name || email}
              </span>
              <button onClick={() => setMore(false)} className="p-2 text-muted" aria-label={t("common.close")}>
                <X className="size-5" />
              </button>
            </div>
            {MORE.map(({ href, key, icon: Icon }) => (
              <Link key={href} href={href} onClick={() => setMore(false)} className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:bg-surface-2">
                <Icon className="size-5 text-muted" /> {t(key)}
              </Link>
            ))}
            <button onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-muted hover:bg-surface-2">
              <LogOut className="size-5 rtl:-scale-x-100" /> {t("nav.signout")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
