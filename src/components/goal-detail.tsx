"use client";

import { Archive, ArchiveRestore, ArrowRight, Check, Link2, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatNumber } from "@/lib/dates";
import { keys, sb, useAreas, useGoalHabits, useMilestones, useProgressLog, useWrite } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { GOAL_LEVELS, type Goal, type GoalLevel } from "@/lib/types";
import { useHabitStats } from "@/lib/use-habit-stats";
import { GoalFormModal, type GoalDraft } from "./goal-form";
import { ProgressDisplay, statusTone, useGoalProgressMap } from "./goals";
import { useProfile, useT } from "./providers";
import { Badge, Button, Card, ColorDot, ConfirmDialog, ErrorBox, Field, Input, PageLoading, Select } from "./ui";

export function GoalDetail({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const { today } = useProfile();
  const { goals, map, isPending, error } = useGoalProgressMap();
  const areas = useAreas();
  const milestones = useMilestones();
  const links = useGoalHabits();
  const stats = useHabitStats(28);
  const log = useProgressLog(id);
  const [draft, setDraft] = useState<GoalDraft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newMs, setNewMs] = useState({ title: "", due: "" });
  const [newVal, setNewVal] = useState({ value: "", note: "", date: today });
  const [linkHabit, setLinkHabit] = useState("");

  const goal = goals.data?.find((g) => g.id === id);

  const archive = useWrite(() => sb().from("goals").update({ archived_at: goal?.archived_at ? null : new Date().toISOString() }).eq("id", id), [keys.goals]);
  const setStatus = useWrite((status: Goal["status"]) => sb().from("goals").update({ status }).eq("id", id), [keys.goals]);
  const del = useWrite(() => sb().from("goals").delete().eq("id", id), [keys.goals, keys.milestones, keys.goalHabits]);
  const addMs = useWrite(
    (m: { title: string; due: string }) =>
      sb()
        .from("goal_milestones")
        .insert({ goal_id: id, title: m.title, due_date: m.due || null, sort_order: (milestones.data?.filter((x) => x.goal_id === id).length ?? 0) + 1 }),
    [keys.milestones],
  );
  const toggleMs = useWrite((m: { id: string; done: boolean }) => sb().from("goal_milestones").update({ completed_at: m.done ? new Date().toISOString() : null }).eq("id", m.id), [keys.milestones]);
  const delMs = useWrite((msId: string) => sb().from("goal_milestones").delete().eq("id", msId), [keys.milestones]);
  const record = useWrite(
    async (v: { value: number; note: string; date: string }) => {
      const r = await sb().from("goal_progress_log").insert({ goal_id: id, recorded_on: v.date, value: v.value, note: v.note || null });
      if (r.error) return r;
      // current_value follows the most recent dated entry, so back-filling an old value doesn't overwrite a newer one.
      const latest = await sb().from("goal_progress_log").select("value").eq("goal_id", id).order("recorded_on", { ascending: false }).order("created_at", { ascending: false }).limit(1).single();
      if (latest.error) return latest;
      return sb().from("goals").update({ current_value: latest.data.value }).eq("id", id);
    },
    [keys.goals, keys.progressLog(id)],
  );
  const link = useWrite((habitId: string) => sb().from("goal_habits").insert({ goal_id: id, habit_id: habitId }), [keys.goalHabits]);
  const unlink = useWrite((habitId: string) => sb().from("goal_habits").delete().eq("goal_id", id).eq("habit_id", habitId), [keys.goalHabits]);

  if (isPending) return <PageLoading />;
  if (error) return <ErrorBox error={error} />;
  if (!goal)
    return (
      <div className="py-20 text-center text-muted">
        404 ·{" "}
        <Link href="/goals" className="text-accent">
          {t("goals.title")}
        </Link>
      </div>
    );

  const area = areas.data?.find((a) => a.id === goal.life_area_id);
  const parent = goals.data?.find((g) => g.id === goal.parent_id);
  const kids = goals.data?.filter((g) => g.parent_id === id) ?? [];
  const ms = milestones.data?.filter((m) => m.goal_id === id) ?? [];
  const linked = links.data?.filter((l) => l.goal_id === id).map((l) => l.habit_id) ?? [];
  const valued = ["numeric", "financial", "percentage"].includes(goal.measurement_type);
  const nextLevel: GoalLevel = GOAL_LEVELS[Math.min(GOAL_LEVELS.indexOf(goal.level) + 1, GOAL_LEVELS.length - 1)];
  const combined = linked.length ? stats.combined(linked) : null;

  return (
    <>
      <Link href="/goals" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowRight className="size-4 ltr:rotate-180" /> {t("goals.title")}
      </Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Badge>{t(`level.${goal.level}` as DictKey)}</Badge>
            <Badge tone={statusTone(goal.status)}>{t(`status.${goal.status}` as DictKey)}</Badge>
            <Badge>{t(`priority.${goal.priority}` as DictKey)}</Badge>
            {area && (
              <Badge>
                <ColorDot color={area.color} /> {area.name}
              </Badge>
            )}
            {goal.archived_at && <Badge tone="warn">{t("common.archived")}</Badge>}
          </div>
          <h1 className="text-2xl font-semibold leading-tight" dir="auto">
            {goal.title}
          </h1>
          {parent && (
            <Link href={`/goals/${parent.id}`} className="mt-1 block text-sm text-muted hover:text-accent" dir="auto">
              ↑ {parent.title}
            </Link>
          )}
          <p className="mt-1 text-xs text-faint" dir="ltr">
            {goal.start_date ?? "…"} → {goal.target_date ?? "…"}
          </p>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={() => setDraft(goal)} aria-label={t("common.edit")}>
            <Pencil className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => archive.mutate(undefined)} aria-label={t("common.archive")}>
            {goal.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setConfirmDelete(true)} aria-label={t("common.delete")}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card title={t("overview.progress")}>
            {map.get(id) && <ProgressDisplay p={map.get(id)!} />}
            {goal.status !== "completed" ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={() => setStatus.mutate("completed")}>
                  <Check className="size-4" /> {t("status.completed")}
                </Button>
                {goal.status === "not_started" && (
                  <Button size="sm" onClick={() => setStatus.mutate("active")}>
                    {t("status.active")}
                  </Button>
                )}
              </div>
            ) : (
              <Button size="sm" className="mt-4" onClick={() => setStatus.mutate("active")}>
                {t("checkin.reopen")}
              </Button>
            )}
            {goal.description && (
              <p className="mt-4 whitespace-pre-wrap text-sm text-muted" dir="auto">
                {goal.description}
              </p>
            )}
          </Card>

          {valued && (
            <Card title={t("goals.updateValue")}>
              <form
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = Number(newVal.value);
                  if (newVal.value === "" || !Number.isFinite(v)) return;
                  record.mutate({ value: v, note: newVal.note, date: newVal.date }, { onSuccess: () => setNewVal({ value: "", note: "", date: today }) });
                }}
              >
                <Field label={t("common.value")} className="w-32">
                  <Input type="number" step="any" value={newVal.value} onChange={(e) => setNewVal({ ...newVal, value: e.target.value })} required />
                </Field>
                <Field label={t("common.date")} className="w-40">
                  <Input type="date" value={newVal.date} max={today} onChange={(e) => setNewVal({ ...newVal, date: e.target.value })} required />
                </Field>
                <Field label={t("common.notes")} className="min-w-40 flex-1">
                  <Input value={newVal.note} maxLength={2000} onChange={(e) => setNewVal({ ...newVal, note: e.target.value })} />
                </Field>
                <Button type="submit" variant="primary" loading={record.isPending}>
                  {t("common.save")}
                </Button>
              </form>
              {log.data && log.data.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-medium text-faint">{t("goals.history")}</p>
                  <ul className="divide-y divide-line text-sm">
                    {log.data.map((l) => (
                      <li key={l.id} className="flex gap-3 py-1.5">
                        <span className="w-24 shrink-0 text-faint" dir="ltr">
                          {l.recorded_on}
                        </span>
                        <span className="w-24 shrink-0 font-medium tabular-nums" dir="ltr">
                          {formatNumber(Number(l.value))} {goal.currency ?? goal.unit ?? (goal.measurement_type === "percentage" ? "%" : "")}
                        </span>
                        <span className="text-muted" dir="auto">
                          {l.note}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          )}

          <Card title={t("goals.milestones")}>
            <ul className="flex flex-col gap-1">
              {ms.map((m) => (
                <li key={m.id} className="group flex items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-surface-2">
                  <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={!!m.completed_at} onChange={(e) => toggleMs.mutate({ id: m.id, done: e.target.checked })} />
                  <span className={`flex-1 text-sm ${m.completed_at ? "text-faint line-through" : ""}`} dir="auto">
                    {m.title}
                  </span>
                  {m.due_date && (
                    <span className={`text-xs ${!m.completed_at && m.due_date < today ? "text-warn" : "text-faint"}`} dir="ltr">
                      {m.due_date}
                    </span>
                  )}
                  <button className="p-1 text-faint opacity-0 hover:text-danger group-hover:opacity-100 focus:opacity-100" onClick={() => delMs.mutate(m.id)} aria-label={t("common.delete")}>
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newMs.title.trim()) return;
                addMs.mutate({ title: newMs.title.trim(), due: newMs.due }, { onSuccess: () => setNewMs({ title: "", due: "" }) });
              }}
            >
              <Input className="min-w-40 flex-1" placeholder={t("goals.addMilestone")} value={newMs.title} maxLength={200} onChange={(e) => setNewMs({ ...newMs, title: e.target.value })} />
              <Input type="date" className="w-40" value={newMs.due} onChange={(e) => setNewMs({ ...newMs, due: e.target.value })} />
              <Button type="submit" loading={addMs.isPending}>
                <Plus className="size-4" />
              </Button>
            </form>
          </Card>

          {goal.notes && (
            <Card title={t("common.notes")}>
              <p className="whitespace-pre-wrap text-sm text-muted" dir="auto">
                {goal.notes}
              </p>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Card
            title={t("goals.subgoals")}
            action={
              <Button size="sm" variant="ghost" onClick={() => setDraft({ parent_id: id, level: nextLevel, life_area_id: goal.life_area_id })}>
                <Plus className="size-4" />
              </Button>
            }
          >
            {kids.length === 0 ? (
              <p className="text-sm text-faint">—</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {kids.map((k) => (
                  <li key={k.id}>
                    <Link href={`/goals/${k.id}`} className="block rounded-lg border border-line p-2.5 hover:border-accent/50">
                      <p className="text-sm font-medium" dir="auto">
                        {k.title}
                      </p>
                      <div className="mt-1.5">{map.get(k.id) && <ProgressDisplay p={map.get(k.id)!} compact />}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("goals.linkedHabits")}>
            {combined && (
              <p className="mb-3 text-xs text-muted">
                {t("goals.habitAdherence")}: <span className="font-medium text-fg">{combined.pct === null ? "—" : `${combined.pct}%`}</span> ({combined.done}/{combined.opportunities})
              </p>
            )}
            <ul className="flex flex-col gap-1.5">
              {linked.map((hid) => {
                const h = stats.habits.find((x) => x.id === hid);
                if (!h) return null;
                const a = stats.adherence(hid);
                return (
                  <li key={hid} className="flex items-center gap-2 text-sm">
                    <span className="flex-1" dir="auto">
                      {h.name}
                    </span>
                    <span className="text-xs text-muted">{a.pct === null ? "—" : `${a.pct}%`}</span>
                    <button onClick={() => unlink.mutate(hid)} className="p-1 text-faint hover:text-danger" aria-label={t("common.delete")}>
                      <X className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 flex gap-2">
              <Select value={linkHabit} onChange={(e) => setLinkHabit(e.target.value)}>
                <option value="">{t("goals.linkHabit")}</option>
                {stats.habits
                  .filter((h) => h.status !== "archived" && !linked.includes(h.id))
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
              </Select>
              <Button disabled={!linkHabit} onClick={() => link.mutate(linkHabit, { onSuccess: () => setLinkHabit("") })} aria-label={t("goals.linkHabit")}>
                <Link2 className="size-4" />
              </Button>
            </div>
            <p className="mt-3 text-xs text-faint">{t("goals.linkedLater")}</p>
          </Card>
        </div>
      </div>

      <GoalFormModal draft={draft} onClose={() => setDraft(null)} onSaved={(nid) => router.push(`/goals/${nid}`)} />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        body={t("goals.deleteWarn")}
        loading={del.isPending}
        onConfirm={() =>
          del.mutate(undefined, {
            onSuccess: () => {
              setConfirmDelete(false);
              router.replace("/goals");
            },
          })
        }
      />
    </>
  );
}
