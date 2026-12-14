"use client";

import { z } from "zod";
import { sb } from "./data";

// Order matters for import: parents before children.
export const BACKUP_TABLES = [
  "life_areas",
  "goals",
  "goal_milestones",
  "goal_progress_log",
  "habits",
  "habit_versions",
  "habit_logs",
  "goal_habits",
  "metrics",
  "metric_values",
  "prayer_logs",
  "daily_checkins",
  "journal_entries",
  "universities",
  "semesters",
  "courses",
  "course_semester_moves",
  "course_items",
  "study_sessions",
  "projects",
  "tasks",
  "skills",
  "skill_resources",
  "skill_logs",
  "skill_goals",
  "reviews",
  "businesses",
  "business_entries",
  "business_experiments",
  "finance_accounts",
  "finance_transactions",
  "budgets",
  "debts",
  "work_shifts",
  "workouts",
  "workout_sets",
  "body_measurements",
  "meals",
  "meal_plan_items",
  "grocery_items",
  "contacts",
  "social_interactions",
  "decisions",
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

// Natural keys used to skip duplicates on import.
const CONFLICT: Partial<Record<BackupTable, string>> = {
  habit_logs: "habit_id,log_date",
  metric_values: "metric_id,value_date",
  prayer_logs: "user_id,log_date",
  daily_checkins: "user_id,checkin_date",
  goal_habits: "goal_id,habit_id",
  skill_goals: "skill_id,goal_id",
  reviews: "user_id,kind,period_start",
  body_measurements: "user_id,measured_on",
  budgets: "user_id,month,scope,category",
};
const SELF_REF: Partial<Record<BackupTable, string>> = { goals: "parent_id", tasks: "parent_task_id" };

export async function fetchTable(table: BackupTable): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await sb()
      .from(table)
      .select("*")
      .order(table === "goal_habits" ? "goal_id" : table === "skill_goals" ? "skill_id" : "id", { ascending: true })
      .range(from, from + page - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < page) break;
  }
  return out;
}

export async function exportAll(onProgress?: (t: string) => void) {
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const t of BACKUP_TABLES) {
    onProgress?.(t);
    tables[t] = await fetchTable(t);
  }
  const { data: profile } = await sb().from("profiles").select("display_name,language,timezone,theme,week_starts_on,checkin_config").maybeSingle();
  return { app: "LifeOS", format: 1, exported_at: new Date().toISOString(), profile, tables };
}

export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Array.from(rows.reduce((s, r) => (Object.keys(r).forEach((k) => s.add(k)), s), new Set<string>()));
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM so Excel opens Arabic text as UTF-8
  return "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
}

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const backupSchema = z.object({
  app: z.literal("LifeOS"),
  format: z.literal(1),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export type ImportReport = { table: string; rows: number; error?: string }[];

function topo(rows: Record<string, unknown>[], col: string) {
  const ids = new Set(rows.map((r) => r.id));
  const done = new Set<unknown>();
  const out: Record<string, unknown>[] = [];
  let pending = rows;
  while (pending.length) {
    const next: Record<string, unknown>[] = [];
    for (const r of pending) {
      const p = r[col];
      if (!p || !ids.has(p) || done.has(p)) {
        out.push(r);
        done.add(r.id);
      } else next.push(r);
    }
    if (next.length === pending.length) {
      out.push(...next); // cycle in corrupt data: let the DB reject it
      break;
    }
    pending = next;
  }
  return out;
}

/** Imports a backup into the signed-in account. Never overwrites existing rows. */
export async function importBackup(json: unknown, uid: string, onProgress?: (t: string) => void): Promise<ImportReport> {
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) throw new Error("invalid");
  const report: ImportReport = [];

  // Template keys already used in this account would violate unique indexes.
  const existingKeys: Record<string, Set<string>> = {};
  for (const t of ["life_areas", "habits", "metrics"]) {
    const { data } = await sb().from(t).select("template_key").not("template_key", "is", null);
    existingKeys[t] = new Set((data ?? []).map((r: { template_key: string }) => r.template_key));
  }

  for (const table of BACKUP_TABLES) {
    let rows = parsed.data.tables[table];
    if (!rows?.length) continue;
    onProgress?.(table);
    if (table === "habit_versions") {
      const { data, error } = await sb().rpc("import_habit_versions", { p: rows });
      report.push({ table, rows: Number(data ?? 0), error: error?.message });
      continue;
    }
    rows = rows.map((r) => {
      const row: Record<string, unknown> = { ...r, user_id: uid };
      if (existingKeys[table] && typeof row.template_key === "string" && existingKeys[table].has(row.template_key)) row.template_key = null;
      return row;
    });
    if (SELF_REF[table]) rows = topo(rows, SELF_REF[table]!);
    let inserted = 0;
    let err: string | undefined;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { error, count } = await sb()
        .from(table)
        .upsert(chunk, { onConflict: CONFLICT[table] ?? "id", ignoreDuplicates: true, count: "exact" });
      if (error) {
        err = error.message;
        break;
      }
      inserted += count ?? 0;
    }
    report.push({ table, rows: inserted, error: err });
  }
  return report;
}
