"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatNumber, timezoneOptions } from "@/lib/dates";
import type { DictKey } from "@/lib/i18n/dict";
import { AREA_TEMPLATES, BUSINESS_TEMPLATE, GOAL_TEMPLATES, HABIT_TEMPLATES, METRIC_TEMPLATES, UNIVERSITY_TEMPLATE, VISION_TARGET_DATE } from "@/lib/templates";
import type { CheckinConfig, Profile } from "@/lib/types";
import { setPrefCookie, useLang, useT } from "./providers";
import { Badge, Button, Card, ColorDot, ErrorBox, Field, Input, Select, Toggle, cx } from "./ui";

function withoutInclude<T extends { include: boolean }>(x: T): Omit<T, "include"> {
  const copy: Partial<T> = { ...x };
  delete copy.include;
  return copy as Omit<T, "include">;
}

const STEPS: DictKey[] = ["onb.step.basics", "onb.step.areas", "onb.step.vision", "onb.step.study", "onb.step.business", "onb.step.habits", "onb.step.fields"];

export function OnboardingWizard({ profile }: { profile: Profile }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [name, setName] = useState(profile.display_name ?? "");
  const [tz, setTz] = useState(profile.timezone || "Europe/Berlin");
  const [areas, setAreas] = useState(AREA_TEMPLATES.map((a) => ({ template_key: a.template_key, name: a.name[lang], icon: a.icon, color: a.color, include: true })));
  const [goals, setGoals] = useState(
    GOAL_TEMPLATES.map((g) => ({ ...g, title: g.title[lang], description: g.description[lang], target_date: VISION_TARGET_DATE, include: true })),
  );
  const [uni, setUni] = useState({ name: UNIVERSITY_TEMPLATE.name, degree: UNIVERSITY_TEMPLATE.degree, include: true, expected_graduation: VISION_TARGET_DATE });
  const [modules, setModules] = useState(UNIVERSITY_TEMPLATE.modules);
  const [biz, setBiz] = useState({ ...BUSINESS_TEMPLATE, include: true });
  const [habits, setHabits] = useState(HABIT_TEMPLATES.map((h) => ({ ...h, name: h.name[lang] })));
  const [metrics, setMetrics] = useState(METRIC_TEMPLATES.map((m) => ({ ...m, name: m.name[lang] })));
  const [cfg, setCfg] = useState<CheckinConfig>({ ...profile.checkin_config });

  const areaKeys = new Set(areas.filter((a) => a.include).map((a) => a.template_key));
  const keyOrNull = (k: string) => (areaKeys.has(k) ? k : null);

  async function finish() {
    setSaving(true);
    setError(null);
    const payload = {
      display_name: name,
      language: lang,
      timezone: tz,
      checkin_config: cfg,
      areas: areas.filter((a) => a.include && a.name.trim()).map((a) => ({ template_key: a.template_key, icon: a.icon, color: a.color, name: a.name.trim() })),
      goals: goals
        .filter((g) => g.include && g.title.trim())
        .map((g) => ({ title: g.title.trim(), description: g.description, area_key: keyOrNull(g.area_key), measurement_type: g.measurement_type, target_value: g.target_value ?? "", currency: g.currency ?? "", unit: g.unit ?? "", target_date: g.target_date })),
      habits: habits
        .filter((h) => h.include && h.name.trim())
        .map((h) => ({ ...withoutInclude(h), name: h.name.trim(), area_key: keyOrNull(h.area_key), weekly_target: h.weekly_target ?? "", daily_target: h.daily_target ?? "" })),
      metrics: metrics.filter((m) => m.include && m.name.trim()).map((m) => ({ ...withoutInclude(m), area_key: keyOrNull(m.area_key) })),
      university: uni.include ? { name: uni.name, degree: uni.degree, expected_graduation: uni.expected_graduation, courses: modules.filter((m) => m.name.trim()) } : null,
      business: biz.include ? { name: biz.name, currency: biz.currency } : null,
    };
    const { error } = await supabaseBrowser().rpc("complete_onboarding", { p: payload });
    setSaving(false);
    if (error) return setError(error);
    router.replace("/checkin");
    router.refresh();
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 pb-32">
      <h1 className="text-2xl font-semibold">{t("onb.title")}</h1>
      <p className="mt-1 text-sm text-muted">{t("onb.intro")}</p>

      <ol className="mt-6 flex flex-wrap gap-1.5">
        {STEPS.map((k, i) => (
          <li key={k}>
            <button
              onClick={() => setStep(i)}
              className={cx("rounded-full px-3 py-1 text-xs", i === step ? "bg-accent text-white" : i < step ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted")}
            >
              {i + 1}. {t(k)}
            </button>
          </li>
        ))}
      </ol>

      <Card className="mt-5">
        {step === 0 && (
          <div className="flex flex-col gap-4">
            <Field label={t("auth.displayName")}>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </Field>
            <Field label={t("settings.language")}>
              <Select
                value={lang}
                onChange={(e) => {
                  setPrefCookie("lifeos_lang", e.target.value);
                  window.location.reload();
                }}
              >
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </Select>
            </Field>
            <Field label={t("settings.timezone")}>
              <Select value={tz} onChange={(e) => setTz(e.target.value)} dir="ltr">
                {timezoneOptions(tz).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-2">
            {areas.map((a, i) => (
              <div key={i} className="flex items-center gap-3">
                <Toggle checked={a.include} onChange={(v) => setAreas(areas.map((x, j) => (j === i ? { ...x, include: v } : x)))} />
                <input type="color" value={a.color} onChange={(e) => setAreas(areas.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} className="size-8 shrink-0 cursor-pointer rounded border-0 bg-transparent" aria-label={t("common.color")} />
                <Input value={a.name} onChange={(e) => setAreas(areas.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} disabled={!a.include} />
              </div>
            ))}
            <Button size="sm" variant="ghost" className="self-start" onClick={() => setAreas([...areas, { template_key: `custom_${areas.length}`, name: "", icon: "circle", color: "#7C8BA6", include: true }])}>
              <Plus className="size-4" /> {t("onb.addArea")}
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-4">
            {goals.map((g, i) => (
              <div key={i} className={cx("rounded-xl border border-line p-3", !g.include && "opacity-50")}>
                <div className="flex items-start gap-3">
                  <Toggle checked={g.include} onChange={(v) => setGoals(goals.map((x, j) => (j === i ? { ...x, include: v } : x)))} />
                  <div className="flex flex-1 flex-col gap-2">
                    <Input value={g.title} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <Badge>{t(`measure.${g.measurement_type}` as DictKey)}</Badge>
                      {g.target_value && (
                        <Badge tone="accent">
                          {formatNumber(g.target_value)} {g.currency}
                        </Badge>
                      )}
                      <span>
                        {t("common.targetDate")}: {g.target_date}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            <Button
              size="sm"
              variant="ghost"
              className="self-start"
              onClick={() => setGoals([...goals, { title: { ar: "", en: "" }[lang], description: "", area_key: "", measurement_type: "milestones", target_date: VISION_TARGET_DATE, include: true }])}
            >
              <Plus className="size-4" /> {t("onb.addGoal")}
            </Button>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-4">
            <Toggle checked={uni.include} onChange={(v) => setUni({ ...uni, include: v })} label={t("onb.include")} />
            <Field label={t("onb.university")}>
              <Input value={uni.name} onChange={(e) => setUni({ ...uni, name: e.target.value })} disabled={!uni.include} />
            </Field>
            <Field label={t("onb.degree")}>
              <Input value={uni.degree} onChange={(e) => setUni({ ...uni, degree: e.target.value })} disabled={!uni.include} />
            </Field>
            <div>
              <p className="mb-2 text-sm font-medium">{t("onb.modules")}</p>
              <div className="flex flex-col gap-2">
                {modules.map((m, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input value={m.name} dir="ltr" onChange={(e) => setModules(modules.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} disabled={!uni.include} />
                    <Toggle checked={m.is_focus} onChange={(v) => setModules(modules.map((x, j) => (j === i ? { ...x, is_focus: v } : x)))} label={<span className="whitespace-nowrap text-xs">{t("onb.focus")}</span>} />
                    <Button variant="ghost" size="icon" onClick={() => setModules(modules.filter((_, j) => j !== i))} aria-label={t("common.delete")}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" className="self-start" onClick={() => setModules([...modules, { name: "", is_focus: false }])}>
                  <Plus className="size-4" /> {t("onb.addModule")}
                </Button>
              </div>
            </div>
            <p className="text-xs text-faint">{t("onb.later")}</p>
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-4">
            <Toggle checked={biz.include} onChange={(v) => setBiz({ ...biz, include: v })} label={t("onb.include")} />
            <Field label={t("onb.businessName")}>
              <Input value={biz.name} onChange={(e) => setBiz({ ...biz, name: e.target.value })} disabled={!biz.include} />
            </Field>
            <Field label={t("onb.currency")}>
              <Select value={biz.currency} onChange={(e) => setBiz({ ...biz, currency: e.target.value })} disabled={!biz.include} dir="ltr">
                {["USD", "AED", "EUR", "SAR"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <p className="text-xs text-faint">{t("onb.later")}</p>
          </div>
        )}

        {step === 5 && (
          <div className="flex flex-col gap-3">
            {habits.map((h, i) => (
              <div key={h.template_key} className={cx("flex flex-wrap items-center gap-3 rounded-xl border border-line p-3", !h.include && "opacity-60")}>
                <Toggle checked={h.include} onChange={(v) => setHabits(habits.map((x, j) => (j === i ? { ...x, include: v } : x)))} />
                <Input className="min-w-40 flex-1" value={h.name} onChange={(e) => setHabits(habits.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                {h.schedule === "weekly_count" ? (
                  <label className="flex items-center gap-2 text-xs text-muted">
                    <Input type="number" min={1} max={7} className="w-16" value={h.weekly_target ?? 1} onChange={(e) => setHabits(habits.map((x, j) => (j === i ? { ...x, weekly_target: Number(e.target.value) } : x)))} />
                    {t("habits.weeklyTarget")}
                  </label>
                ) : h.daily_target !== undefined ? (
                  <label className="flex items-center gap-2 text-xs text-muted">
                    <Input type="number" min={0} className="w-20" value={h.daily_target} onChange={(e) => setHabits(habits.map((x, j) => (j === i ? { ...x, daily_target: Number(e.target.value) } : x)))} />
                    {h.kind === "reduce" ? t("habits.dailyLimit") : t("habits.dailyTarget")} ({h.unit})
                  </label>
                ) : (
                  <Badge>{t("habits.schedule.daily")}</Badge>
                )}
              </div>
            ))}
          </div>
        )}

        {step === 6 && (
          <div className="flex flex-col gap-3">
            <Toggle checked={cfg.show_prayers} onChange={(v) => setCfg({ ...cfg, show_prayers: v })} label={t("settings.showPrayers")} />
            <Toggle checked={cfg.show_scales} onChange={(v) => setCfg({ ...cfg, show_scales: v })} label={t("settings.showScales")} />
            <Toggle checked={cfg.show_sleep} onChange={(v) => setCfg({ ...cfg, show_sleep: v })} label={t("settings.showSleep")} />
            <Toggle checked={cfg.show_reflection} onChange={(v) => setCfg({ ...cfg, show_reflection: v })} label={t("settings.showReflection")} />
            <p className="mt-3 text-sm font-medium">{t("metrics.title")}</p>
            {metrics.map((m, i) => (
              <div key={m.template_key} className="flex items-center gap-3">
                <Toggle checked={m.include} onChange={(v) => setMetrics(metrics.map((x, j) => (j === i ? { ...x, include: v } : x)))} />
                <Input value={m.name} onChange={(e) => setMetrics(metrics.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <span className="w-8 text-xs text-faint">{m.unit}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {!!error && (
        <div className="mt-4">
          <ErrorBox error={error} />
        </div>
      )}

      <div className="mt-5 flex justify-between">
        <Button onClick={() => setStep(step - 1)} disabled={step === 0}>
          {t("common.prev")}
        </Button>
        {step < STEPS.length - 1 ? (
          <Button variant="primary" onClick={() => setStep(step + 1)}>
            {t("common.next")}
          </Button>
        ) : (
          <Button variant="primary" loading={saving} onClick={finish}>
            {t("onb.finish")}
          </Button>
        )}
      </div>
      <div className="mt-4 flex justify-center gap-1">
        {areas.filter((a) => a.include).map((a) => (
          <ColorDot key={a.template_key} color={a.color} />
        ))}
      </div>
    </main>
  );
}
