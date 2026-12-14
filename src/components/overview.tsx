"use client";

import { AlertTriangle, CalendarCheck, CheckCircle2, Circle, Flag } from "lucide-react";
import Link from "next/link";
import { addDays, diffDays, formatDay, startOfWeek } from "@/lib/dates";
import { useAreas, useCheckins, useMilestones } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { isDone, ruleOn } from "@/lib/progress";
import { GOAL_LEVELS } from "@/lib/types";
import { useHabitStats } from "@/lib/use-habit-stats";
import { ProgressDisplay, useGoalProgressMap } from "./goals";
import { useLang, useProfile, useT } from "./providers";
import { Badge, Card, ColorDot, ErrorBox, PageLoading, ProgressBar, cx } from "./ui";

export function Overview() {
  const t = useT();
  const lang = useLang();
  const { profile, today } = useProfile();
  const { goals, map, isPending, error } = useGoalProgressMap();
  const milestones = useMilestones();
  const areas = useAreas();
  const stats = useHabitStats(7);
  const checkins = useCheckins(addDays(today, -7), today);

  if (isPending || stats.isPending || checkins.isPending || milestones.isPending) return <PageLoading />;
  const err = error || stats.error || checkins.error || milestones.error;
  if (err) return <ErrorBox error={err} onRetry={() => (goals.refetch(), stats.refetch(), checkins.refetch(), milestones.refetch())} />;

  const areaById = new Map((areas.data ?? []).map((a) => [a.id, a]));
  const open = (goals.data ?? []).filter((g) => !g.archived_at && g.status !== "completed" && g.status !== "abandoned");
  const todayRow = checkins.data?.find((c) => c.checkin_date === today);

  // ---- priorities
  const dueHabits = stats.habits.filter((h) => stats.due(h.id));
  const dailyGoals = open.filter((g) => g.level === "daily" && (!g.target_date || g.target_date >= today));
  const weeklyGoals = open.filter((g) => g.level === "weekly");

  // ---- progress
  const headline = open
    .filter((g) => g.level === "vision" || g.level === "annual" || g.level === "quarterly")
    .sort((a, b) => GOAL_LEVELS.indexOf(a.level) - GOAL_LEVELS.indexOf(b.level) || a.priority - b.priority)
    .slice(0, 8);
  const weekHabits = stats.habits
    .filter((h) => h.status === "active")
    .map((h) => ({ h, w: stats.week(h.id) }))
    .filter((x) => x.w && x.w.target > 0);

  // ---- attention
  const overdue = open.filter((g) => g.target_date && g.target_date < today);
  const dueSoon = (milestones.data ?? []).filter((m) => !m.completed_at && m.due_date && m.due_date <= addDays(today, 7)).filter((m) => open.some((g) => g.id === m.goal_id));
  const weekEnd = addDays(startOfWeek(today, profile.week_starts_on), 6);
  const daysLeft = diffDays(weekEnd, today); // days after today
  // Only "X times per week" habits can fall behind pace; daily misses are not flagged.
  const behind = weekHabits.filter(({ h, w }) => {
    const rule = ruleOn(h, stats.versions, today);
    if (rule.schedule !== "weekly_count") return false;
    const doneToday = isDone(stats.logs.get(h.id)?.get(today), rule);
    const remaining = w!.target - w!.done;
    return remaining > 0 && remaining > daysLeft + (doneToday ? 0 : 1);
  });
  const recorded = new Set((checkins.data ?? []).map((c) => c.checkin_date));
  const missing = Array.from({ length: 7 }, (_, i) => addDays(today, -(i + 1))).filter((d) => d >= (profile.onboarded_at ?? "").slice(0, 10) && !recorded.has(d));
  const attentionCount = overdue.length + dueSoon.length + behind.length + (missing.length ? 1 : 0);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-muted">{formatDay(today, lang)}</p>
        <h1 className="text-2xl font-semibold tracking-tight" dir="auto">
          {t("overview.greeting")}
          {profile.display_name ? `، ${profile.display_name}` : ""}
        </h1>
      </div>

      {/* 1. priorities */}
      <Card title={t("overview.priorities")}>
        <Link
          href="/checkin"
          className={cx(
            "mb-4 flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors",
            todayRow?.status === "complete" ? "border-success/40 bg-success/10" : "border-accent/40 bg-accent/10 hover:bg-accent/15",
          )}
        >
          <span className="flex items-center gap-2.5 text-sm font-medium">
            {todayRow?.status === "complete" ? <CheckCircle2 className="size-5 text-success" /> : <CalendarCheck className="size-5 text-accent" />}
            {todayRow?.status === "complete" ? t("overview.checkinDone") : todayRow ? t("overview.checkinDraft") : t("overview.checkinNone")}
          </span>
          {todayRow?.status !== "complete" && (
            // Visual button only: the whole row is already the link, and <button> may not be nested in <a>.
            <span className="inline-flex h-8 shrink-0 items-center rounded-lg bg-accent px-3 text-sm font-medium text-white">{t("overview.openCheckin")}</span>
          )}
        </Link>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-faint">{t("overview.habitsToday")}</p>
            {dueHabits.length === 0 ? (
              <p className="text-sm text-faint">{t("overview.noneToday")}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {dueHabits.map((h) => {
                  const done = isDone(stats.logs.get(h.id)?.get(today), ruleOn(h, stats.versions, today));
                  return (
                    <li key={h.id} className="flex items-center gap-2 text-sm">
                      {done ? <CheckCircle2 className="size-4 text-accent" /> : <Circle className="size-4 text-faint" />}
                      <span className={done ? "text-faint line-through" : ""} dir="auto">
                        {h.name}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-faint">{t("overview.weeklyTargets")}</p>
            {dailyGoals.length + weeklyGoals.length === 0 ? (
              <p className="text-sm text-faint">—</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {[...dailyGoals, ...weeklyGoals].map((g) => (
                  <li key={g.id}>
                    <Link href={`/goals/${g.id}`} className="flex items-center gap-2 text-sm hover:text-accent">
                      <Flag className="size-3.5 text-faint" />
                      <span dir="auto">{g.title}</span>
                      <Badge className="ms-auto">{t(`level.${g.level}` as DictKey)}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* 2. progress */}
        <Card title={t("overview.progress")} className="lg:col-span-3">
          {headline.length === 0 ? (
            <p className="text-sm text-faint">—</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {headline.map((g) => {
                const a = g.life_area_id ? areaById.get(g.life_area_id) : undefined;
                return (
                  <li key={g.id}>
                    <Link href={`/goals/${g.id}`} className="group block">
                      <div className="mb-1.5 flex items-center gap-2">
                        {a && <ColorDot color={a.color} />}
                        <span className="line-clamp-1 text-sm font-medium group-hover:text-accent" dir="auto">
                          {g.title}
                        </span>
                      </div>
                      {map.get(g.id) && <ProgressDisplay p={map.get(g.id)!} compact />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {weekHabits.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="mb-3 text-xs font-medium text-faint">
                {t("nav.habits")} · {t("common.thisWeek")}
              </p>
              <ul className="grid gap-3 sm:grid-cols-2">
                {weekHabits.map(({ h, w }) => (
                  <li key={h.id}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="truncate" dir="auto">
                        {h.name}
                      </span>
                      <span className="tabular-nums text-muted">
                        {w!.done}/{w!.target}
                      </span>
                    </div>
                    <ProgressBar value={Math.min(100, (w!.done / w!.target) * 100)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        {/* 3. attention */}
        <Card title={t("overview.attention")} className="lg:col-span-2">
          {attentionCount === 0 ? (
            <p className="text-sm text-muted">{t("overview.allClear")}</p>
          ) : (
            <div className="flex flex-col gap-4 text-sm">
              {overdue.length > 0 && (
                <AttentionGroup title={t("overview.overdue")}>
                  {overdue.map((g) => (
                    <Link key={g.id} href={`/goals/${g.id}`} className="flex justify-between gap-2 hover:text-accent">
                      <span dir="auto">{g.title}</span>
                      <span className="shrink-0 text-xs text-warn" dir="ltr">
                        {g.target_date}
                      </span>
                    </Link>
                  ))}
                </AttentionGroup>
              )}
              {dueSoon.length > 0 && (
                <AttentionGroup title={t("overview.dueSoon")}>
                  {dueSoon.map((m) => (
                    <Link key={m.id} href={`/goals/${m.goal_id}`} className="flex justify-between gap-2 hover:text-accent">
                      <span dir="auto">{m.title}</span>
                      <span className={cx("shrink-0 text-xs", m.due_date! < today ? "text-warn" : "text-faint")} dir="ltr">
                        {m.due_date}
                      </span>
                    </Link>
                  ))}
                </AttentionGroup>
              )}
              {behind.length > 0 && (
                <AttentionGroup title={t("overview.behind")}>
                  {behind.map(({ h, w }) => (
                    <Link key={h.id} href="/habits" className="flex justify-between gap-2 hover:text-accent">
                      <span dir="auto">{h.name}</span>
                      <span className="text-xs text-faint">
                        {w!.done}/{w!.target}
                      </span>
                    </Link>
                  ))}
                </AttentionGroup>
              )}
              {missing.length > 0 && (
                <AttentionGroup title={t("overview.missingDays")}>
                  <div className="flex flex-wrap gap-1.5">
                    {missing.map((d) => (
                      <Link key={d} href={`/checkin?date=${d}`} className="rounded-md bg-surface-2 px-2 py-1 text-xs text-muted hover:text-fg" dir="ltr">
                        {d.slice(5)}
                      </Link>
                    ))}
                  </div>
                </AttentionGroup>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function AttentionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-faint">
        <AlertTriangle className="size-3.5" /> {title}
      </p>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}
