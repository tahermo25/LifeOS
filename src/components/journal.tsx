"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, NotebookPen, Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatDay } from "@/lib/dates";
import { keys, sb, useAreas, useJournal, useWrite } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { REFLECTION_FIELDS, type DailyCheckin, type JournalEntry, type ReflectionField } from "@/lib/types";
import { useLang, useProfile, useT } from "./providers";
import { Badge, Button, Card, ColorDot, ConfirmDialog, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, PageLoading, Scale, Select, Textarea } from "./ui";

const LABEL: Record<ReflectionField, DictKey> = {
  happened: "checkin.happened",
  went_well: "checkin.wentWell",
  problems: "checkin.problems",
  on_mind: "checkin.onMind",
  learned: "checkin.learned",
  change_tomorrow: "checkin.changeTomorrow",
};

type Item = { kind: "entry"; date: string; entry: JournalEntry } | { kind: "checkin"; date: string; checkin: DailyCheckin };

export function JournalView() {
  const t = useT();
  const lang = useLang();
  const entries = useJournal();
  const areas = useAreas();
  const reflections = useQuery({
    queryKey: ["daily_checkins", "reflections"],
    queryFn: async () => {
      const { data, error } = await sb()
        .from("daily_checkins")
        .select(`checkin_date,mood,status,${REFLECTION_FIELDS.join(",")}`)
        .or(REFLECTION_FIELDS.map((f) => `${f}.not.is.null`).join(","))
        .order("checkin_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as DailyCheckin[];
    },
  });
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Partial<JournalEntry> | null>(null);
  const [deleting, setDeleting] = useState<JournalEntry | null>(null);
  const del = useWrite((id: string) => sb().from("journal_entries").delete().eq("id", id), [keys.journal]);

  const items = useMemo(() => {
    const list: Item[] = [
      ...(entries.data ?? []).map((e) => ({ kind: "entry" as const, date: e.entry_date, entry: e })),
      ...(reflections.data ?? []).map((c) => ({ kind: "checkin" as const, date: c.checkin_date, checkin: c })),
    ];
    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? list.filter((it) =>
          it.kind === "entry"
            ? [it.entry.title, it.entry.body, it.entry.tags.join(" ")].join(" ").toLowerCase().includes(needle)
            : REFLECTION_FIELDS.some((f) => it.checkin[f]?.toLowerCase().includes(needle)),
        )
      : list;
    return filtered.sort((a, b) => (a.date === b.date ? (a.kind === "entry" ? -1 : 1) : a.date < b.date ? 1 : -1));
  }, [entries.data, reflections.data, q]);

  if (entries.isPending || reflections.isPending) return <PageLoading />;
  if (entries.error || reflections.error) return <ErrorBox error={entries.error || reflections.error} onRetry={() => (entries.refetch(), reflections.refetch())} />;

  const areaById = new Map((areas.data ?? []).map((a) => [a.id, a]));

  return (
    <>
      <PageHeader
        title={t("journal.title")}
        actions={
          <Button variant="primary" onClick={() => setEditing({})}>
            <Plus className="size-4" /> {t("journal.new")}
          </Button>
        }
      />
      <div className="relative mb-5">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <Input className="ps-9" placeholder={t("journal.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<NotebookPen className="size-8" />} title={t("journal.empty")} />
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((it) =>
            it.kind === "entry" ? (
              <Card key={`e-${it.entry.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-faint">{formatDay(it.date, lang)}</p>
                    {it.entry.title && (
                      <h3 className="mt-0.5 font-semibold" dir="auto">
                        {it.entry.title}
                      </h3>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon" onClick={() => setEditing(it.entry)} aria-label={t("common.edit")}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => setDeleting(it.entry)} aria-label={t("common.delete")}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-fg/90" dir="auto">
                  {it.entry.body}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {it.entry.life_area_id && areaById.get(it.entry.life_area_id) && (
                    <Badge>
                      <ColorDot color={areaById.get(it.entry.life_area_id)!.color} /> {areaById.get(it.entry.life_area_id)!.name}
                    </Badge>
                  )}
                  {it.entry.tags.map((tag) => (
                    <Badge key={tag} tone="accent">
                      #{tag}
                    </Badge>
                  ))}
                </div>
              </Card>
            ) : (
              <Card key={`c-${it.date}`} className="border-dashed">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs text-faint">
                    <CalendarCheck className="size-3.5" /> {formatDay(it.date, lang)} · {t("journal.fromCheckin")}
                  </p>
                  <Link href={`/checkin?date=${it.date}`} className="text-xs text-accent hover:underline">
                    {t("common.edit")}
                  </Link>
                </div>
                <dl className="mt-2 flex flex-col gap-2">
                  {REFLECTION_FIELDS.filter((f) => it.checkin[f]).map((f) => (
                    <div key={f}>
                      <dt className="text-xs font-medium text-muted">{t(LABEL[f])}</dt>
                      <dd className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">
                        {it.checkin[f]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ),
          )}
        </div>
      )}
      <EntryForm entry={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} body={t("journal.deleteWarn")} loading={del.isPending} onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })} />
    </>
  );
}

function EntryForm({ entry, onClose }: { entry: Partial<JournalEntry> | null; onClose: () => void }) {
  if (!entry) return null;
  return <EntryFormInner key={entry.id ?? "new"} entry={entry} onClose={onClose} />;
}

function EntryFormInner({ entry, onClose }: { entry: Partial<JournalEntry>; onClose: () => void }) {
  const t = useT();
  const { today, profile } = useProfile();
  const areas = useAreas();
  const draftKey = `lifeos:journal-draft:${profile.id}`;
  const [e, setE] = useState<Partial<JournalEntry> & { tagText?: string }>(() => {
    let base: Partial<JournalEntry> & { tagText?: string } = { entry_date: today, body: "", ...entry, tagText: (entry.tags ?? []).join(", ") };
    if (!entry.id) {
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) base = { ...base, ...JSON.parse(raw) };
      } catch {}
    }
    return base;
  });

  // Unsaved new entries are kept on this device until saved.
  useEffect(() => {
    if (!entry.id && (e.body || e.title)) localStorage.setItem(draftKey, JSON.stringify({ title: e.title, body: e.body, entry_date: e.entry_date, tagText: e.tagText }));
  }, [e, entry, draftKey]);

  const save = useWrite(
    (row: Record<string, unknown>) => (e.id ? sb().from("journal_entries").update(row).eq("id", e.id) : sb().from("journal_entries").insert(row)),
    [keys.journal],
  );

  const submit = () => {
    if (!e.body?.trim() && !e.title?.trim()) return;
    const tags = Array.from(new Set((e.tagText ?? "").split(/[,،]/).map((s) => s.trim().replace(/^#/, "")).filter(Boolean))).slice(0, 20);
    save.mutate(
      { entry_date: e.entry_date, title: e.title?.trim() || null, body: e.body ?? "", life_area_id: e.life_area_id || null, tags, mood: e.mood ?? null },
      {
        onSuccess: () => {
          if (!e.id) localStorage.removeItem(draftKey);
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={e.id ? t("common.edit") : t("journal.new")}
      footer={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.date")}>
            <Input type="date" value={e.entry_date ?? ""} max={today} onChange={(x) => setE({ ...e, entry_date: x.target.value })} />
          </Field>
          <Field label={t("common.area")}>
            <Select value={e.life_area_id ?? ""} onChange={(x) => setE({ ...e, life_area_id: x.target.value || null })}>
              <option value="">{t("common.none")}</option>
              {areas.data
                ?.filter((a) => !a.archived_at)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <Field label={t("journal.entryTitle")}>
          <Input value={e.title ?? ""} maxLength={200} onChange={(x) => setE({ ...e, title: x.target.value })} />
        </Field>
        <Textarea rows={10} placeholder={t("journal.body")} maxLength={100000} value={e.body ?? ""} onChange={(x) => setE({ ...e, body: x.target.value })} autoFocus />
        <Field label={t("journal.tags")}>
          <Input value={e.tagText ?? ""} onChange={(x) => setE({ ...e, tagText: x.target.value })} />
        </Field>
        <Field label={t("checkin.howFelt")} group>
          <Scale value={e.mood ?? null} onChange={(v) => setE({ ...e, mood: v })} emoji />
        </Field>
      </div>
    </Modal>
  );
}
