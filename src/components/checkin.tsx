"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, Settings2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, daysBetween, formatDay, startOfWeek, type ISODate } from "@/lib/dates";
import { sb, useCheckin, useHabitLogs, useHabits, useHabitVersions, useMetrics, useMetricValues, usePrayer } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { isDone, isScheduledDay, ruleOn } from "@/lib/progress";
import { useSaver } from "@/lib/saver";
import { PRAYERS, REFLECTION_FIELDS, type DailyCheckin, type Habit, type HabitLog, type HabitVersion, type Metric, type MetricValue, type PrayerLog, type PrayerName, type PrayerState, type ReflectionField } from "@/lib/types";
import { useLang, useProfile, useT } from "./providers";
import { Badge, Button, Card, ErrorBox, Input, PageLoading, SaveIndicator, Scale, Textarea, Toggle, cx } from "./ui";

type Form = Pick<DailyCheckin, "mood" | "energy" | "focus" | "sleep_hours" | "status"> & Partial<Record<ReflectionField, string>>;

const REFLECTION_LABEL: Record<ReflectionField, DictKey> = {
  happened: "checkin.happened",
  went_well: "checkin.wentWell",
  problems: "checkin.problems",
  on_mind: "checkin.onMind",
  learned: "checkin.learned",
  change_tomorrow: "checkin.changeTomorrow",
};

export function CheckinPage({ date }: { date: ISODate }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const { today } = useProfile();
  const go = (d: ISODate) => router.push(d === today ? "/checkin" : `/checkin?date=${d}`);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("checkin.title")}</h1>
          <p className="mt-0.5 text-sm text-muted">{formatDay(date, lang)}</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => go(addDays(date, -1))} aria-label={t("common.prev")}>
            <ChevronRight className="size-5 ltr:rotate-180" />
          </Button>
          <Input type="date" className="w-40" value={date} max={today} onChange={(e) => e.target.value && go(e.target.value)} />
          <Button variant="ghost" size="icon" disabled={date >= today} onClick={() => go(addDays(date, 1))} aria-label={t("common.next")}>
            <ChevronLeft className="size-5 ltr:rotate-180" />
          </Button>
          {date !== today && (
            <Button size="sm" onClick={() => go(today)}>
              {t("common.today")}
            </Button>
          )}
        </div>
      </div>
      {date > today ? <p className="py-10 text-center text-muted">{t("checkin.futureDay")}</p> : <CheckinDay key={date} date={date} />}
    </>
  );
}

function draftKey(uid: string, date: string) {
  return `lifeos:checkin-draft:${uid}:${date}`;
}

function CheckinDay({ date }: { date: ISODate }) {
  const { profile } = useProfile();
  const weekStart = startOfWeek(date, profile.week_starts_on);
  const checkin = useCheckin(date);
  const prayer = usePrayer(date);
  const habits = useHabits();
  const versions = useHabitVersions();
  const logs = useHabitLogs(weekStart < date ? weekStart : date, addDays(weekStart, 6));
  const metrics = useMetrics();
  const mvals = useMetricValues(date, date);

  const queries = [checkin, prayer, habits, versions, logs, metrics, mvals];
  const failed = queries.find((q) => q.error);
  if (failed) return <ErrorBox error={failed.error} onRetry={() => queries.forEach((q) => q.refetch())} />;
  if (queries.some((q) => q.isPending)) return <PageLoading />;
  return (
    <CheckinEditor
      date={date}
      weekStart={weekStart}
      row={checkin.data ?? null}
      prayerRow={prayer.data ?? null}
      habits={habits.data ?? []}
      versions={versions.data ?? []}
      logs={logs.data ?? []}
      metrics={metrics.data ?? []}
      metricValues={mvals.data ?? []}
    />
  );
}

type EditorProps = {
  date: ISODate;
  weekStart: ISODate;
  row: DailyCheckin | null;
  prayerRow: PrayerLog | null;
  habits: Habit[];
  versions: HabitVersion[];
  logs: HabitLog[];
  metrics: Metric[];
  metricValues: MetricValue[];
};

