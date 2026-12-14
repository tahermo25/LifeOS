"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BACKUP_TABLES, download, exportAll, fetchTable, importBackup, toCSV, type BackupTable, type ImportReport } from "@/lib/backup";
import { timezoneOptions } from "@/lib/dates";
import { keys, sb, useHabits, useMetrics, useWrite } from "@/lib/data";
import type { DictKey } from "@/lib/i18n/dict";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { CheckinConfig, Metric, Profile } from "@/lib/types";
import { applyTheme, setPrefCookie, useProfile, useT, useToast } from "./providers";
import { Badge, Button, Card, ConfirmDialog, Field, Input, Modal, PageHeader, Select, Toggle } from "./ui";

export function SettingsView() {
  const t = useT();
  return (
    <>
      <PageHeader title={t("settings.title")} />
      <div className="flex flex-col gap-5">
        <ProfileSection />
        <CheckinSection />
        <DataSection />
        <Card title={t("settings.ai")}>
          <AiSection />
        </Card>
        <DangerSection />
      </div>
    </>
  );
}

function useProfileUpdate() {
  const { profile, setProfile } = useProfile();
  const toast = useToast();
  const t = useT();
  return async (patch: Partial<Profile>) => {
    const { data, error } = await sb().from("profiles").update(patch).eq("id", profile.id).select("*").single();
    if (error) return toast(`${t("common.error")}: ${error.message}`, "error");
    setProfile(data as Profile);
    toast(t("common.saved"));
    return data as Profile;
  };
}

