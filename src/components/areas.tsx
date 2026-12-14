"use client";

import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Pencil, Plus, Shapes, Trash2 } from "lucide-react";
import { useState } from "react";
import { keys, sb, useAreas, useGoals, useHabits, useWrite } from "@/lib/data";
import type { LifeArea } from "@/lib/types";
import { useT } from "./providers";
import { Badge, Button, Card, ColorDot, ConfirmDialog, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, PageLoading, Textarea, Toggle } from "./ui";

const COLORS = ["#5B8DEF", "#E0A640", "#9B7BEA", "#3BB2A6", "#3BB273", "#4FA3E0", "#E57A9A", "#C9A66B", "#7C8BA6", "#E5675D"];

export function AreasView() {
  const t = useT();
  const areas = useAreas();
  const goals = useGoals();
  const habits = useHabits();
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Partial<LifeArea> | null>(null);
  const [deleting, setDeleting] = useState<LifeArea | null>(null);

  const save = useWrite(
    (a: Partial<LifeArea>) =>
      a.id
        ? sb().from("life_areas").update({ name: a.name, description: a.description, color: a.color }).eq("id", a.id)
        : sb().from("life_areas").insert({ name: a.name, description: a.description, color: a.color, sort_order: (areas.data?.length ?? 0) + 1 }),
    [keys.areas],
  );
  const archive = useWrite((a: LifeArea) => sb().from("life_areas").update({ archived_at: a.archived_at ? null : new Date().toISOString() }).eq("id", a.id), [keys.areas]);
  const del = useWrite((id: string) => sb().from("life_areas").delete().eq("id", id), [keys.areas, keys.goals, keys.habits]);
  const swap = useWrite(
    async ([a, b]: [LifeArea, LifeArea]) => {
      const r1 = await sb().from("life_areas").update({ sort_order: b.sort_order }).eq("id", a.id);
      if (r1.error) return r1;
      return sb().from("life_areas").update({ sort_order: a.sort_order }).eq("id", b.id);
    },
    [keys.areas],
  );

  if (areas.isPending) return <PageLoading />;
  if (areas.error) return <ErrorBox error={areas.error} onRetry={() => areas.refetch()} />;

  const list = areas.data.filter((a) => showArchived || !a.archived_at);
  // Normalise sort_order to the visible order so swaps are always meaningful.
  const ordered = list.map((a, i) => ({ ...a, sort_order: i }));

  return (
    <>
      <PageHeader
        title={t("areas.title")}
        actions={
          <>
            <Toggle checked={showArchived} onChange={setShowArchived} label={<span className="text-xs text-muted">{t("common.showArchived")}</span>} />
            <Button variant="primary" onClick={() => setEditing({ name: "", color: COLORS[0] })}>
              <Plus className="size-4" /> {t("areas.new")}
            </Button>
          </>
        }
      />
      {list.length === 0 ? (
        <EmptyState icon={<Shapes className="size-8" />} title={t("areas.empty")} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {ordered.map((a, i) => {
            const g = goals.data?.filter((x) => x.life_area_id === a.id && !x.archived_at).length ?? 0;
            const h = habits.data?.filter((x) => x.life_area_id === a.id && x.status !== "archived").length ?? 0;
            return (
              <Card key={a.id} className={a.archived_at ? "opacity-60" : ""}>
                <div className="flex items-start gap-3">
                  <ColorDot color={a.color} className="mt-2 size-3" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium" dir="auto">
                      {a.name}
                    </p>
                    {a.description && (
                      <p className="mt-1 line-clamp-2 text-sm text-muted" dir="auto">
                        {a.description}
                      </p>
                    )}
                    <div className="mt-2 flex gap-2">
                      <Badge>
                        {g} {t("areas.goals")}
                      </Badge>
                      <Badge>
                        {h} {t("areas.habits")}
                      </Badge>
                      {a.archived_at && <Badge tone="warn">{t("common.archived")}</Badge>}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap justify-end gap-1">
                  <Button variant="ghost" size="icon" disabled={i === 0} onClick={() => swap.mutate([ordered[i], ordered[i - 1]])} aria-label={t("common.moveUp")}>
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" disabled={i === ordered.length - 1} onClick={() => swap.mutate([ordered[i], ordered[i + 1]])} aria-label={t("common.moveDown")}>
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setEditing(a)} aria-label={t("common.edit")}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => archive.mutate(a)} aria-label={a.archived_at ? t("common.unarchive") : t("common.archive")}>
                    {a.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setDeleting(a)} aria-label={t("common.delete")}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? t("areas.edit") : t("areas.new")}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
            <Button
              variant="primary"
              loading={save.isPending}
              disabled={!editing?.name?.trim()}
              onClick={() => editing && save.mutate({ ...editing, name: editing.name!.trim() }, { onSuccess: () => setEditing(null) })}
            >
              {t("common.save")}
            </Button>
          </>
        }
      >
        {editing && (
          <div className="flex flex-col gap-4">
            <Field label={t("common.name")}>
              <Input value={editing.name ?? ""} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
            </Field>
            <Field label={t("common.description")}>
              <Textarea value={editing.description ?? ""} maxLength={2000} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            </Field>
            <Field label={t("common.color")} group>
              <div className="flex flex-wrap gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEditing({ ...editing, color: c })}
                    className={`size-8 rounded-full border-2 ${editing.color === c ? "border-fg" : "border-transparent"}`}
                    style={{ background: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </Field>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        body={t("areas.deleteWarn")}
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  );
}
