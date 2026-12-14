"use client";

import { Archive, ArchiveRestore, Pause, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { addDays, daysBetween, startOfWeek, type ISODate } from "@/lib/dates";
import { keys, sb, useAreas, useWrite } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { habitAdherence, isDone, isScheduledDay, ruleOn } from "@/lib/progress";
import type { Habit, HabitVersion } from "@/lib/types";
import { useHabitStats } from "@/lib/use-habit-stats";
import { useProfile, useT } from "./providers";
import { Badge, Button, Card, ColorDot, ConfirmDialog, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, PageLoading, ProgressBar, Select, Textarea, Toggle, cx } from "./ui";

export function scheduleLabel(h: Pick<Habit, "schedule" | "schedule_days" | "weekly_target">, t: (k: DictKey) => string) {
  if (h.schedule === "daily") return t("habits.schedule.daily");
  if (h.schedule === "weekly_count") return `${h.weekly_target}× / ${t("common.thisWeek")}`;
  return h.schedule_days
    .slice()
    .sort()
    .map((d) => t(`weekday.${d}` as DictKey))
    .join("، ");
}

export function HabitsView() {
  const t = useT();
  const { today, profile } = useProfile();
  const stats = useHabitStats(84);
  const areas = useAreas();
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Partial<Habit> | null>(null);
  const [deleting, setDeleting] = useState<Habit | null>(null);

  const setStatus = useWrite((v: { id: string; status: Habit["status"] }) => sb().from("habits").update({ status: v.status }).eq("id", v.id), [keys.habits, keys.versions]);
  const del = useWrite((id: string) => sb().from("habits").delete().eq("id", id), [keys.habits, keys.versions, ["habit_logs"], keys.goalHabits]);

  if (stats.isPending) return <PageLoading />;
  if (stats.error) return <ErrorBox error={stats.error} onRetry={() => stats.refetch()} />;

  const list = stats.habits.filter((h) => showArchived || h.status !== "archived");
  const areaById = new Map((areas.data ?? []).map((a) => [a.id, a]));
  const from4w = addDays(today, -27);

  return (
    <>
      <PageHeader
        title={t("habits.title")}
        actions={
          <>
            <Toggle checked={showArchived} onChange={setShowArchived} label={<span className="text-xs text-muted">{t("common.showArchived")}</span>} />
            <Button variant="primary" onClick={() => setEditing({})}>
              <Plus className="size-4" /> {t("habits.new")}
            </Button>
          </>
        }
      />
      {list.length === 0 ? (
        <EmptyState icon={<Repeat className="size-8" />} title={t("habits.empty")}>
          <Button variant="primary" onClick={() => setEditing({})}>
            <Plus className="size-4" /> {t("habits.new")}
          </Button>
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((h) => {
            const logs = stats.logs.get(h.id) ?? new Map();
            const a = stats.adherence(h.id);
            const wk = stats.week(h.id);
            const area = h.life_area_id ? areaById.get(h.life_area_id) : undefined;
            return (
              <Card key={h.id} className={cx(h.status !== "active" && "opacity-70")}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {area && <ColorDot color={area.color} />}
                      <p className="font-medium" dir="auto">
                        {h.name}
                      </p>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <Badge>{scheduleLabel(h, t)}</Badge>
                      {h.measure !== "boolean" && (
                        <Badge>
                          {h.kind === "reduce" ? "≤" : "≥"} {h.daily_target} {h.unit}
                        </Badge>
                      )}
                      {h.status === "paused" && <Badge tone="warn">{t("habits.paused")}</Badge>}
                      {h.status === "archived" && <Badge tone="warn">{t("common.archived")}</Badge>}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" onClick={() => setEditing(h)} aria-label={t("common.edit")}>
                      <Pencil className="size-4" />
                    </Button>
                    {h.status !== "archived" && (
                      <Button variant="ghost" size="icon" onClick={() => setStatus.mutate({ id: h.id, status: h.status === "active" ? "paused" : "active" })} aria-label={h.status === "active" ? t("habits.pause") : t("habits.resume")}>
                        {h.status === "active" ? <Pause className="size-4" /> : <Play className="size-4" />}
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" onClick={() => setStatus.mutate({ id: h.id, status: h.status === "archived" ? "active" : "archived" })} aria-label={t("common.archive")}>
                      {h.status === "archived" ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleting(h)} aria-label={t("common.delete")}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto]">
                  <div className="flex flex-col gap-3">
                    {wk && (
                      <div>
                        <div className="mb-1 flex justify-between text-xs text-muted">
                          <span>{t("common.thisWeek")}</span>
                          <span className="tabular-nums">
                            {wk.done}/{wk.target}
                          </span>
                        </div>
                        <ProgressBar value={wk.target ? Math.min(100, (wk.done / wk.target) * 100) : 0} />
                      </div>
                    )}
                    <p className="text-xs text-muted">
                      {t("habits.adherence")} ({t("habits.last4w")}):{" "}
                      <AdherenceText habit={h} versions={stats.versions} logs={logs} from={from4w} today={today} ws={profile.week_starts_on} />
                      <span className="text-faint"> · 12w: {a.pct === null ? "—" : `${a.pct}%`}</span>
                    </p>
                  </div>
                  <Heatmap habit={h} versions={stats.versions} logs={logs} today={today} ws={profile.week_starts_on} />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <HabitForm habit={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} body={t("habits.deleteWarn")} loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })} />
    </>
  );
}

function AdherenceText({ habit, versions, logs, from, today, ws }: { habit: Habit; versions: HabitVersion[]; logs: Map<ISODate, number>; from: ISODate; today: ISODate; ws: number }) {
  const t = useT();
  const a = habitAdherence(habit, versions, logs, from, today, today, ws);
  if (a.pct === null) return <span className="text-faint">{t("habits.noOpportunities")}</span>;
  return (
    <span className="font-medium text-fg">
      {a.pct}% <span className="font-normal text-faint">({a.done}/{a.opportunities})</span>
    </span>
  );
}

function Heatmap({ habit, versions, logs, today, ws }: { habit: Habit; versions: HabitVersion[]; logs: Map<ISODate, number>; today: ISODate; ws: number }) {
  const t = useT();
  const start = startOfWeek(addDays(today, -7 * 11), ws);
  const days = daysBetween(start, addDays(startOfWeek(today, ws), 6));
  return (
    <div aria-label={t("habits.history")} className="grid grid-flow-col grid-rows-7 gap-[3px] self-end" dir="ltr">
      {days.map((d) => {
        const rule = ruleOn(habit, versions, d);
        const inRange = d >= habit.start_date && d <= today && (!habit.end_date || d <= habit.end_date);
        const done = inRange && isDone(logs.get(d), rule);
        const sched = inRange && rule.status === "active" && (rule.schedule === "weekly_count" || isScheduledDay(rule, d));
        return (
          <span
            key={d}
            title={d}
            className={cx(
              "size-2.5 rounded-[3px]",
              done ? "bg-accent" : sched && d < today && rule.schedule !== "weekly_count" ? "bg-surface-3 ring-1 ring-inset ring-line" : inRange ? "bg-surface-2" : "bg-transparent",
            )}
          />
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- form

const schema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().max(2000).nullable(),
    life_area_id: z.string().uuid().nullable(),
    kind: z.enum(["build", "reduce"]),
    measure: z.enum(["boolean", "count", "minutes", "numeric"]),
    unit: z.string().max(30).nullable(),
    schedule: z.enum(["daily", "weekdays", "weekly_count"]),
    schedule_days: z.array(z.number().int().min(0).max(6)),
    weekly_target: z.number().int().min(1).max(7).nullable(),
    daily_target: z.number().min(0).nullable(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    reminder_enabled: z.boolean(),
    reminder_time: z.string().nullable(),
    show_in_checkin: z.boolean(),
  })
  .refine((h) => h.schedule !== "weekdays" || h.schedule_days.length > 0, { path: ["schedule_days"], message: "pick at least one day" })
  .refine((h) => h.schedule !== "weekly_count" || h.weekly_target !== null, { path: ["weekly_target"], message: "required" })
  .refine((h) => h.measure === "boolean" || h.daily_target !== null, { path: ["daily_target"], message: "required" })
  .refine((h) => !h.end_date || h.end_date >= h.start_date, { path: ["end_date"], message: "before start" });

export function HabitForm({ habit, onClose }: { habit: Partial<Habit> | null; onClose: () => void }) {
  if (!habit) return null;
  return <HabitFormInner key={habit.id ?? "new"} habit={habit} onClose={onClose} />;
}

function HabitFormInner({ habit, onClose }: { habit: Partial<Habit>; onClose: () => void }) {
  const t = useT();
  const { today, profile } = useProfile();
  const areas = useAreas();
  const [h, setH] = useState<Partial<Habit>>(() => ({ kind: "build", measure: "boolean", schedule: "daily", schedule_days: [], weekly_target: 3, start_date: today, show_in_checkin: true, reminder_enabled: false, ...habit }));
  const [err, setErr] = useState<string | null>(null);

  const save = useWrite(
    (row: z.infer<typeof schema>) => (h.id ? sb().from("habits").update(row).eq("id", h.id) : sb().from("habits").insert(row)),
    [keys.habits, keys.versions],
  );

  function submit() {
    const nz = (s: unknown) => (s === "" || s === undefined ? null : s);
    const parsed = schema.safeParse({
      name: h.name ?? "",
      description: nz(h.description) ?? null,
      life_area_id: nz(h.life_area_id) ?? null,
      kind: h.kind,
      measure: h.measure,
      unit: nz(h.unit) ?? null,
      schedule: h.schedule,
      schedule_days: h.schedule === "weekdays" ? h.schedule_days ?? [] : [],
      weekly_target: h.schedule === "weekly_count" ? Number(h.weekly_target) : null,
      daily_target: h.measure === "boolean" ? null : h.daily_target === null || h.daily_target === undefined || (h.daily_target as unknown) === "" ? null : Number(h.daily_target),
      start_date: h.start_date,
      end_date: nz(h.end_date) ?? null,
      reminder_enabled: !!h.reminder_enabled,
      reminder_time: h.reminder_enabled ? nz(h.reminder_time) ?? null : null,
      show_in_checkin: h.show_in_checkin ?? true,
    });
    if (!parsed.success) return setErr(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" · "));
    save.mutate(parsed.data, { onSuccess: onClose });
  }

  const weekOrder = Array.from({ length: 7 }, (_, i) => (profile.week_starts_on + i) % 7);

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={h.id ? t("habits.edit") : t("habits.new")}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.name")} className="sm:col-span-2">
          <Input value={h.name ?? ""} maxLength={120} onChange={(e) => setH({ ...h, name: e.target.value })} autoFocus />
        </Field>
        <Field label={t("common.area")}>
          <Select value={h.life_area_id ?? ""} onChange={(e) => setH({ ...h, life_area_id: e.target.value || null })}>
            <option value="">{t("common.none")}</option>
            {areas.data
              ?.filter((a) => !a.archived_at || a.id === h.life_area_id)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t("habits.kind")}>
          <Select value={h.kind} onChange={(e) => setH({ ...h, kind: e.target.value as Habit["kind"], measure: e.target.value === "reduce" && h.measure === "boolean" ? "minutes" : h.measure })}>
            <option value="build">{t("habits.kind.build")}</option>
            <option value="reduce">{t("habits.kind.reduce")}</option>
          </Select>
        </Field>
        <Field label={t("habits.measure")}>
          <Select value={h.measure} onChange={(e) => setH({ ...h, measure: e.target.value as Habit["measure"] })}>
            {(["boolean", "count", "minutes", "numeric"] as const)
              .filter((m) => h.kind !== "reduce" || m !== "boolean")
              .map((m) => (
                <option key={m} value={m}>
                  {t(`habits.measure.${m}` as DictKey)}
                </option>
              ))}
          </Select>
        </Field>
        {h.measure !== "boolean" && (
          <div className="flex gap-2">
            <Field label={h.kind === "reduce" ? t("habits.dailyLimit") : t("habits.dailyTarget")} className="flex-1">
              <Input type="number" min={0} step="any" value={h.daily_target ?? ""} onChange={(e) => setH({ ...h, daily_target: e.target.value as unknown as number })} />
            </Field>
            <Field label={t("common.unit")} className="w-24">
              <Input value={h.unit ?? (h.measure === "minutes" ? "min" : "")} maxLength={30} onChange={(e) => setH({ ...h, unit: e.target.value })} />
            </Field>
          </div>
        )}
        <Field label={t("habits.schedule")}>
          <Select value={h.schedule} onChange={(e) => setH({ ...h, schedule: e.target.value as Habit["schedule"] })}>
            <option value="daily">{t("habits.schedule.daily")}</option>
            <option value="weekdays">{t("habits.schedule.weekdays")}</option>
            <option value="weekly_count">{t("habits.schedule.weekly_count")}</option>
          </Select>
        </Field>
        {h.schedule === "weekly_count" && (
          <Field label={t("habits.weeklyTarget")}>
            <Input type="number" min={1} max={7} value={h.weekly_target ?? ""} onChange={(e) => setH({ ...h, weekly_target: Number(e.target.value) })} />
          </Field>
        )}
        {h.schedule === "weekdays" && (
          <Field label={t("habits.days")} className="sm:col-span-2" group>
            <div className="flex flex-wrap gap-1.5">
              {weekOrder.map((d) => {
                const on = h.schedule_days?.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setH({ ...h, schedule_days: on ? h.schedule_days!.filter((x) => x !== d) : [...(h.schedule_days ?? []), d] })}
                    className={cx("h-9 rounded-lg border px-3 text-sm", on ? "border-accent bg-accent/15" : "border-line bg-surface-2 text-muted")}
                  >
                    {t(`weekday.${d}` as DictKey)}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        <Field label={t("common.startDate")}>
          <Input type="date" value={h.start_date ?? ""} onChange={(e) => setH({ ...h, start_date: e.target.value })} />
        </Field>
        <Field label={`${t("common.endDate")} (${t("common.optional")})`}>
          <Input type="date" value={h.end_date ?? ""} onChange={(e) => setH({ ...h, end_date: e.target.value })} />
        </Field>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Toggle checked={h.show_in_checkin ?? true} onChange={(v) => setH({ ...h, show_in_checkin: v })} label={t("habits.showInCheckin")} />
          <div className="flex flex-wrap items-center gap-3">
            <Toggle checked={!!h.reminder_enabled} onChange={(v) => setH({ ...h, reminder_enabled: v })} label={t("habits.reminder")} />
            {h.reminder_enabled && <Input type="time" className="w-32" value={h.reminder_time?.slice(0, 5) ?? ""} onChange={(e) => setH({ ...h, reminder_time: e.target.value })} />}
          </div>
          {h.reminder_enabled && <p className="text-xs text-faint">{t("habits.reminderNote")}</p>}
        </div>
        <Field label={t("common.description")} className="sm:col-span-2">
          <Textarea value={h.description ?? ""} maxLength={2000} onChange={(e) => setH({ ...h, description: e.target.value })} />
        </Field>
      </div>
      {h.id && <p className="mt-4 rounded-lg bg-accent/10 p-3 text-xs text-muted">{t("habits.versionNote")}</p>}
      {err && (
        <p className="mt-3 text-sm text-danger" dir="ltr">
          {err}
        </p>
      )}
    </Modal>
  );
}