/** Local state is seeded once from the server; later refetches never clobber what is being typed. */
function CheckinEditor({ date, weekStart, row, prayerRow, habits, versions, logs, metrics, metricValues }: EditorProps) {
  const t = useT();
  const qc = useQueryClient();
  const { profile, today } = useProfile();
  const cfg = profile.checkin_config;
  const saver = useSaver();

  const serverForm: Form = {
    status: row?.status ?? "draft",
    mood: row?.mood ?? null,
    energy: row?.energy ?? null,
    focus: row?.focus ?? null,
    sleep_hours: row?.sleep_hours ?? null,
    ...Object.fromEntries(REFLECTION_FIELDS.map((k) => [k, row?.[k] ?? ""])),
  };
  // A local draft newer than the server copy (e.g. typed while offline) is restored and re-saved.
  const [restored] = useState<{ ts: number; form: Form } | null>(() => {
    try {
      const raw = localStorage.getItem(draftKey(profile.id, date));
      if (!raw) return null;
      const d = JSON.parse(raw) as { ts: number; form: Form };
      if (d.ts > (row?.updated_at ? Date.parse(row.updated_at) : 0)) return d;
      localStorage.removeItem(draftKey(profile.id, date));
    } catch {
      /* ignore corrupt draft */
    }
    return null;
  });
  const [form, setForm] = useState<Form>(() => (restored ? { ...serverForm, ...restored.form } : serverForm));
  const [rowExists, setRowExists] = useState(!!row);
  const [habitVals, setHabitVals] = useState<Record<string, string>>(() =>
    Object.fromEntries(logs.filter((l) => l.log_date === date).map((l) => [l.habit_id, String(Number(l.value))])),
  );
  const [metricVals, setMetricVals] = useState<Record<string, string>>(() => Object.fromEntries(metricValues.map((v) => [v.metric_id, String(Number(v.value))])));
  const [prayers, setPrayers] = useState<Partial<Record<PrayerName, PrayerState | null>>>(() => Object.fromEntries(PRAYERS.map((n) => [n, prayerRow?.[n] ?? null])));
  const rowEnsured = useRef(!!row);

  const markStale = () => {
    for (const k of ["daily_checkins", "habit_logs", "metric_values", "prayer_logs"]) qc.invalidateQueries({ queryKey: [k], refetchType: "none" });
  };

  useEffect(() => {
    if (restored) saveForm(form, restored.ts);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- writes

  async function ensureRow() {
    if (rowEnsured.current) return;
    const { error } = await sb().from("daily_checkins").upsert({ user_id: profile.id, checkin_date: date, status: "draft" }, { onConflict: "user_id,checkin_date", ignoreDuplicates: true });
    if (error) throw error;
    rowEnsured.current = true;
    setRowExists(true);
  }

  function saveForm(f: Form, ts = Date.now(), immediate = false) {
    try {
      localStorage.setItem(draftKey(profile.id, date), JSON.stringify({ ts, form: f }));
    } catch {
      /* storage full or disabled — cloud save still runs */
    }
    const job = async () => {
      const row = {
        user_id: profile.id,
        checkin_date: date,
        status: f.status,
        mood: f.mood,
        energy: f.energy,
        focus: f.focus,
        sleep_hours: f.sleep_hours,
        ...Object.fromEntries(REFLECTION_FIELDS.map((k) => [k, f[k]?.trim() ? f[k] : null])),
      };
      const { error } = await sb().from("daily_checkins").upsert(row, { onConflict: "user_id,checkin_date" });
      if (error) throw error;
      rowEnsured.current = true;
      setRowExists(true);
      try {
        const raw = localStorage.getItem(draftKey(profile.id, date));
        if (raw && (JSON.parse(raw) as { ts: number }).ts <= ts) localStorage.removeItem(draftKey(profile.id, date));
      } catch {}
      markStale();
    };
    if (immediate) void saver.run("checkin", job);
    else saver.schedule("checkin", job, 800);
  }

  function updateForm(patch: Partial<Form>, immediate = false) {
    const next = { ...form, ...patch };
    setForm(next);
    saveForm(next, Date.now(), immediate);
  }

  function setHabit(h: Habit, raw: string, immediate: boolean) {
    setHabitVals((v) => ({ ...v, [h.id]: raw }));
    const job = async () => {
      await ensureRow();
      const n = raw === "" ? null : Number(raw);
      if (n === null || Number.isNaN(n) || (h.measure === "boolean" && n === 0)) {
        const { error } = await sb().from("habit_logs").delete().eq("habit_id", h.id).eq("log_date", date);
        if (error) throw error;
      } else {
        const { error } = await sb().from("habit_logs").upsert({ user_id: profile.id, habit_id: h.id, log_date: date, value: Math.max(0, n) }, { onConflict: "habit_id,log_date" });
        if (error) throw error;
      }
      markStale();
    };
    if (immediate) void saver.run(`habit:${h.id}`, job);
    else saver.schedule(`habit:${h.id}`, job);
  }

  function setMetric(id: string, raw: string, immediate: boolean) {
    setMetricVals((v) => ({ ...v, [id]: raw }));
    const job = async () => {
      await ensureRow();
      const n = raw === "" ? null : Number(raw);
      if (n === null || Number.isNaN(n)) {
        const { error } = await sb().from("metric_values").delete().eq("metric_id", id).eq("value_date", date);
        if (error) throw error;
      } else {
        const { error } = await sb().from("metric_values").upsert({ user_id: profile.id, metric_id: id, value_date: date, value: n }, { onConflict: "metric_id,value_date" });
        if (error) throw error;
      }
      markStale();
    };
    if (immediate) void saver.run(`metric:${id}`, job);
    else saver.schedule(`metric:${id}`, job);
  }

  function setPrayer(name: PrayerName, state: PrayerState | null) {
    const next = { ...prayers, [name]: state };
    setPrayers(next);
    void saver.run("prayers", async () => {
      await ensureRow();
      const { error } = await sb().from("prayer_logs").upsert({ user_id: profile.id, log_date: date, ...next }, { onConflict: "user_id,log_date" });
      if (error) throw error;
      markStale();
    });
  }

  // ---------- derived lists

  const habitRows = useMemo(() => {
    const v = versions;
    const weekLogs = new Map<string, Map<ISODate, number>>();
    for (const l of logs) {
      if (!weekLogs.has(l.habit_id)) weekLogs.set(l.habit_id, new Map());
      weekLogs.get(l.habit_id)!.set(l.log_date, Number(l.value));
    }
    const rows: { habit: Habit; scheduled: boolean; week?: { done: number; target: number } }[] = [];
    for (const h of habits) {
      if (!h.show_in_checkin || h.status === "archived") continue;
      if (date < h.start_date || (h.end_date && date > h.end_date)) continue;
      const rule = ruleOn(h, v, date);
      if (rule.status !== "active") continue;
      if (rule.schedule === "weekly_count") {
        const m = weekLogs.get(h.id) ?? new Map();
        const done = daysBetween(weekStart, addDays(weekStart, 6)).filter((d) => d !== date && isDone(m.get(d), ruleOn(h, v, d))).length;
        rows.push({ habit: h, scheduled: true, week: { done, target: rule.weekly_target ?? 1 } });
      } else rows.push({ habit: h, scheduled: isScheduledDay(rule, date) });
    }
    return rows;
  }, [habits, versions, logs, date, weekStart]);


  const visibleMetrics = metrics.filter((m) => m.show_in_checkin && !m.archived_at);
  const status = !rowExists ? "none" : form.status;
  const scheduled = habitRows.filter((r) => r.scheduled);
  const unscheduled = habitRows.filter((r) => !r.scheduled);

  return (
    <div className="flex flex-col gap-4">
      {/* status bar */}
      <div className="sticky top-0 z-30 -mx-4 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-bg/90 px-4 py-2.5 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <div className="flex items-center gap-2">
          {status === "complete" ? (
            <Badge tone="success">
              <CheckCircle2 className="size-3.5" /> {t("checkin.complete")}
            </Badge>
          ) : status === "draft" ? (
            <Badge tone="accent">{t("checkin.draft")}</Badge>
          ) : (
            <Badge>
              <Circle className="size-3" /> {t("checkin.notRecorded")}
            </Badge>
          )}
          <SaveIndicator state={saver.state} />
        </div>
        <div className="flex items-center gap-2">
          <Link href="/settings#checkin" className="inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
            <Settings2 className="size-3.5" /> {t("checkin.customize")}
          </Link>
          {form.status === "complete" ? (
            <Button size="sm" onClick={() => updateForm({ status: "draft" }, true)}>
              {t("checkin.reopen")}
            </Button>
          ) : (
            <Button size="sm" variant="primary" onClick={() => updateForm({ status: "complete" }, true)}>
              <CheckCircle2 className="size-4" /> {t("checkin.markComplete")}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* habits */}
        <Card title={t("checkin.habits")} className="lg:row-span-2">
          {habitRows.length === 0 ? (
            <p className="text-sm text-faint">
              {t("checkin.noHabits")}{" "}
              <Link href="/habits" className="text-accent">
                {t("nav.habits")}
              </Link>
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {scheduled.map((r) => (
                <HabitRow key={r.habit.id} {...r} value={habitVals[r.habit.id] ?? ""} onChange={(v, imm) => setHabit(r.habit, v, imm)} />
              ))}
            </ul>
          )}
          {unscheduled.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-xs text-faint">
                {t("checkin.notScheduled")} ({unscheduled.length})
              </summary>
              <ul className="mt-2 flex flex-col gap-1.5">
                {unscheduled.map((r) => (
                  <HabitRow key={r.habit.id} {...r} value={habitVals[r.habit.id] ?? ""} onChange={(v, imm) => setHabit(r.habit, v, imm)} />
                ))}
              </ul>
            </details>
          )}
        </Card>

        {/* scales + numbers */}
        {(cfg.show_scales || cfg.show_sleep || visibleMetrics.length > 0) && (
          <Card title={t("checkin.metrics")}>
            <div className="flex flex-col gap-4">
              {cfg.show_scales && (
                <>
                  <ScaleRow label={t("checkin.howFelt")} value={form.mood} onChange={(v) => updateForm({ mood: v }, true)} emoji />
                  <ScaleRow label={t("checkin.energy")} value={form.energy} onChange={(v) => updateForm({ energy: v }, true)} />
                  <ScaleRow label={t("checkin.focus")} value={form.focus} onChange={(v) => updateForm({ focus: v }, true)} />
                </>
              )}
              {cfg.show_sleep && (
                <NumberRow
                  label={t("checkin.sleep")}
                  value={form.sleep_hours === null ? "" : String(form.sleep_hours)}
                  step={0.5}
                  min={0}
                  max={24}
                  onChange={(raw) => {
                    const n = raw === "" ? null : Math.min(24, Math.max(0, Number(raw)));
                    updateForm({ sleep_hours: n === null || Number.isNaN(n) ? null : n });
                  }}
                />
              )}
              {visibleMetrics.map((m) =>
                m.input_type === "scale" ? (
                  <ScaleRow key={m.id} label={m.name} value={metricVals[m.id] ? Number(metricVals[m.id]) : null} onChange={(v) => setMetric(m.id, v === null ? "" : String(v), true)} />
                ) : m.input_type === "boolean" ? (
                  <div key={m.id} className="flex items-center justify-between">
                    <span className="text-sm" dir="auto">
                      {m.name}
                    </span>
                    <Toggle checked={metricVals[m.id] === "1"} onChange={(v) => setMetric(m.id, v ? "1" : "", true)} />
                  </div>
                ) : (
                  <NumberRow
                    key={m.id}
                    label={`${m.name}${m.unit ? ` (${m.unit})` : ""}`}
                    value={metricVals[m.id] ?? ""}
                    step={Number(m.step) || 0.5}
                    min={m.min_value ?? undefined}
                    max={m.max_value ?? undefined}
                    onChange={(raw) => setMetric(m.id, raw, false)}
                  />
                ),
              )}
            </div>
          </Card>
        )}

        {/* prayers */}
        {cfg.show_prayers && (
          <Card title={t("checkin.prayers")}>
            <ul className="flex flex-col gap-2.5">
              {PRAYERS.map((p) => (
                <li key={p} className="flex flex-wrap items-center gap-2">
                  <span className="w-16 text-sm font-medium">{t(`prayer.${p}` as DictKey)}</span>
                  <div className="flex flex-1 flex-wrap gap-1">
                    {(["on_time", "late", "qada", "missed"] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={prayers[p] === s}
                        onClick={() => setPrayer(p, prayers[p] === s ? null : s)}
                        className={cx(
                          "h-8 rounded-lg border px-2.5 text-xs transition-colors",
                          prayers[p] === s ? (s === "on_time" ? "border-success/60 bg-success/15 text-fg" : "border-accent/60 bg-accent/12 text-fg") : "border-line bg-surface-2 text-muted hover:bg-surface-3",
                        )}
                      >
                        {t(`prayer.${s}` as DictKey)}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {/* reflection */}
      {cfg.show_reflection && (
        <Card title={t("checkin.reflection")}>
          <p className="-mt-2 mb-3 text-xs text-faint">{t("checkin.reflectionHint")}</p>
          <div className="grid gap-4 md:grid-cols-2">
            {REFLECTION_FIELDS.map((k) => (
              <label key={k} className={cx("flex flex-col gap-1.5", k === "happened" && "md:col-span-2")}>
                <span className="text-sm font-medium text-fg/90">{t(REFLECTION_LABEL[k])}</span>
                <Textarea rows={k === "happened" ? 4 : 2} maxLength={20000} value={form[k] ?? ""} onChange={(e) => updateForm({ [k]: e.target.value })} />
              </label>
            ))}
          </div>
        </Card>
      )}
      {date === today ? null : <p className="text-center text-xs text-faint">{formatDay(date, "en", "short")}</p>}
    </div>
  );
}

function HabitRow({ habit, value, onChange, week }: { habit: Habit; value: string; onChange: (v: string, immediate: boolean) => void; week?: { done: number; target: number } }) {
  const t = useT();
  const done = habit.measure === "boolean" ? value === "1" : value !== "" && (habit.kind === "reduce" ? Number(value) <= (habit.daily_target ?? 0) : Number(value) >= (habit.daily_target ?? 1));
  const weekLabel = week ? `${week.done + (done ? 1 : 0)}/${week.target} ${t("common.thisWeek")}` : null;
  if (habit.measure === "boolean")
    return (
      <li>
        <button
          type="button"
          onClick={() => onChange(done ? "" : "1", true)}
          aria-pressed={done}
          className={cx("flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-start transition-colors", done ? "border-accent/50 bg-accent/10" : "border-line bg-surface-2 hover:bg-surface-3")}
        >
          {done ? <CheckCircle2 className="size-6 shrink-0 text-accent" /> : <Circle className="size-6 shrink-0 text-faint" />}
          <span className="flex-1 text-sm font-medium" dir="auto">
            {habit.name}
          </span>
          {weekLabel && <span className="text-xs text-muted">{weekLabel}</span>}
        </button>
      </li>
    );
  return (
    <li className={cx("flex items-center gap-3 rounded-xl border px-3 py-2", done ? "border-accent/50 bg-accent/10" : "border-line bg-surface-2")}>
      {done ? <CheckCircle2 className="size-6 shrink-0 text-accent" /> : <Circle className="size-6 shrink-0 text-faint" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium" dir="auto">
          {habit.name}
        </p>
        <p className="text-xs text-faint">
          {habit.kind === "reduce" ? t("checkin.limit") : t("checkin.target")}: {habit.kind === "reduce" ? "≤" : "≥"} {habit.daily_target} {habit.unit}
          {weekLabel ? ` · ${weekLabel}` : ""}
        </p>
      </div>
      <Input type="number" inputMode="decimal" min={0} step="any" className="w-24 text-center" value={value} onChange={(e) => onChange(e.target.value, false)} aria-label={habit.name} />
    </li>
  );
}

function ScaleRow({ label, value, onChange, emoji }: { label: string; value: number | null; onChange: (v: number | null) => void; emoji?: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium" dir="auto">
        {label}
      </span>
      <Scale value={value} onChange={onChange} emoji={emoji} labels={[1, 2, 3, 4, 5].map((n) => t(`mood.${n}` as DictKey))} />
    </div>
  );
}

function NumberRow({ label, value, onChange, step, min, max }: { label: string; value: string; onChange: (v: string) => void; step: number; min?: number; max?: number }) {
  const bump = (d: number) => {
    const n = (value === "" ? 0 : Number(value)) + d;
    const c = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, Math.round(n * 100) / 100));
    onChange(String(c));
  };
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium" dir="auto">
        {label}
      </span>
      <div className="flex items-center gap-1" dir="ltr">
        <Button size="icon" variant="secondary" onClick={() => bump(-step)} aria-label="-">
          −
        </Button>
        <Input type="number" inputMode="decimal" step={step} min={min} max={max} className="w-20 text-center" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <Button size="icon" variant="secondary" onClick={() => bump(step)} aria-label="+">
          +
        </Button>
      </div>
    </div>
  );
}
