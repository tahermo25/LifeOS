"use client";

import { useMemo } from "react";
import { z } from "zod";
import { keys, sb, useAreas, useGoals, useWrite } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { GOAL_LEVELS, GOAL_STATUSES, MEASUREMENT_TYPES, type Goal, type GoalLevel } from "@/lib/types";
import { useProfile, useT } from "./providers";
import { Button, Field, Input, Modal, Select, Textarea } from "./ui";
import { useState } from "react";

export type GoalDraft = Partial<Goal>;

const num = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().finite().nullable());
const schema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(5000).nullable(),
    level: z.enum(GOAL_LEVELS as [GoalLevel, ...GoalLevel[]]),
    life_area_id: z.string().uuid().nullable(),
    parent_id: z.string().uuid().nullable(),
    start_date: z.string().nullable(),
    target_date: z.string().nullable(),
    status: z.enum(GOAL_STATUSES as [string, ...string[]]),
    priority: z.coerce.number().int().min(1).max(4),
    measurement_type: z.enum(MEASUREMENT_TYPES as [string, ...string[]]),
    start_value: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().finite()),
    target_value: num,
    current_value: num,
    unit: z.string().max(30).nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
    notes: z.string().max(20000).nullable(),
  })
  .refine((g) => !g.start_date || !g.target_date || g.target_date >= g.start_date, { message: "target_date < start_date", path: ["target_date"] });

const nz = (s: unknown) => (typeof s === "string" && s.trim() === "" ? null : s ?? null);

/** Descendant ids of a goal (cannot be chosen as its parent). */
function descendants(goals: Goal[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const g of goals) {
      if (g.parent_id && out.has(g.parent_id) && !out.has(g.id)) {
        out.add(g.id);
        grew = true;
      }
    }
  }
  return out;
}

type FormProps = { draft: GoalDraft | null; onClose: () => void; onSaved?: (id: string) => void };

export function GoalFormModal(props: FormProps) {
  if (!props.draft) return null;
  return <GoalFormInner key={props.draft.id ?? "new"} {...props} draft={props.draft} />;
}

