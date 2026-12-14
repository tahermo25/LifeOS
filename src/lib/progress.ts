// Progress calculations. Rules:
//  * Habit adherence counts only *scheduled opportunities* under the rule
//    (version) that was in force on each day — never all calendar days.
//  * Today counts only once it is done (no penalty for an unfinished day).
//  * The current, unfinished week of an "X times per week" habit is shown
//    separately and is not counted against adherence.
//  * Goals return a percentage only when one is meaningful; otherwise null
//    and the UI shows milestones / status instead. Unrelated measures are
//    never averaged into an overall score.

import { addDays, daysBetween, startOfWeek, weekday, type ISODate } from "./dates";
import type { Goal, Habit, HabitLog, HabitVersion, Milestone } from "./types";

export type Rule = Pick<HabitVersion, "kind" | "measure" | "schedule" | "schedule_days" | "weekly_target" | "daily_target" | "status">;

export function ruleOn(habit: Habit, versions: HabitVersion[], day: ISODate): Rule {
  // versions must be sorted ascending by effective_from
  let found: HabitVersion | undefined;
  for (const v of versions) {
    if (v.habit_id !== habit.id) continue;
    if (v.effective_from <= day) found = v;
    else break;
  }
  if (!found) found = versions.find((v) => v.habit_id === habit.id);
  return found ?? habit;
}

export function isDone(value: number | undefined, rule: Pick<Rule, "kind" | "measure" | "daily_target">): boolean {
  if (value === undefined || value === null) return false;
  if (rule.measure === "boolean") return value >= 1;
  if (rule.kind === "reduce") return value <= (rule.daily_target ?? 0);
  return value >= (rule.daily_target ?? 1);
}

export function isScheduledDay(rule: Rule, day: ISODate): boolean {
  if (rule.status !== "active") return false;
  if (rule.schedule === "daily") return true;
  if (rule.schedule === "weekdays") return rule.schedule_days.includes(weekday(day));
  return false; // weekly_count: any day may count, handled per week
}

export type Adherence = { done: number; opportunities: number; pct: number | null };

export function habitAdherence(
  habit: Habit,
  versions: HabitVersion[],
  logs: Map<ISODate, number>,
  from: ISODate,
  to: ISODate,
  today: ISODate,
  weekStartsOn: number,
): Adherence {
  const start = from > habit.start_date ? from : habit.start_date;
  let end = to < today ? to : today;
  if (habit.end_date && habit.end_date < end) end = habit.end_date;
  if (start > end) return { done: 0, opportunities: 0, pct: null };

  let done = 0;
  let opp = 0;
  const weekly = new Map<ISODate, { days: ISODate[]; rule: Rule }>();

  for (const day of daysBetween(start, end)) {
    const rule = ruleOn(habit, versions, day);
    if (rule.status !== "active") continue;
    if (rule.schedule === "weekly_count") {
      const ws = startOfWeek(day, weekStartsOn);
      const w = weekly.get(ws) ?? { days: [], rule };
      w.days.push(day);
      w.rule = rule;
      weekly.set(ws, w);
      continue;
    }
    if (!isScheduledDay(rule, day)) continue;
    const ok = isDone(logs.get(day), rule);
    if (day === today && !ok) continue;
    opp += 1;
    if (ok) done += 1;
  }

  for (const [ws, w] of weekly) {
    const weekEnd = addDays(ws, 6);
    if (weekEnd >= today) continue; // unfinished week: reported by weekProgress()
    const target = w.rule.weekly_target ?? 1;
    const prorated = Math.max(1, Math.ceil((target * w.days.length) / 7));
    const completed = w.days.filter((d) => isDone(logs.get(d), w.rule)).length;
    opp += prorated;
    done += Math.min(completed, prorated);
  }

  return { done, opportunities: opp, pct: opp > 0 ? Math.round((done / opp) * 100) : null };
}

