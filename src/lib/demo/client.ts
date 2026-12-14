"use client";

// Demo mode: a small in-browser stand-in for the Supabase client, used only
// when no Supabase keys are configured AND the user chose "try without an
// account". Data lives in this browser's localStorage. It implements just the
// query-builder subset LifeOS uses, plus the database triggers/RPCs the app
// relies on (habit rule versions, completed_at, cascades, onboarding).
// Real mode never touches this file.

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayIn } from "../dates";

export const DEMO_UID = "00000000-0000-4000-8000-000000000001";
const KEY = "lifeos-demo-v1";

type Row = Record<string, unknown>;
type DB = Record<string, Row[]>;
type Result = { data: unknown; error: { message: string } | null; count?: number | null };

// ---------------------------------------------------------------- store

let db: DB | null = null;
const listeners = new Set<() => void>();

function readLangCookie(): "ar" | "en" {
  return typeof document !== "undefined" && document.cookie.includes("lifeos_lang=en") ? "en" : "ar";
}

function load(): DB {
  if (db) return db;
  try {
    db = JSON.parse(localStorage.getItem(KEY) ?? "null") as DB | null;
  } catch {
    db = null;
  }
  if (!db) db = {};
  if (!db.profiles?.length) {
    db.profiles = [
      {
        id: DEMO_UID,
        display_name: null,
        language: readLangCookie(),
        timezone: "Europe/Berlin",
        theme: "dark",
        week_starts_on: 1,
        checkin_config: { show_prayers: true, show_scales: true, show_reflection: true, show_sleep: true },
        ai_enabled: false,
        ai_include_journal: false,
        onboarded_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    persist();
  }
  return db;
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage full: data stays in memory for this tab */
  }
  listeners.forEach((l) => l());
}

const table = (name: string): Row[] => {
  const d = load();
  return (d[name] ??= []);
};

export function demoSubscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function demoProfile(): Row {
  return table("profiles")[0];
}
const today = () => todayIn(String(demoProfile().timezone ?? "Europe/Berlin"));

// ---------------------------------------------------------------- schema defaults

const REFLECTION = ["happened", "went_well", "problems", "on_mind", "learned", "change_tomorrow"];
const DEFAULTS: Record<string, () => Row> = {
  life_areas: () => ({ template_key: null, description: null, icon: "circle", color: "#5B8DEF", sort_order: 0, archived_at: null }),
  goals: () => ({
    life_area_id: null, parent_id: null, description: null, start_date: null, target_date: null, status: "not_started", priority: 2,
    measurement_type: "milestones", start_value: 0, target_value: null, current_value: null, unit: null, currency: null, notes: null,
    sort_order: 0, completed_at: null, archived_at: null,
  }),
  goal_milestones: () => ({ due_date: null, completed_at: null, sort_order: 0 }),
  goal_progress_log: () => ({ note: null }),
  habits: () => ({
    life_area_id: null, template_key: null, description: null, kind: "build", measure: "boolean", unit: null, schedule: "daily",
    schedule_days: [], weekly_target: null, daily_target: null, start_date: today(), end_date: null, status: "active",
    reminder_enabled: false, reminder_time: null, show_in_checkin: true, sort_order: 0,
  }),
  habit_logs: () => ({ value: 1, note: null }),
  metrics: () => ({ life_area_id: null, template_key: null, unit: null, input_type: "number", min_value: null, max_value: null, step: 0.5, show_in_checkin: true, sort_order: 0, archived_at: null }),
  prayer_logs: () => ({ fajr: null, dhuhr: null, asr: null, maghrib: null, isha: null }),
  daily_checkins: () => ({ status: "draft", mood: null, energy: null, focus: null, sleep_hours: null, completed_at: null, ...Object.fromEntries(REFLECTION.map((k) => [k, null])) }),
  journal_entries: () => ({ title: null, body: "", life_area_id: null, tags: [], mood: null }),
};
const NO_ID = new Set(["goal_habits", "skill_goals"]);

const clone = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

// ---------------------------------------------------------------- triggers

const VERSION_COLS = ["kind", "measure", "schedule", "schedule_days", "weekly_target", "daily_target", "status"];

function beforeWrite(t: string, row: Row, old: Row | null) {
  const now = new Date().toISOString();
  if (old) row.updated_at = now;
  if (t === "goals") {
    if (row.parent_id && row.parent_id === row.id) throw new Error("goal hierarchy cycle");
    if (row.parent_id) {
      let p: Row | undefined = table("goals").find((g) => g.id === row.parent_id);
      if (!p) throw new Error("parent goal not found");
      for (let i = 0; p && i < 1000; i++) {
        if (p.id === row.id) throw new Error("goal hierarchy cycle");
        p = p.parent_id ? table("goals").find((g) => g.id === p!.parent_id) : undefined;
      }
    }
    if (row.status === "completed" && !row.completed_at) row.completed_at = now;
    if (row.status !== "completed") row.completed_at = null;
  }
  if (t === "daily_checkins") {
    if (row.status === "complete" && (!old || old.status !== "complete")) row.completed_at = now;
    else if (row.status !== "complete") row.completed_at = null;
    else if (old) row.completed_at = old.completed_at;
  }
}

function afterWrite(t: string, row: Row, old: Row | null) {
  if (t !== "habits") return;
  if (old && VERSION_COLS.every((c) => JSON.stringify(old[c]) === JSON.stringify(row[c]))) return;
  const td = today();
  const eff = !old && String(row.start_date) < td ? String(row.start_date) : td;
  const versions = table("habit_versions");
  const v: Row = { user_id: DEMO_UID, habit_id: row.id, effective_from: eff, ...Object.fromEntries(VERSION_COLS.map((c) => [c, clone(row[c])])) };
  const i = versions.findIndex((x) => x.habit_id === row.id && x.effective_from === eff);
  if (i >= 0) versions[i] = { ...versions[i], ...v };
  else versions.push({ id: uuid(), created_at: new Date().toISOString(), ...v });
}

function cascadeDelete(t: string, ids: Set<unknown>) {
  const drop = (name: string, col: string) => {
    const rows = table(name);
    const gone = rows.filter((r) => ids.has(r[col]));
    db![name] = rows.filter((r) => !ids.has(r[col]));
    return gone;
  };
  const nullify = (name: string, col: string) => table(name).forEach((r) => ids.has(r[col]) && (r[col] = null));
  if (t === "goals") {
    ["goal_milestones", "goal_progress_log", "goal_habits", "skill_goals"].forEach((n) => drop(n, "goal_id"));
    nullify("goals", "parent_id");
    nullify("projects", "goal_id");
    nullify("tasks", "goal_id");
  } else if (t === "habits") {
    ["habit_logs", "habit_versions", "goal_habits"].forEach((n) => drop(n, "habit_id"));
  } else if (t === "metrics") {
    drop("metric_values", "metric_id");
  } else if (t === "life_areas") {
    ["goals", "habits", "metrics", "journal_entries", "projects", "tasks", "skills", "decisions"].forEach((n) => nullify(n, "life_area_id"));
  } else if (t === "universities") {
    drop("semesters", "university_id");
    drop("courses", "university_id");
  }
}

// ---------------------------------------------------------------- query builder

type Filter = (r: Row) => boolean;
const same = (a: unknown, b: unknown) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

class Query implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private cols = "*";
  private returning = false;
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private from = 0;
  private to = Infinity;
  private mode: "many" | "single" | "maybe" = "many";
  private payload: Row[] = [];
  private patch: Row = {};
  private conflict = "id";
  private ignoreDup = false;
  private wantCount = false;

  constructor(private t: string) {}

  select(cols = "*", opts?: { count?: string }) {
    if (this.op === "select") this.cols = cols;
    else {
      this.returning = true;
      this.cols = cols;
    }
    if (opts?.count) this.wantCount = true;
    return this;
  }
  insert(v: Row | Row[]) {
    this.op = "insert";
    this.payload = clone(Array.isArray(v) ? v : [v]);
    return this;
  }
  upsert(v: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean; count?: string }) {
    this.op = "upsert";
    this.payload = clone(Array.isArray(v) ? v : [v]);
    this.conflict = opts?.onConflict ?? "id";
    this.ignoreDup = !!opts?.ignoreDuplicates;
    this.wantCount = !!opts?.count;
    return this;
  }
  update(v: Row) {
    this.op = "update";
    this.patch = clone(v);
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push((r) => same(r[col], v));
    return this;
  }
  gte(col: string, v: unknown) {
    this.filters.push((r) => r[col] !== null && r[col] !== undefined && (r[col] as string) >= (v as string));
    return this;
  }
  lte(col: string, v: unknown) {
    this.filters.push((r) => r[col] !== null && r[col] !== undefined && (r[col] as string) <= (v as string));
    return this;
  }
  not(col: string, op: string, v: unknown) {
    if (op === "is" && v === null) this.filters.push((r) => r[col] !== null && r[col] !== undefined);
    return this;
  }
  or(expr: string) {
    // supports "a.not.is.null,b.not.is.null"
    const parts = expr.split(",").map((p) => p.split("."));
    this.filters.push((r) => parts.some(([col, ...rest]) => (rest.join(".") === "not.is.null" ? r[col] !== null && r[col] !== undefined && r[col] !== "" : false)));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  range(a: number, b: number) {
    this.from = a;
    this.to = b;
    return this;
  }
  limit(n: number) {
    this.to = this.from + n - 1;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }

  private project(rows: Row[]): Row[] {
    const out = rows.map(clone);
    if (this.cols.trim() === "*") return out;
    const keep = this.cols.split(",").map((c) => c.trim());
    return out.map((r) => Object.fromEntries(keep.map((k) => [k, r[k] ?? null])));
  }

  private shape(rows: Row[], count?: number): Result {
    const data = this.project(rows);
    if (this.mode === "many") return { data, error: null, count: count ?? null };
    if (data.length > 1 || (this.mode === "single" && data.length === 0)) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
    return { data: data[0] ?? null, error: null };
  }

  /** Executes synchronously against the in-browser store. */
  exec(): Result {
    const rows = table(this.t);
    const match = (r: Row) => this.filters.every((f) => f(r));
    switch (this.op) {
      case "select": {
        let res = rows.filter(match);
        if (this.orders.length)
          res = [...res].sort((a, b) => {
            for (const { col, asc } of this.orders) {
              const x = a[col], y = b[col];
              if (x === y) continue;
              if (x === null || x === undefined) return 1;
              if (y === null || y === undefined) return -1;
              const c = typeof x === "number" && typeof y === "number" ? x - y : String(x) < String(y) ? -1 : 1;
              return asc ? c : -c;
            }
            return 0;
          });
        return this.shape(res.slice(this.from, this.to === Infinity ? undefined : this.to + 1));
      }
      case "insert": {
        const added = this.payload.map((p) => this.insertRow(p));
        persist();
        return this.returning ? this.shape(added) : { data: null, error: null };
      }
      case "upsert": {
        const keys = this.conflict.split(",").map((c) => c.trim());
        const touched: Row[] = [];
        let inserted = 0;
        for (const p of this.payload) {
          if (keys.includes("user_id")) p.user_id = DEMO_UID;
          const existing = keys.every((k) => p[k] !== undefined) ? rows.find((r) => keys.every((k) => same(r[k], p[k]))) : undefined;
          if (existing) {
            if (this.ignoreDup) continue;
            const old = clone(existing);
            Object.assign(existing, p);
            beforeWrite(this.t, existing, old);
            afterWrite(this.t, existing, old);
            touched.push(existing);
          } else {
            touched.push(this.insertRow(p));
            inserted++;
          }
        }
        persist();
        return this.returning ? this.shape(touched) : { data: null, error: null, count: this.wantCount ? inserted : null };
      }
      case "update": {
        const hit = rows.filter(match);
        for (const r of hit) {
          const old = clone(r);
          Object.assign(r, this.patch);
          beforeWrite(this.t, r, old);
          afterWrite(this.t, r, old);
        }
        persist();
        return this.returning ? this.shape(hit) : { data: null, error: null };
      }
      case "delete": {
        const hit = rows.filter(match);
        db![this.t] = rows.filter((r) => !match(r));
        cascadeDelete(this.t, new Set(hit.map((r) => r.id)));
        persist();
        return { data: null, error: null };
      }
    }
  }

  private insertRow(p: Row): Row {
    const now = new Date().toISOString();
    const row: Row = { ...(DEFAULTS[this.t]?.() ?? {}), ...(NO_ID.has(this.t) ? {} : { id: uuid() }), created_at: now, updated_at: now, ...p, user_id: DEMO_UID };
    if (!NO_ID.has(this.t) && table(this.t).some((r) => r.id === row.id)) throw new Error(`duplicate key value (${this.t}.id)`);
    beforeWrite(this.t, row, null);
    table(this.t).push(row);
    afterWrite(this.t, row, null);
    return row;
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    let res: Result;
    try {
      res = this.exec();
    } catch (e) {
      res = { data: null, error: { message: (e as Error).message } };
    }
    return Promise.resolve(res).then(ok, fail);
  }
}

