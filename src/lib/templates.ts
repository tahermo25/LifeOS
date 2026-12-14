// Editable starting templates offered during onboarding. They contain no
// historical progress, results or past records — only names and targets.

import type { Lang } from "./i18n/dict";

type L = Record<Lang, string>;

export type AreaTemplate = { template_key: string; name: L; icon: string; color: string };
export const AREA_TEMPLATES: AreaTemplate[] = [
  { template_key: "university", name: { ar: "الجامعة والتعليم", en: "University & Education" }, icon: "graduation-cap", color: "#5B8DEF" },
  { template_key: "business", name: { ar: "الأعمال وريادة الأعمال", en: "Business & Entrepreneurship" }, icon: "briefcase", color: "#E0A640" },
  { template_key: "skills", name: { ar: "المهارات والتعلّم", en: "Skills & Learning" }, icon: "sparkles", color: "#9B7BEA" },
  { template_key: "habits", name: { ar: "العادات والروتين والإنتاجية", en: "Habits, Routine & Productivity" }, icon: "repeat", color: "#3BB2A6" },
  { template_key: "health", name: { ar: "الصحة واللياقة والتغذية", en: "Health, Fitness & Nutrition" }, icon: "dumbbell", color: "#3BB273" },
  { template_key: "finance", name: { ar: "المال الشخصي والاستقرار", en: "Personal Finance & Stability" }, icon: "wallet", color: "#4FA3E0" },
  { template_key: "relationships", name: { ar: "العلاقات والحياة الاجتماعية", en: "Relationships & Social Life" }, icon: "users", color: "#E57A9A" },
  { template_key: "spirituality", name: { ar: "الروحانية والعبادة", en: "Spirituality & Worship" }, icon: "moon", color: "#C9A66B" },
];

export type GoalTemplate = {
  title: L;
  description: L;
  area_key: string;
  measurement_type: "milestones" | "financial" | "numeric" | "binary";
  target_value?: number;
  unit?: string;
  currency?: string;
};
export const VISION_TARGET_DATE = "2029-12-31";
export const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    title: { ar: "التخرج ببكالوريوس المعلوماتية من جامعة ألمانية", en: "Graduate with a B.Sc. in Informatics from a German university" },
    description: { ar: "180 ECTS في Universität Duisburg-Essen.", en: "180 ECTS at Universität Duisburg-Essen." },
    area_key: "university",
    measurement_type: "milestones",
  },
  {
    title: { ar: "مشروع جانبي يحقق ربحًا شهريًا ثابتًا (ربح صافٍ وليس إيرادات)", en: "Build a side business with a steady monthly profit (profit, not revenue)" },
    description: { ar: "القيمة الحالية = صافي ربح آخر شهر مكتمل.", en: "Current value = net profit of the last completed month." },
    area_key: "business",
    measurement_type: "financial",
    target_value: 1000,
    currency: "USD",
  },
  {
    title: { ar: "مشروع يمكن إدارته عن بُعد", en: "A business that can be run remotely" },
    description: { ar: "", en: "" },
    area_key: "business",
    measurement_type: "milestones",
  },
  {
    title: { ar: "الاستقلال المالي والاستقرار", en: "Financial independence and stability" },
    description: { ar: "", en: "" },
    area_key: "finance",
    measurement_type: "milestones",
  },
  {
    title: { ar: "تطوير المهارات واللياقة والانضباط والروحانية والعلاقات دون التضحية بمجال لصالح آخر", en: "Grow skills, fitness, discipline, spirituality and relationships without sacrificing one for another" },
    description: { ar: "", en: "" },
    area_key: "habits",
    measurement_type: "milestones",
  },
];

export const UNIVERSITY_TEMPLATE = {
  name: "Universität Duisburg-Essen",
  degree: "B.Sc. Informatik",
  modules: [
    { name: "Grundlagen der Programmiertechniken", is_focus: true },
    { name: "Mathematik", is_focus: true },
    { name: "Grundlagen der Technischen Informatik", is_focus: false },
    { name: "Logik", is_focus: false },
    { name: "Modellierung", is_focus: false },
  ],
};

export const BUSINESS_TEMPLATE = { name: "My Business", currency: "USD" };

export type HabitTemplate = {
  template_key: string;
  name: L;
  area_key: string;
  kind?: "build" | "reduce";
  measure?: "boolean" | "count" | "minutes" | "numeric";
  unit?: string;
  schedule: "daily" | "weekdays" | "weekly_count";
  schedule_days?: number[];
  weekly_target?: number;
  daily_target?: number;
  include: boolean;
};
export const HABIT_TEMPLATES: HabitTemplate[] = [
  { template_key: "gym", name: { ar: "النادي الرياضي", en: "Gym session" }, area_key: "health", schedule: "weekly_count", weekly_target: 4, include: true },
  { template_key: "quran", name: { ar: "قراءة القرآن", en: "Quran reading" }, area_key: "spirituality", schedule: "daily", include: true },
  { template_key: "adhkar", name: { ar: "الأذكار", en: "Adhkar" }, area_key: "spirituality", schedule: "daily", include: true },
  { template_key: "reading", name: { ar: "القراءة 20 دقيقة", en: "Read 20 minutes" }, area_key: "skills", measure: "minutes", unit: "min", daily_target: 20, schedule: "daily", include: false },
  { template_key: "ai_video", name: { ar: "تدريب إنتاج الفيديو بالذكاء الاصطناعي", en: "Practice AI video creation" }, area_key: "skills", schedule: "weekly_count", weekly_target: 3, include: false },
  { template_key: "social_media", name: { ar: "تقليل تصفّح وسائل التواصل", en: "Limit social media scrolling" }, area_key: "habits", kind: "reduce", measure: "minutes", unit: "min", daily_target: 60, schedule: "daily", include: false },
];

export type MetricTemplate = { template_key: string; name: L; unit: string; area_key: string; step: number; include: boolean };
export const METRIC_TEMPLATES: MetricTemplate[] = [
  { template_key: "study_hours", name: { ar: "ساعات الدراسة", en: "Study hours" }, unit: "h", area_key: "university", step: 0.5, include: true },
  { template_key: "business_hours", name: { ar: "ساعات العمل على المشروع", en: "Business work hours" }, unit: "h", area_key: "business", step: 0.5, include: true },
  { template_key: "deep_work", name: { ar: "جلسات العمل العميق", en: "Deep-work sessions" }, unit: "", area_key: "habits", step: 1, include: false },
  { template_key: "screen_time", name: { ar: "وقت الشاشة", en: "Screen time" }, unit: "h", area_key: "habits", step: 0.5, include: false },
];