/** Progress inside the current week: how many done vs how many expected by week end. */
export function weekProgress(
  habit: Habit,
  versions: HabitVersion[],
  logs: Map<ISODate, number>,
  today: ISODate,
  weekStartsOn: number,
): { done: number; target: number } | null {
  const rule = ruleOn(habit, versions, today);
  if (rule.status !== "active" || habit.status !== "active") return null;
  const ws = startOfWeek(today, weekStartsOn);
  const days = daysBetween(ws, addDays(ws, 6)).filter((d) => d >= habit.start_date && (!habit.end_date || d <= habit.end_date));
  if (rule.schedule === "weekly_count") {
    const done = days.filter((d) => d <= today && isDone(logs.get(d), ruleOn(habit, versions, d))).length;
    return { done, target: rule.weekly_target ?? 1 };
  }
  const sched = days.filter((d) => isScheduledDay(d <= today ? ruleOn(habit, versions, d) : rule, d));
  const done = sched.filter((d) => d <= today && isDone(logs.get(d), ruleOn(habit, versions, d))).length;
  return { done, target: sched.length };
}

/** Is the habit something to do today (scheduled, or weekly target not yet met)? */
export function dueToday(habit: Habit, versions: HabitVersion[], logs: Map<ISODate, number>, today: ISODate, weekStartsOn: number): boolean {
  if (habit.status !== "active" || today < habit.start_date || (habit.end_date && today > habit.end_date)) return false;
  const rule = ruleOn(habit, versions, today);
  if (rule.schedule === "weekly_count") {
    const wp = weekProgress(habit, versions, logs, today, weekStartsOn);
    return !!wp && (wp.done < wp.target || isDone(logs.get(today), rule));
  }
  return isScheduledDay(rule, today);
}

export function logsByHabit(logs: HabitLog[]): Map<string, Map<ISODate, number>> {
  const out = new Map<string, Map<ISODate, number>>();
  for (const l of logs) {
    let m = out.get(l.habit_id);
    if (!m) out.set(l.habit_id, (m = new Map()));
    m.set(l.log_date, Number(l.value));
  }
  return out;
}

// ---------------------------------------------------------------- goals

export type GoalProgress =
  | { kind: "percent"; pct: number; label: string }
  | { kind: "milestones"; done: number; total: number; pct: number }
  | { kind: "children"; done: number; total: number }
  | { kind: "status" };

export function goalProgress(
  goal: Goal,
  milestones: Milestone[],
  children: Goal[],
  linkedAdherence: Adherence | null,
): GoalProgress {
  if (goal.status === "completed") return { kind: "percent", pct: 100, label: "" };
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  switch (goal.measurement_type) {
    case "numeric":
    case "financial": {
      if (goal.target_value === null || goal.current_value === null) break;
      const span = Number(goal.target_value) - Number(goal.start_value);
      if (span === 0) break;
      const pct = clamp(((Number(goal.current_value) - Number(goal.start_value)) / span) * 100);
      const unit = goal.measurement_type === "financial" ? goal.currency ?? "" : goal.unit ?? "";
      return { kind: "percent", pct, label: `${fmt(Number(goal.current_value))} / ${fmt(Number(goal.target_value))} ${unit}`.trim() };
    }
    case "percentage":
      if (goal.current_value === null) break;
      return { kind: "percent", pct: clamp(Number(goal.current_value)), label: `${fmt(Number(goal.current_value))}%` };
    case "milestones": {
      const mine = milestones.filter((m) => m.goal_id === goal.id);
      if (mine.length > 0) {
        const done = mine.filter((m) => m.completed_at).length;
        return { kind: "milestones", done, total: mine.length, pct: clamp((done / mine.length) * 100) };
      }
      break;
    }
    case "frequency":
      if (linkedAdherence?.pct != null) return { kind: "percent", pct: linkedAdherence.pct, label: `${linkedAdherence.done}/${linkedAdherence.opportunities}` };
      break;
    case "binary":
      return { kind: "status" };
  }
  const kids = children.filter((c) => c.status !== "abandoned" && !c.archived_at);
  if (kids.length > 0) return { kind: "children", done: kids.filter((c) => c.status === "completed").length, total: kids.length };
  return { kind: "status" };
}

function clamp(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}
