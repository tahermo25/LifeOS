"use client";

import { useMemo } from "react";
import { addDays, type ISODate } from "./dates";
import { useHabitLogs, useHabits, useHabitVersions } from "./data";
import { dueToday, habitAdherence, logsByHabit, weekProgress, type Adherence } from "./progress";
import { useProfile } from "@/components/providers";

/** Habits + rule versions + logs for the last `days` days, with helpers. */
export function useHabitStats(days = 28, endDate?: ISODate) {
  const { today, profile } = useProfile();
  const to = endDate ?? today;
  const from = addDays(to, -(days - 1));
  // Always include the full current week so weekly progress is right.
  const fetchFrom = addDays(today, -7) < from ? addDays(today, -7) : from;
  const habits = useHabits();
  const versions = useHabitVersions();
  const logs = useHabitLogs(fetchFrom, today > to ? today : to);
  const ws = profile.week_starts_on;

  return useMemo(() => {
    const byHabit = logsByHabit(logs.data ?? []);
    const v = versions.data ?? [];
    const empty = new Map<ISODate, number>();
    const list = habits.data ?? [];
    return {
      isPending: habits.isPending || versions.isPending || logs.isPending,
      error: habits.error || versions.error || logs.error,
      refetch: () => Promise.all([habits.refetch(), versions.refetch(), logs.refetch()]),
      habits: list,
      versions: v,
      logs: byHabit,
      from,
      to,
      adherence: (id: string): Adherence => {
        const h = list.find((x) => x.id === id);
        return h ? habitAdherence(h, v, byHabit.get(id) ?? empty, from, to, today, ws) : { done: 0, opportunities: 0, pct: null };
      },
      combined: (ids: string[]): Adherence => {
        let done = 0;
        let opp = 0;
        for (const id of ids) {
          const h = list.find((x) => x.id === id);
          if (!h) continue;
          const a = habitAdherence(h, v, byHabit.get(id) ?? empty, from, to, today, ws);
          done += a.done;
          opp += a.opportunities;
        }
        return { done, opportunities: opp, pct: opp ? Math.round((done / opp) * 100) : null };
      },
      week: (id: string) => {
        const h = list.find((x) => x.id === id);
        return h ? weekProgress(h, v, byHabit.get(id) ?? empty, today, ws) : null;
      },
      due: (id: string) => {
        const h = list.find((x) => x.id === id);
        return h ? dueToday(h, v, byHabit.get(id) ?? empty, today, ws) : false;
      },
    };
  }, [habits.data, versions.data, logs.data, habits.isPending, versions.isPending, logs.isPending, habits.error, versions.error, logs.error, from, to, today, ws]); // eslint-disable-line react-hooks/exhaustive-deps
}
