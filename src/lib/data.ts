"use client";

// Data hooks. Every query goes through the browser Supabase client and is
// scoped by RLS to the signed-in user; the database is the source of truth.

import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { supabaseBrowser } from "./supabase/client";
import type { ISODate } from "./dates";
import type {
  DailyCheckin,
  Goal,
  GoalHabit,
  GoalProgressLog,
  Habit,
  HabitLog,
  HabitVersion,
  JournalEntry,
  LifeArea,
  Metric,
  MetricValue,
  Milestone,
  PrayerLog,
} from "./types";
import { useT, useToast } from "@/components/providers";

export const sb = () => supabaseBrowser();

async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
async function one<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? null) as T | null;
}

export const keys = {
  areas: ["life_areas"] as const,
  goals: ["goals"] as const,
  milestones: ["goal_milestones"] as const,
  goalHabits: ["goal_habits"] as const,
  progressLog: (goalId: string) => ["goal_progress_log", goalId] as const,
  habits: ["habits"] as const,
  versions: ["habit_versions"] as const,
  habitLogs: (from: ISODate, to: ISODate) => ["habit_logs", from, to] as const,
  metrics: ["metrics"] as const,
  metricValues: (from: ISODate, to: ISODate) => ["metric_values", from, to] as const,
  checkin: (d: ISODate) => ["daily_checkins", d] as const,
  checkins: (from: ISODate, to: ISODate) => ["daily_checkins", from, to] as const,
  prayer: (d: ISODate) => ["prayer_logs", d] as const,
  journal: ["journal_entries"] as const,
};

export const useAreas = () =>
  useQuery({ queryKey: keys.areas, queryFn: () => rows<LifeArea>(sb().from("life_areas").select("*").order("sort_order").order("created_at")) });

export const useGoals = () =>
  useQuery({ queryKey: keys.goals, queryFn: () => rows<Goal>(sb().from("goals").select("*").order("priority").order("sort_order").order("created_at")) });

export const useMilestones = () =>
  useQuery({ queryKey: keys.milestones, queryFn: () => rows<Milestone>(sb().from("goal_milestones").select("*").order("sort_order").order("created_at")) });

export const useGoalHabits = () => useQuery({ queryKey: keys.goalHabits, queryFn: () => rows<GoalHabit>(sb().from("goal_habits").select("goal_id,habit_id")) });

export const useProgressLog = (goalId: string) =>
  useQuery({
    queryKey: keys.progressLog(goalId),
    queryFn: () => rows<GoalProgressLog>(sb().from("goal_progress_log").select("*").eq("goal_id", goalId).order("recorded_on", { ascending: false }).order("created_at", { ascending: false })),
  });

export const useHabits = () =>
  useQuery({ queryKey: keys.habits, queryFn: () => rows<Habit>(sb().from("habits").select("*").order("sort_order").order("created_at")) });

export const useHabitVersions = () =>
  useQuery({
    queryKey: keys.versions,
    queryFn: () => rows<HabitVersion>(sb().from("habit_versions").select("*").order("effective_from")),
  });

export const useHabitLogs = (from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: keys.habitLogs(from, to),
    queryFn: () => rows<HabitLog>(sb().from("habit_logs").select("id,habit_id,log_date,value,note").gte("log_date", from).lte("log_date", to)),
  });

export const useMetrics = () =>
  useQuery({ queryKey: keys.metrics, queryFn: () => rows<Metric>(sb().from("metrics").select("*").order("sort_order").order("created_at")) });

export const useMetricValues = (from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: keys.metricValues(from, to),
    queryFn: () => rows<MetricValue>(sb().from("metric_values").select("id,metric_id,value_date,value").gte("value_date", from).lte("value_date", to)),
  });

export const useCheckin = (d: ISODate) =>
  useQuery({ queryKey: keys.checkin(d), queryFn: () => one<DailyCheckin>(sb().from("daily_checkins").select("*").eq("checkin_date", d).maybeSingle()) });

export const useCheckins = (from: ISODate, to: ISODate) =>
  useQuery({
    queryKey: keys.checkins(from, to),
    queryFn: () => rows<DailyCheckin>(sb().from("daily_checkins").select("*").gte("checkin_date", from).lte("checkin_date", to).order("checkin_date", { ascending: false })),
  });

export const usePrayer = (d: ISODate) =>
  useQuery({ queryKey: keys.prayer(d), queryFn: () => one<PrayerLog>(sb().from("prayer_logs").select("*").eq("log_date", d).maybeSingle()) });

export const useJournal = () =>
  useQuery({
    queryKey: keys.journal,
    queryFn: () => rows<JournalEntry>(sb().from("journal_entries").select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false })),
  });

/** Wraps a write: throws on DB error, shows a toast, invalidates the given caches. */
export function useWrite<V>(fn: (v: V) => PromiseLike<{ error: { message: string } | null }>, invalidate: QueryKey[], opts?: { successText?: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const t = useT();
  return useMutation({
    mutationFn: async (v: V) => {
      const { error } = await fn(v);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      invalidate.forEach((k) => qc.invalidateQueries({ queryKey: k }));
      if (opts?.successText) toast(opts.successText);
    },
    onError: (e: Error) => toast(`${t("common.error")}: ${e.message}`, "error"),
  });
}
