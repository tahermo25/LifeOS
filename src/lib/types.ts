import type { ISODate } from "./dates";

export type Profile = {
  id: string;
  display_name: string | null;
  language: "ar" | "en";
  timezone: string;
  theme: "dark" | "light" | "system";
  week_starts_on: number;
  checkin_config: CheckinConfig;
  ai_enabled: boolean;
  ai_include_journal: boolean;
  onboarded_at: string | null;
};

export type CheckinConfig = {
  show_prayers: boolean;
  show_scales: boolean;
  show_reflection: boolean;
  show_sleep: boolean;
};

export type LifeArea = {
  id: string;
  template_key: string | null;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  sort_order: number;
  archived_at: string | null;
};

export type GoalLevel = "vision" | "annual" | "quarterly" | "monthly" | "weekly" | "daily";
export type GoalStatus = "not_started" | "active" | "on_hold" | "completed" | "abandoned";
export type MeasurementType = "numeric" | "percentage" | "milestones" | "binary" | "frequency" | "financial";

export const GOAL_LEVELS: GoalLevel[] = ["vision", "annual", "quarterly", "monthly", "weekly", "daily"];
export const GOAL_STATUSES: GoalStatus[] = ["not_started", "active", "on_hold", "completed", "abandoned"];
export const MEASUREMENT_TYPES: MeasurementType[] = ["milestones", "numeric", "financial", "percentage", "binary", "frequency"];

export type Goal = {
  id: string;
  life_area_id: string | null;
  parent_id: string | null;
  level: GoalLevel;
  title: string;
  description: string | null;
  start_date: ISODate | null;
  target_date: ISODate | null;
  status: GoalStatus;
  priority: number;
  measurement_type: MeasurementType;
  start_value: number;
  target_value: number | null;
  current_value: number | null;
  unit: string | null;
  currency: string | null;
  notes: string | null;
  sort_order: number;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
};

export type Milestone = {
  id: string;
  goal_id: string;
  title: string;
  due_date: ISODate | null;
  completed_at: string | null;
  sort_order: number;
};

export type GoalProgressLog = { id: string; goal_id: string; recorded_on: ISODate; value: number; note: string | null; created_at: string };
export type GoalHabit = { goal_id: string; habit_id: string };

export type HabitKind = "build" | "reduce";
export type HabitMeasure = "boolean" | "count" | "minutes" | "numeric";
export type HabitSchedule = "daily" | "weekdays" | "weekly_count";
export type HabitStatus = "active" | "paused" | "archived";

export type Habit = {
  id: string;
  life_area_id: string | null;
  template_key: string | null;
  name: string;
  description: string | null;
  kind: HabitKind;
  measure: HabitMeasure;
  unit: string | null;
  schedule: HabitSchedule;
  schedule_days: number[];
  weekly_target: number | null;
  daily_target: number | null;
  start_date: ISODate;
  end_date: ISODate | null;
  status: HabitStatus;
  reminder_enabled: boolean;
  reminder_time: string | null;
  show_in_checkin: boolean;
  sort_order: number;
};

export type HabitVersion = {
  habit_id: string;
  effective_from: ISODate;
  kind: HabitKind;
  measure: HabitMeasure;
  schedule: HabitSchedule;
  schedule_days: number[];
  weekly_target: number | null;
  daily_target: number | null;
  status: HabitStatus;
};

export type HabitLog = { id: string; habit_id: string; log_date: ISODate; value: number; note: string | null };

export type Metric = {
  id: string;
  life_area_id: string | null;
  template_key: string | null;
  name: string;
  unit: string | null;
  input_type: "number" | "scale" | "boolean";
  min_value: number | null;
  max_value: number | null;
  step: number;
  show_in_checkin: boolean;
  sort_order: number;
  archived_at: string | null;
};
export type MetricValue = { id: string; metric_id: string; value_date: ISODate; value: number };

export const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type PrayerName = (typeof PRAYERS)[number];
export type PrayerState = "on_time" | "late" | "qada" | "missed";
export type PrayerLog = { id?: string; log_date: ISODate } & Partial<Record<PrayerName, PrayerState | null>>;

export const REFLECTION_FIELDS = ["happened", "went_well", "problems", "on_mind", "learned", "change_tomorrow"] as const;
export type ReflectionField = (typeof REFLECTION_FIELDS)[number];

export type DailyCheckin = {
  id?: string;
  checkin_date: ISODate;
  status: "draft" | "complete";
  mood: number | null;
  energy: number | null;
  focus: number | null;
  sleep_hours: number | null;
  completed_at?: string | null;
  updated_at?: string;
} & Partial<Record<ReflectionField, string | null>>;

export type JournalEntry = {
  id: string;
  entry_date: ISODate;
  title: string | null;
  body: string;
  life_area_id: string | null;
  tags: string[];
  mood: number | null;
  created_at: string;
  updated_at: string;
};
