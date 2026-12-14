"use client";

import { ChevronLeft, Flag, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAreas, useGoalHabits, useGoals, useMilestones } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { goalProgress, type GoalProgress } from "@/lib/progress";
import { GOAL_LEVELS, type Goal, type GoalLevel, type LifeArea } from "@/lib/types";
import { useHabitStats } from "@/lib/use-habit-stats";
import { GoalFormModal, type GoalDraft } from "./goal-form";
import { useProfile, useT } from "./providers";
import { Badge, Button, ColorDot, EmptyState, ErrorBox, PageHeader, PageLoading, ProgressBar, Select, Toggle, cx } from "./ui";

export function ProgressDisplay({ p, compact }: { p: GoalProgress; compact?: boolean }) {
  const t = useT();
  if (p.kind === "percent")
    return (
      <div className="flex items-center gap-3">
        <ProgressBar value={p.pct} className="flex-1" />
        <span className="shrink-0 text-xs tabular-nums text-muted" dir="ltr">
          {p.pct}%{!compact && p.label ? ` · ${p.label}` : ""}
        </span>
      </div>
    );
  if (p.kind === "milestones")
    return (
      <div className="flex items-center gap-3">
        <ProgressBar value={p.pct} className="flex-1" />
        <span className="shrink-0 text-xs tabular-nums text-muted">
          {p.done}/{p.total} {t("goals.milestones")}
        </span>
      </div>
    );
  if (p.kind === "children")
    return (
      <p className="text-xs text-muted">
        {p.done}/{p.total} {t("goals.childrenDone")}
      </p>
    );
  return <p className="text-xs text-faint">{t("goals.noMeasure")}</p>;
}

export function statusTone(s: Goal["status"]) {
  return s === "completed" ? "success" : s === "active" ? "accent" : s === "on_hold" ? "warn" : "neutral";
}

/** Shared goal-progress computation for lists. */
export function useGoalProgressMap() {
  const goals = useGoals();
  const ms = useMilestones();
  const links = useGoalHabits();
  const stats = useHabitStats(28);
  const map = useMemo(() => {
    const out = new Map<string, GoalProgress>();
    for (const g of goals.data ?? []) {
      const kids = (goals.data ?? []).filter((c) => c.parent_id === g.id);
      const habitIds = (links.data ?? []).filter((l) => l.goal_id === g.id).map((l) => l.habit_id);
      out.set(g.id, goalProgress(g, ms.data ?? [], kids, habitIds.length ? stats.combined(habitIds) : null));
    }
    return out;
  }, [goals.data, ms.data, links.data, stats]);
  return { goals, map, isPending: goals.isPending || ms.isPending, error: goals.error || ms.error };
}

export function GoalsView() {
  const t = useT();
  const { today } = useProfile();
  const areas = useAreas();
  const { goals, map, isPending, error } = useGoalProgressMap();
  const [area, setArea] = useState("");
  const [status, setStatus] = useState<"open" | "all" | "completed">("open");
  const [showArchived, setShowArchived] = useState(false);
  const [draft, setDraft] = useState<GoalDraft | null>(null);

  if (isPending) return <PageLoading />;
  if (error) return <ErrorBox error={error} onRetry={() => goals.refetch()} />;

  const areaById = new Map((areas.data ?? []).map((a) => [a.id, a]));
  const visible = (goals.data ?? []).filter(
    (g) =>
      (showArchived || !g.archived_at) &&
      (!area || g.life_area_id === area) &&
      (status === "all" || (status === "completed" ? g.status === "completed" : g.status !== "completed" && g.status !== "abandoned")),
  );
  const visibleIds = new Set(visible.map((g) => g.id));
  // Roots: goals whose parent is not visible.
  const roots = visible.filter((g) => !g.parent_id || !visibleIds.has(g.parent_id));
  const childrenOf = (id: string) => visible.filter((g) => g.parent_id === id);

  return (
    <>
      <PageHeader
        title={t("goals.title")}
        actions={
          <Button variant="primary" onClick={() => setDraft({})}>
            <Plus className="size-4" /> {t("goals.new")}
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Select className="w-auto" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">
            {t("common.all")} — {t("common.area")}
          </option>
          {areas.data?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="open">{t("status.active")}</option>
          <option value="completed">{t("status.completed")}</option>
          <option value="all">{t("common.all")}</option>
        </Select>
        <Toggle checked={showArchived} onChange={setShowArchived} label={<span className="text-xs text-muted">{t("common.showArchived")}</span>} />
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<Flag className="size-8" />} title={t("goals.empty")}>
          <Button variant="primary" onClick={() => setDraft({ level: "vision" })}>
            <Plus className="size-4" /> {t("goals.new")}
          </Button>
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {GOAL_LEVELS.map((level) => {
            const items = roots.filter((g) => g.level === level);
            if (!items.length) return null;
            return (
              <section key={level}>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">{t(`level.${level}` as DictKey)}</h2>
                <div className="flex flex-col gap-2">
                  {items.map((g) => (
                    <GoalNode key={g.id} goal={g} depth={0} childrenOf={childrenOf} map={map} areaById={areaById} today={today} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      <GoalFormModal draft={draft} onClose={() => setDraft(null)} />
    </>
  );
}

function GoalNode({
  goal,
  depth,
  childrenOf,
  map,
  areaById,
  today,
}: {
  goal: Goal;
  depth: number;
  childrenOf: (id: string) => Goal[];
  map: Map<string, GoalProgress>;
  areaById: Map<string, LifeArea>;
  today: string;
}) {
  const t = useT();
  const kids = childrenOf(goal.id);
  const a = goal.life_area_id ? areaById.get(goal.life_area_id) : undefined;
  const overdue = goal.target_date && goal.target_date < today && goal.status !== "completed" && goal.status !== "abandoned";
  return (
    <div className={cx(depth > 0 && "ms-4 border-s border-line ps-3")}>
      <Link href={`/goals/${goal.id}`} className={cx("group block rounded-xl border border-line bg-surface-1 p-3.5 transition-colors hover:border-accent/50", goal.archived_at && "opacity-60")}>
        <div className="flex items-start gap-2">
          {a && <ColorDot color={a.color} className="mt-1.5" />}
          <p className="min-w-0 flex-1 font-medium leading-snug" dir="auto">
            {goal.title}
          </p>
          <ChevronLeft className="size-4 shrink-0 text-faint ltr:rotate-180" />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {depth > 0 && <Badge>{t(`level.${goal.level as GoalLevel}` as DictKey)}</Badge>}
          <Badge tone={statusTone(goal.status)}>{t(`status.${goal.status}` as DictKey)}</Badge>
          {goal.priority === 1 && <Badge tone="danger">{t("priority.1")}</Badge>}
          {goal.target_date && (
            <Badge tone={overdue ? "warn" : "neutral"}>
              <span dir="ltr">{goal.target_date}</span>
            </Badge>
          )}
        </div>
        <div className="mt-2.5">{map.get(goal.id) && <ProgressDisplay p={map.get(goal.id)!} compact />}</div>
      </Link>
      {kids.length > 0 && (
        <div className="mt-2 flex flex-col gap-2">
          {kids.map((k) => (
            <GoalNode key={k.id} goal={k} depth={depth + 1} childrenOf={childrenOf} map={map} areaById={areaById} today={today} />
          ))}
        </div>
      )}
    </div>
  );
}