// ---------------------------------------------------------------- RPCs

function rpcSync(name: string, args: Record<string, unknown>): unknown {
  const p = (args?.p ?? {}) as Record<string, unknown>;
  const prof = demoProfile();
  if (name === "complete_onboarding") {
    if (prof.onboarded_at) throw new Error("already onboarded");
    Object.assign(prof, {
      display_name: String(p.display_name ?? "").trim() || null,
      language: p.language ?? prof.language,
      timezone: p.timezone ?? prof.timezone,
      checkin_config: p.checkin_config ?? prof.checkin_config,
    });
    const td = today();
    const areaId = (key: unknown) => (table("life_areas").find((a) => a.template_key === key)?.id as string | undefined) ?? null;
    const q = (t: string, rows: Row[]) => {
      const res = new Query(t).insert(rows).exec();
      if (res.error) throw new Error(res.error.message);
    };
    q("life_areas", ((p.areas as Row[]) ?? []).map((a, i) => ({ template_key: a.template_key, name: a.name, icon: a.icon ?? "circle", color: a.color ?? "#5B8DEF", sort_order: i })));
    const num = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));
    q(
      "goals",
      ((p.goals as Row[]) ?? []).map((g) => ({
        life_area_id: areaId(g.area_key), level: "vision", title: g.title, description: g.description || null, start_date: td,
        target_date: g.target_date || null, status: "active", priority: 1, measurement_type: g.measurement_type ?? "milestones",
        target_value: num(g.target_value), current_value: ["numeric", "financial", "percentage"].includes(String(g.measurement_type)) ? 0 : null,
        unit: g.unit || null, currency: g.currency || null,
      })),
    );
    q(
      "habits",
      ((p.habits as Row[]) ?? []).map((h, i) => ({
        life_area_id: areaId(h.area_key), template_key: h.template_key, name: h.name, kind: h.kind ?? "build", measure: h.measure ?? "boolean",
        unit: h.unit || null, schedule: h.schedule ?? "daily", schedule_days: h.schedule_days ?? [], weekly_target: num(h.weekly_target),
        daily_target: num(h.daily_target), start_date: td, sort_order: i,
      })),
    );
    q(
      "metrics",
      ((p.metrics as Row[]) ?? []).map((m, i) => ({
        life_area_id: areaId(m.area_key), template_key: m.template_key, name: m.name, unit: m.unit || null, input_type: m.input_type ?? "number",
        step: num(m.step) ?? 0.5, sort_order: i,
      })),
    );
    const uni = p.university as Row | null;
    if (uni && String(uni.name ?? "").trim()) {
      const uid = uuid();
      q("universities", [{ id: uid, name: uni.name, degree: uni.degree || null, required_ects: 180, expected_graduation: uni.expected_graduation || null }]);
      q("courses", ((uni.courses as Row[]) ?? []).map((c) => ({ university_id: uid, name: c.name, status: c.is_focus ? "active" : "planned", is_focus: !!c.is_focus })));
    }
    const biz = p.business as Row | null;
    if (biz && String(biz.name ?? "").trim()) q("businesses", [{ name: biz.name, currency: biz.currency || "USD", status: "active" }]);
    prof.onboarded_at = new Date().toISOString();
    return null;
  }
  if (name === "delete_all_my_data") {
    for (const k of Object.keys(load())) if (k !== "profiles") db![k] = [];
    prof.onboarded_at = null;
    return null;
  }
  if (name === "import_habit_versions") {
    const list = (args?.p as Row[]) ?? [];
    let n = 0;
    for (const v of list) {
      if (!table("habits").some((h) => h.id === v.habit_id)) continue;
      const versions = table("habit_versions");
      const i = versions.findIndex((x) => x.habit_id === v.habit_id && x.effective_from === v.effective_from);
      const row = { ...v, user_id: DEMO_UID };
      if (i >= 0) versions[i] = { ...versions[i], ...row };
      else versions.push({ id: uuid(), ...row });
      n++;
    }
    return n;
  }
  throw new Error(`unknown function ${name}`);
}

// ---------------------------------------------------------------- client

let client: SupabaseClient | null = null;

export function demoClient(): SupabaseClient {
  if (client) return client;
  const unavailable = { message: "غير متاح في الوضع التجريبي / Not available in demo mode" };
  const c = {
    from: (t: string) => new Query(t),
    rpc: async (name: string, args: Record<string, unknown>) => {
      try {
        const data = rpcSync(name, args);
        persist();
        return { data, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
    auth: {
      getClaims: async () => ({ data: { claims: { sub: DEMO_UID, email: "demo" } }, error: null }),
      signOut: async () => {
        // Leaving demo mode keeps the demo data in this browser.
        document.cookie = "lifeos_demo=; path=/; max-age=0";
        return { error: null };
      },
      updateUser: async () => ({ data: null, error: unavailable }),
      signInWithPassword: async () => ({ data: null, error: unavailable }),
      signUp: async () => ({ data: null, error: unavailable }),
      resetPasswordForEmail: async () => ({ data: null, error: unavailable }),
    },
  };
  client = c as unknown as SupabaseClient;
  return client;
}