function ProfileSection() {
  const t = useT();
  const { profile, email } = useProfile();
  const update = useProfileUpdate();
  const [name, setName] = useState(profile.display_name ?? "");
  const [pw, setPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const toast = useToast();

  return (
    <Card title={t("settings.profile")}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("auth.displayName")}>
          <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={() => name !== (profile.display_name ?? "") && update({ display_name: name.trim() || null })} />
        </Field>
        <Field label={t("auth.email")}>
          <Input value={email} disabled dir="ltr" />
        </Field>
        <Field label={t("settings.language")}>
          <Select
            value={profile.language}
            onChange={async (e) => {
              const p = await update({ language: e.target.value as Profile["language"] });
              if (p) {
                setPrefCookie("lifeos_lang", p.language);
                window.location.reload();
              }
            }}
          >
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </Select>
        </Field>
        <Field label={t("settings.theme")}>
          <Select
            value={profile.theme}
            onChange={async (e) => {
              const p = await update({ theme: e.target.value as Profile["theme"] });
              if (p) {
                setPrefCookie("lifeos_theme", p.theme);
                applyTheme(p.theme);
              }
            }}
          >
            {(["dark", "light", "system"] as const).map((th) => (
              <option key={th} value={th}>
                {t(`settings.theme.${th}` as DictKey)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("settings.timezone")} hint={t("settings.tzNote")}>
          <Select value={profile.timezone} dir="ltr" onChange={(e) => update({ timezone: e.target.value })}>
            {timezoneOptions(profile.timezone).map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("settings.weekStart")}>
          <Select value={profile.week_starts_on} onChange={(e) => update({ week_starts_on: Number(e.target.value) })}>
            {[1, 6, 0].map((d) => (
              <option key={d} value={d}>
                {t(`weekday.${d}` as DictKey)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <form
        className="mt-5 flex flex-wrap items-end gap-2 border-t border-line pt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw.length < 8) return toast(t("auth.passwordRule"), "error");
          setPwBusy(true);
          const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
          setPwBusy(false);
          if (error) return toast(error.message, "error");
          setPw("");
          toast(t("auth.passwordUpdated"));
        }}
      >
        <Field label={t("settings.changePassword")} hint={t("auth.passwordRule")} className="min-w-52 flex-1">
          <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} />
        </Field>
        <Button type="submit" loading={pwBusy}>
          {t("common.save")}
        </Button>
      </form>
    </Card>
  );
}

function CheckinSection() {
  const t = useT();
  const { profile } = useProfile();
  const update = useProfileUpdate();
  const habits = useHabits();
  const metrics = useMetrics();
  const [editing, setEditing] = useState<Partial<Metric> | null>(null);
  const [deleting, setDeleting] = useState<Metric | null>(null);
  const cfg = profile.checkin_config;
  const setCfg = (patch: Partial<CheckinConfig>) => update({ checkin_config: { ...cfg, ...patch } });

  const toggleHabit = useWrite((v: { id: string; on: boolean }) => sb().from("habits").update({ show_in_checkin: v.on }).eq("id", v.id), [keys.habits]);
  const toggleMetric = useWrite((v: { id: string; on: boolean }) => sb().from("metrics").update({ show_in_checkin: v.on }).eq("id", v.id), [keys.metrics]);
  const archiveMetric = useWrite((m: Metric) => sb().from("metrics").update({ archived_at: m.archived_at ? null : new Date().toISOString() }).eq("id", m.id), [keys.metrics]);
  const delMetric = useWrite((id: string) => sb().from("metrics").delete().eq("id", id), [keys.metrics, ["metric_values"]]);
  const saveMetric = useWrite(
    (m: Partial<Metric>) => {
      const row = {
        name: m.name!.trim(),
        unit: m.unit?.trim() || null,
        input_type: m.input_type ?? "number",
        step: Number(m.step) > 0 ? Number(m.step) : 0.5,
        min_value: m.min_value === null || m.min_value === undefined || (m.min_value as unknown) === "" ? null : Number(m.min_value),
        max_value: m.max_value === null || m.max_value === undefined || (m.max_value as unknown) === "" ? null : Number(m.max_value),
      };
      return m.id ? sb().from("metrics").update(row).eq("id", m.id) : sb().from("metrics").insert({ ...row, sort_order: (metrics.data?.length ?? 0) + 1 });
    },
    [keys.metrics],
  );

  return (
    <Card title={t("settings.checkin")}>
      <div id="checkin" className="scroll-mt-20" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Toggle checked={cfg.show_scales} onChange={(v) => setCfg({ show_scales: v })} label={t("settings.showScales")} />
        <Toggle checked={cfg.show_sleep} onChange={(v) => setCfg({ show_sleep: v })} label={t("settings.showSleep")} />
        <Toggle checked={cfg.show_prayers} onChange={(v) => setCfg({ show_prayers: v })} label={t("settings.showPrayers")} />
        <Toggle checked={cfg.show_reflection} onChange={(v) => setCfg({ show_reflection: v })} label={t("settings.showReflection")} />
      </div>

      <h3 className="mb-2 mt-6 text-sm font-semibold">{t("settings.habitsInCheckin")}</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {habits.data
          ?.filter((h) => h.status !== "archived")
          .map((h) => (
            <Toggle key={h.id} checked={h.show_in_checkin} onChange={(on) => toggleHabit.mutate({ id: h.id, on })} label={<span dir="auto">{h.name}</span>} />
          ))}
      </div>

      <div className="mb-2 mt-6 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t("metrics.title")}</h3>
        <Button size="sm" onClick={() => setEditing({ input_type: "number", step: 0.5 })}>
          <Plus className="size-4" /> {t("metrics.new")}
        </Button>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {metrics.data?.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
            <Toggle checked={m.show_in_checkin && !m.archived_at} disabled={!!m.archived_at} onChange={(on) => toggleMetric.mutate({ id: m.id, on })} />
            <span className={`flex-1 text-sm ${m.archived_at ? "text-faint" : ""}`} dir="auto">
              {m.name} {m.unit && <span className="text-faint">({m.unit})</span>}
            </span>
            <Badge>{t(`metrics.input.${m.input_type}` as DictKey)}</Badge>
            <div className="flex">
              <Button variant="ghost" size="icon" onClick={() => setEditing(m)} aria-label={t("common.edit")}>
                <Pencil className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => archiveMetric.mutate(m)} aria-label={t("common.archive")}>
                {m.archived_at ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setDeleting(m)} aria-label={t("common.delete")}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? t("common.edit") : t("metrics.new")}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
            <Button variant="primary" disabled={!editing?.name?.trim()} loading={saveMetric.isPending} onClick={() => editing && saveMetric.mutate(editing, { onSuccess: () => setEditing(null) })}>
              {t("common.save")}
            </Button>
          </>
        }
      >
        {editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("common.name")} className="sm:col-span-2">
              <Input value={editing.name ?? ""} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
            </Field>
            <Field label={t("metrics.inputType")}>
              <Select value={editing.input_type} onChange={(e) => setEditing({ ...editing, input_type: e.target.value as Metric["input_type"] })}>
                {(["number", "scale", "boolean"] as const).map((x) => (
                  <option key={x} value={x}>
                    {t(`metrics.input.${x}` as DictKey)}
                  </option>
                ))}
              </Select>
            </Field>
            {editing.input_type === "number" && (
              <>
                <Field label={t("common.unit")}>
                  <Input value={editing.unit ?? ""} maxLength={30} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} />
                </Field>
                <Field label={t("metrics.step")}>
                  <Input type="number" step="any" min={0.01} value={editing.step ?? 0.5} onChange={(e) => setEditing({ ...editing, step: e.target.value as unknown as number })} />
                </Field>
                <Field label={t("metrics.min")}>
                  <Input type="number" step="any" value={editing.min_value ?? ""} onChange={(e) => setEditing({ ...editing, min_value: e.target.value as unknown as number })} />
                </Field>
                <Field label={t("metrics.max")}>
                  <Input type="number" step="any" value={editing.max_value ?? ""} onChange={(e) => setEditing({ ...editing, max_value: e.target.value as unknown as number })} />
                </Field>
              </>
            )}
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} body={t("metrics.deleteWarn")} loading={delMetric.isPending} onConfirm={() => deleting && delMetric.mutate(deleting.id, { onSuccess: () => setDeleting(null) })} />
    </Card>
  );
}