function GoalFormInner({ draft, onClose, onSaved }: FormProps & { draft: GoalDraft }) {
  const t = useT();
  const { today } = useProfile();
  const areas = useAreas();
  const goals = useGoals();
  const [g, setG] = useState<GoalDraft>(() => ({ level: "annual", status: "active", priority: 2, measurement_type: "milestones", start_date: today, start_value: 0, ...draft }));
  const [err, setErr] = useState<string | null>(null);

  const blocked = useMemo(() => (g.id && goals.data ? descendants(goals.data, g.id) : new Set<string>()), [g.id, goals.data]);

  const save = useWrite(
    async (row: Record<string, unknown>) => {
      if (g.id) return sb().from("goals").update(row).eq("id", g.id);
      const res = await sb().from("goals").insert(row).select("id").single();
      if (res.error || !res.data) return res;
      const id = res.data.id as string;
      // An initial value is recorded in the history too.
      if (row.current_value !== null && row.current_value !== undefined) {
        const log = await sb().from("goal_progress_log").insert({ goal_id: id, recorded_on: today, value: row.current_value, note: null });
        if (log.error) return log;
      }
      onSaved?.(id);
      return res;
    },
    [keys.goals],
  );

  function submit() {
    const parsed = schema.safeParse({
      ...g,
      description: nz(g.description),
      life_area_id: nz(g.life_area_id),
      parent_id: nz(g.parent_id),
      start_date: nz(g.start_date),
      target_date: nz(g.target_date),
      unit: nz(g.unit),
      currency: nz(g.currency),
      notes: nz(g.notes),
    });
    if (!parsed.success) return setErr(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(" · "));
    setErr(null);
    save.mutate(parsed.data, { onSuccess: onClose });
  }

  const mt = g.measurement_type;
  const valued = mt === "numeric" || mt === "financial" || mt === "percentage";

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={g.id ? t("goals.edit") : t("goals.new")}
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
          <Input value={g.title ?? ""} maxLength={200} onChange={(e) => setG({ ...g, title: e.target.value })} autoFocus />
        </Field>
        <Field label={t("goals.level")}>
          <Select value={g.level} onChange={(e) => setG({ ...g, level: e.target.value as GoalLevel })}>
            {GOAL_LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`level.${l}` as DictKey)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("common.area")}>
          <Select value={g.life_area_id ?? ""} onChange={(e) => setG({ ...g, life_area_id: e.target.value || null })}>
            <option value="">{t("common.none")}</option>
            {areas.data
              ?.filter((a) => !a.archived_at || a.id === g.life_area_id)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t("goals.parent")} className="sm:col-span-2">
          <Select value={g.parent_id ?? ""} onChange={(e) => setG({ ...g, parent_id: e.target.value || null })}>
            <option value="">{t("common.none")}</option>
            {goals.data
              ?.filter((x) => !blocked.has(x.id) && (!x.archived_at || x.id === g.parent_id))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  [{t(`level.${x.level}` as DictKey)}] {x.title}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t("common.status")}>
          <Select value={g.status} onChange={(e) => setG({ ...g, status: e.target.value as Goal["status"] })}>
            {GOAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}` as DictKey)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("common.priority")}>
          <Select value={g.priority} onChange={(e) => setG({ ...g, priority: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((p) => (
              <option key={p} value={p}>
                {t(`priority.${p}` as DictKey)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("common.startDate")}>
          <Input type="date" value={g.start_date ?? ""} onChange={(e) => setG({ ...g, start_date: e.target.value })} />
        </Field>
        <Field label={t("common.targetDate")}>
          <Input type="date" value={g.target_date ?? ""} onChange={(e) => setG({ ...g, target_date: e.target.value })} />
        </Field>
        <Field label={t("goals.measurement")} className="sm:col-span-2">
          <Select value={mt} onChange={(e) => setG({ ...g, measurement_type: e.target.value as Goal["measurement_type"] })}>
            {MEASUREMENT_TYPES.map((m) => (
              <option key={m} value={m}>
                {t(`measure.${m}` as DictKey)}
              </option>
            ))}
          </Select>
        </Field>
        {valued && (
          <>
            {mt !== "percentage" && (
              <Field label={t("goals.startValue")}>
                <Input type="number" step="any" value={g.start_value ?? 0} onChange={(e) => setG({ ...g, start_value: e.target.value as unknown as number })} />
              </Field>
            )}
            {mt !== "percentage" && (
              <Field label={t("goals.targetValue")}>
                <Input type="number" step="any" value={g.target_value ?? ""} onChange={(e) => setG({ ...g, target_value: e.target.value as unknown as number })} />
              </Field>
            )}
            {!g.id && (
              <Field label={t("goals.currentValue")}>
                <Input type="number" step="any" value={g.current_value ?? ""} onChange={(e) => setG({ ...g, current_value: e.target.value as unknown as number })} />
              </Field>
            )}
            {mt === "financial" ? (
              <Field label={t("goals.currency")}>
                <Select value={g.currency ?? "USD"} onChange={(e) => setG({ ...g, currency: e.target.value })} dir="ltr">
                  {["USD", "EUR", "AED", "SAR"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
            ) : mt === "numeric" ? (
              <Field label={t("common.unit")}>
                <Input value={g.unit ?? ""} maxLength={30} onChange={(e) => setG({ ...g, unit: e.target.value })} />
              </Field>
            ) : null}
          </>
        )}
        <Field label={t("common.description")} className="sm:col-span-2">
          <Textarea value={g.description ?? ""} maxLength={5000} onChange={(e) => setG({ ...g, description: e.target.value })} />
        </Field>
        <Field label={t("common.notes")} className="sm:col-span-2">
          <Textarea value={g.notes ?? ""} maxLength={20000} onChange={(e) => setG({ ...g, notes: e.target.value })} />
        </Field>
      </div>
      {err && (
        <p className="mt-3 text-sm text-danger" dir="ltr">
          {err}
        </p>
      )}
    </Modal>
  );
}