function DataSection() {
  const t = useT();
  const toast = useToast();
  const qc = useQueryClient();
  const { profile } = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [table, setTable] = useState<BackupTable>("daily_checkins");
  const [report, setReport] = useState<ImportReport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stamp = () => new Date().toISOString().slice(0, 10);

  return (
    <Card title={t("settings.data")}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <Button
            loading={busy === "json"}
            onClick={async () => {
              setBusy("json");
              try {
                const data = await exportAll();
                download(`lifeos-backup-${stamp()}.json`, JSON.stringify(data, null, 2), "application/json");
              } catch (e) {
                toast(String((e as Error).message), "error");
              }
              setBusy(null);
            }}
          >
            <Download className="size-4" /> {t("settings.exportJson")}
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label={t("settings.exportCsv")} className="min-w-52">
            <Select value={table} onChange={(e) => setTable(e.target.value as BackupTable)} dir="ltr">
              {BACKUP_TABLES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Button
            loading={busy === "csv"}
            onClick={async () => {
              setBusy("csv");
              try {
                const rows = await fetchTable(table);
                download(`lifeos-${table}-${stamp()}.csv`, toCSV(rows), "text/csv;charset=utf-8");
              } catch (e) {
                toast(String((e as Error).message), "error");
              }
              setBusy(null);
            }}
          >
            <Download className="size-4" /> CSV
          </Button>
        </div>
        <div className="border-t border-line pt-4">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setBusy("import");
              setReport(null);
              try {
                if (f.size > 50 * 1024 * 1024) throw new Error("invalid");
                const json = JSON.parse(await f.text());
                const r = await importBackup(json, profile.id);
                setReport(r);
                qc.invalidateQueries();
                toast(t("settings.importDone"));
              } catch (err) {
                toast((err as Error).message === "invalid" || err instanceof SyntaxError ? t("settings.importInvalid") : String((err as Error).message), "error");
              }
              setBusy(null);
            }}
          />
          <Button loading={busy === "import"} onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> {t("settings.import")}
          </Button>
          <p className="mt-2 text-xs text-faint">{t("settings.importNote")}</p>
          {report && (
            <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2" dir="ltr">
              {report.map((r) => (
                <li key={r.table} className={r.error ? "text-danger" : "text-muted"}>
                  {r.table}: +{r.rows}
                  {r.error ? ` — ${r.error}` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}

function AiSection() {
  const t = useT();
  const { profile } = useProfile();
  const update = useProfileUpdate();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t("settings.aiNote")}</p>
      <Toggle checked={profile.ai_enabled} onChange={(v) => update({ ai_enabled: v, ai_include_journal: v ? profile.ai_include_journal : false })} label={t("settings.aiEnabled")} />
      <Toggle checked={profile.ai_include_journal} disabled={!profile.ai_enabled} onChange={(v) => update({ ai_include_journal: v })} label={t("settings.aiJournal")} />
    </div>
  );
}

function DangerSection() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const qc = useQueryClient();
  const [which, setWhich] = useState<"data" | "account" | null>(null);
  const [busy, setBusy] = useState(false);
  const [accountAvailable, setAccountAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/account/delete")
      .then((r) => r.json())
      .then((j) => setAccountAvailable(!!j.available))
      .catch(() => setAccountAvailable(false));
  }, []);

  async function confirm() {
    setBusy(true);
    if (which === "data") {
      const { error } = await sb().rpc("delete_all_my_data");
      setBusy(false);
      if (error) return toast(error.message, "error");
      qc.clear();
      router.replace("/onboarding");
      router.refresh();
    } else {
      const r = await fetch("/api/account/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: "DELETE" }) });
      setBusy(false);
      if (!r.ok) return toast((await r.json().catch(() => ({}))).error ?? t("common.error"), "error");
      qc.clear();
      await supabaseBrowser().auth.signOut();
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <Card title={t("settings.danger")} className="border-danger/30">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-md text-sm text-muted">{t("settings.deleteDataWarn")}</p>
          <Button variant="danger" onClick={() => setWhich("data")}>
            {t("settings.deleteData")}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="max-w-md text-sm text-muted">{accountAvailable === false ? t("settings.deleteUnavailable") : t("settings.deleteAccountWarn")}</p>
          <Button variant="danger" disabled={!accountAvailable} onClick={() => setWhich("account")}>
            {t("settings.deleteAccount")}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={!!which}
        onClose={() => setWhich(null)}
        body={which === "account" ? t("settings.deleteAccountWarn") : t("settings.deleteDataWarn")}
        requireText="DELETE"
        loading={busy}
        onConfirm={confirm}
        confirmLabel={which === "account" ? t("settings.deleteAccount") : t("settings.deleteData")}
      />
    </Card>
  );
}
