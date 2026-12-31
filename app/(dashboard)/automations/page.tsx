"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarClock, CheckCircle2, Eye, Loader2, Send, XCircle } from "lucide-react";
import {
  apiGetAppointmentReminder,
  apiPreviewAppointmentReminder,
  apiResetAppointmentReminder,
  apiRunAppointmentReminder,
  apiSaveAppointmentReminder,
} from "@/lib/api";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { NoAccess } from "@/components/NoAccess";
import { PageSpinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { LoadError, SectionCard, Toggle, errorMessage, inputCls, labelCls, primaryBtnCls, secondaryBtnCls } from "@/components/settings/shared";
import type { AppointmentReminderPage, AppointmentReminderPreview, AppointmentReminderSettings, ReminderKind } from "@/types";

// Automated messages (admins): messages the CRM sends by itself. For now the
// appointment reminder: ONE Utility template, sent 48 hours and/or 24 hours
// before each "Confirmed - D" appointment in Dok32 (only the timing differs). A
// patient's Confirm makes it "Confirmed - Hr" in Dok32; Reschedule goes to an agent
// (the API's utils/appointmentReminder.js).

const TZ = "Asia/Dubai";
const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const KIND_SHORT: Record<ReminderKind, string> = { h48: "48h", h24: "24h" };
const tomorrow = () => {
  const d = new Date(new Date().toLocaleDateString("en-CA", { timeZone: TZ }) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export default function AutomationsPage() {
  const { ready, can } = useCurrentUser();
  const allowed = can("settings:write");
  const toast = useToast();
  const [page, setPage] = useState<AppointmentReminderPage | null>(null);
  const [draft, setDraft] = useState<AppointmentReminderSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    return apiGetAppointmentReminder()
      .then((r) => { setPage(r.data); setDraft(r.data.settings); setLoadError(null); })
      .catch((e) => setLoadError(errorMessage(e, "Couldn't load the automated messages.")));
  }, []);
  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  const template = useMemo(() => page?.templates.find((t) => t.id === draft?.templateId) ?? null, [page, draft?.templateId]);

  if (!ready) return <PageSpinner />;
  if (!allowed) return <NoAccess what="automated messages" />;
  if (loadError) return <div className="p-6"><LoadError message={loadError} onRetry={load} /></div>;
  if (!page || !draft) return <PageSpinner label="Loading" />;

  const saved = page.settings;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<AppointmentReminderSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const need = template?.blanks ?? 0;
  const ready_ = !!template && !!draft.numberId && draft.blanks.length >= need && draft.blanks.slice(0, need).every(Boolean);
  const sampleOf = (key: string) => page.fields.find((f) => f.key === key)?.sample ?? "—";
  const filled = template ? template.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n) => (draft.blanks[Number(n) - 1] ? sampleOf(draft.blanks[Number(n) - 1]) : `[{{${n}}} not set]`)) : "";

  async function save(next: AppointmentReminderSettings, message = "Saved") {
    setSaving(true);
    try {
      const r = await apiSaveAppointmentReminder(next);
      setPage((p) => (p ? { ...p, settings: r.data } : p));
      setDraft(r.data);
      toast.success(message);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save."));
      load();
    } finally {
      setSaving(false);
    }
  }

  const line = page.lines.find((l) => l.id === draft.numberId);
  const lineTemplates = page.templates.filter((t) => !line || t.wabaId === line.wabaId);
  const s = page.stats;

  return (
    <div className="p-6 lg:p-8 bg-canvas min-h-full overflow-y-auto">
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="font-bold text-2xl text-gray-900">Automated messages</h1>
          <p className="text-sm text-gray-400 mt-0.5">Messages the CRM sends by itself, with an approved Utility template.</p>
        </div>

        <SectionCard
          title="Appointment reminder"
          description="One reminder message, sent 48 hours and/or 24 hours before each appointment marked “Confirmed - D” in Dok32 (one per phone). A reminder due in quiet hours (21:00–09:00) goes earlier. When the patient taps Confirm, the appointment becomes “Confirmed - Hr” in Dok32; Reschedule goes to an agent."
        >
          <div className="space-y-6">
            {/* Who + line */}
            <div>
              <p className={labelCls}>Who gets it</p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {[
                  { v: "test" as const, title: "Test: staff test phones only", sub: page.testPhones.length ? `Only appointments whose phone is a test phone (${page.testPhones.length} set in Settings → Campaign safety).` : "Add your phone in Settings → Campaign safety → Test phones, and make a dummy appointment for it." },
                  { v: "live" as const, title: "Live: every patient", sub: "Every appointment marked “Confirmed - D” in Dok32." },
                ].map((o) => (
                  <label key={o.v} className={`flex gap-3 p-3.5 rounded-xl cursor-pointer ${draft.mode === o.v ? "border-2 border-brand bg-brand/5" : "border border-gray-200 hover:bg-gray-50"}`}>
                    <input type="radio" name="mode" checked={draft.mode === o.v} onChange={() => set({ mode: o.v })} className="mt-1 accent-[#2f5540]" />
                    <span>
                      <span className="block text-[13.5px] font-semibold text-gray-800">{o.title}</span>
                      <span className="block text-[12px] text-gray-500 mt-0.5">{o.sub}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className={labelCls}>WhatsApp line</span>
                <select
                  value={draft.numberId ?? ""}
                  onChange={(e) => set({ numberId: e.target.value ? Number(e.target.value) : null, templateId: null, blanks: [], h48: { enabled: false }, h24: { enabled: false } })}
                  className={inputCls}
                >
                  <option value="">Choose…</option>
                  {page.lines.map((l) => <option key={l.id} value={l.id}>{l.label}{l.displayPhoneNumber ? ` · ${l.displayPhoneNumber}` : ""}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Reminder template (Utility)</span>
                <select value={draft.templateId ?? ""} onChange={(e) => set({ templateId: e.target.value ? Number(e.target.value) : null, blanks: [] })} disabled={!draft.numberId} className={inputCls}>
                  <option value="">{draft.numberId ? "Choose…" : "Choose the line first"}</option>
                  {lineTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.blanks ? ` · ${t.blanks} blanks` : ""}</option>)}
                </select>
                {!!draft.numberId && lineTemplates.length === 0 && <span className="block text-[11.5px] text-gray-400 mt-1">No approved Utility template on this line yet.</span>}
              </label>
            </div>

            {/* The one template: blanks + how it reads */}
            {template && (
              <div className="grid lg:grid-cols-2 gap-4">
                {need > 0 && (
                  <div>
                    <p className={labelCls}>What fills each blank</p>
                    <div className="rounded-xl border border-gray-200 divide-y divide-gray-100 bg-white">
                      {Array.from({ length: need }, (_, i) => (
                        <div key={i} className="flex items-center gap-2 px-3 py-1.5">
                          <span className="w-10 text-[12px] font-mono text-gray-500">{`{{${i + 1}}}`}</span>
                          <select
                            value={draft.blanks[i] ?? ""}
                            onChange={(e) => {
                              const next = [...draft.blanks];
                              while (next.length < need) next.push("");
                              next[i] = e.target.value;
                              set({ blanks: next });
                            }}
                            aria-label={`What fills {{${i + 1}}}`}
                            className="flex-1 min-w-0 text-[12.5px] bg-white border border-gray-200 rounded-lg px-2 py-1 cursor-pointer"
                          >
                            <option value="">Choose…</option>
                            {page.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <p className={labelCls}>How it reads</p>
                  <div className="rounded-xl bg-[#EFEAE2] p-2.5">
                    <div className="bg-white rounded-lg shadow-sm px-3 py-2">
                      <p className="text-[12.5px] text-gray-800 whitespace-pre-wrap leading-snug max-h-72 overflow-y-auto" dir="auto">{filled}</p>
                      {template.footer && <p className="text-[11px] text-gray-400 mt-1">{template.footer}</p>}
                      {!!template.buttons?.length && (
                        <div className="mt-1.5 border-t border-gray-100 pt-1 space-y-0.5">
                          {template.buttons.map((b, i) => (
                            <p key={i} className="text-center text-[12px] text-sky-600 font-medium">
                              {b.title}
                              {(b.type ?? "QUICK_REPLY") === "QUICK_REPLY" && i < 2 && <span className="text-gray-400 font-normal">{i === 0 ? " · confirmed by the patient" : " · to an agent"}</span>}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* When: the two sends of the same message */}
            <div>
              <p className={labelCls}>When it&apos;s sent</p>
              <div className="grid sm:grid-cols-2 gap-3">
                {page.kinds.map((k) => {
                  const on = saved[k.key].enabled;
                  return (
                    <div key={k.key} className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${on ? "border-emerald-200 bg-emerald-50/40" : "border-gray-200"}`}>
                      <div className="flex items-start gap-2.5">
                        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${on ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-400"}`}>
                          <BellRing className="w-4 h-4" />
                        </span>
                        <div>
                          <p className="text-[13.5px] font-bold text-gray-900">{k.label}</p>
                          <p className="text-[12px] text-gray-500">
                            {on ? "On" : "Off"}
                            {k.key === "h24" ? " · skipped if they answered the 48-hour one" : ""}
                          </p>
                        </div>
                      </div>
                      <Toggle
                        checked={on}
                        onChange={(next) => save({ ...draft, [k.key]: { enabled: next } }, next ? `"${k.label}" switched on` : `"${k.label}" switched off`)}
                        disabled={saving || (!on && (!ready_ || dirty))}
                        label={`${k.label} on`}
                      />
                    </div>
                  );
                })}
              </div>
              {(!ready_ || dirty) && !saved.h48.enabled && !saved.h24.enabled && (
                <p className="mt-2 text-[11.5px] text-amber-700">Choose the line, the template and every blank, and save, before switching a reminder on.</p>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className={labelCls}>Reply after Confirm</span>
                <textarea value={draft.confirmReply} onChange={(e) => set({ confirmReply: e.target.value })} rows={4} dir="auto" className={inputCls} />
                <span className="block text-[11.5px] text-gray-400 mt-1">The appointment becomes “Confirmed - Hr” in Dok32.</span>
              </label>
              <label className="block">
                <span className={labelCls}>Reply after Reschedule</span>
                <textarea value={draft.rescheduleReply} onChange={(e) => set({ rescheduleReply: e.target.value })} rows={4} dir="auto" className={inputCls} />
                <span className="block text-[11.5px] text-gray-400 mt-1">Sent when the chat goes to an agent, with a note saying which appointment.</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => save(draft)} disabled={saving || !dirty} className={primaryBtnCls}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save
              </button>
              {dirty && <span className="text-[12px] text-amber-700">Unsaved changes</span>}
            </div>
          </div>
        </SectionCard>

        <TestPanel page={page} dirty={dirty} onSent={load} />

        {/* History */}
        <SectionCard title="Last 30 days" description="Every reminder sent, and how the patient answered.">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-4">
            {[
              { label: "Sent", n: s.sent, icon: <Send className="w-3.5 h-3.5" /> },
              { label: "Confirmed", n: s.confirmed, icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> },
              { label: "Reschedule", n: s.reschedule, icon: <CalendarClock className="w-3.5 h-3.5 text-amber-600" /> },
              { label: "Failed", n: s.failed, icon: <XCircle className="w-3.5 h-3.5 text-red-500" /> },
              { label: "Skipped (opted out)", n: s.skipped, icon: null },
            ].map((x) => (
              <div key={x.label} className="rounded-xl border border-gray-100 px-3 py-2.5">
                <p className="text-[11.5px] text-gray-500 flex items-center gap-1">{x.icon}{x.label}</p>
                <p className="text-[20px] font-bold text-gray-900 tabular-nums">{x.n}</p>
              </div>
            ))}
          </div>
          {page.recent.length === 0 ? (
            <p className="text-[13px] text-gray-400">Nothing sent yet.</p>
          ) : (
            <div className="rounded-xl border border-gray-100 overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-gray-400 bg-gray-50">
                    <th className="px-3 py-2 font-medium">Sent</th>
                    <th className="px-3 py-2 font-medium">Reminder</th>
                    <th className="px-3 py-2 font-medium">Patient</th>
                    <th className="px-3 py-2 font-medium">Appointment</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Answer</th>
                  </tr>
                </thead>
                <tbody>
                  {page.recent.map((r) => {
                    const moved = (r.details as { reschedule?: { movedTo?: string | null; open?: boolean } } | null)?.reschedule;
                    const dok32 = (r.details as { dok32?: { changed?: boolean; to?: number; already?: string; reason?: string } } | null)?.dok32;
                    return (
                      <tr key={r.id} className="border-t border-gray-50 align-top">
                        <td className="px-3 py-2 whitespace-nowrap text-gray-500">{fmt(r.createdAt)}{r.test && <span className="ml-1 text-[10.5px] text-sky-600">test</span>}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-gray-600">{KIND_SHORT[r.kind] ?? r.kind}</td>
                        <td className="px-3 py-2" dir="auto">
                          {r.conversationId ? <Link href={`/chats/${r.conversationId}`} className="text-brand-fg hover:underline">{r.details?.name || r.phone}</Link> : r.details?.name || r.phone}
                        </td>
                        <td className="px-3 py-2 text-gray-600">{[r.details?.treatment, r.details?.date, r.details?.time].filter(Boolean).join(" · ")}</td>
                        <td className="px-3 py-2">
                          <span className={r.status === "SENT" ? "text-gray-700" : r.status === "FAILED" ? "text-red-600" : "text-gray-400"}>
                            {r.status === "SENT" && r.deliveryStatus && r.deliveryStatus !== "SENT" ? r.deliveryStatus.toLowerCase() : r.status.toLowerCase()}
                          </span>
                          {r.error && <span className="block text-[11px] text-gray-400 max-w-[220px] truncate" title={r.error}>{r.error}</span>}
                        </td>
                        <td className="px-3 py-2">
                          {r.response === "CONFIRMED" ? <span className="text-emerald-700 font-semibold">Confirmed</span> : r.response === "RESCHEDULE" ? <span className="text-amber-700 font-semibold">Reschedule</span> : <span className="text-gray-300">—</span>}
                          {r.response === "RESCHEDULE" && moved && (moved.movedTo || moved.open) && (
                            <span className={`block text-[11px] ${moved.movedTo ? "text-emerald-700" : "text-gray-400"}`}>
                              {moved.movedTo ? `Moved in Dok32 to ${moved.movedTo}` : "Choosing a new time"}
                            </span>
                          )}
                          {r.response === "CONFIRMED" && dok32 && (
                            <span className={`block text-[11px] ${dok32.changed ? "text-emerald-700" : dok32.already ? "text-gray-400" : "text-amber-700"}`} title={dok32.reason}>
                              {/* Until 30 Dec 2026 a Confirm made it Confirmed - W (707). */}
                              {dok32.changed ? `Dok32: Confirmed - ${dok32.to === 707 ? "W" : "Hr"}` : dok32.already ? `Dok32: ${dok32.already}` : `Dok32 not changed: ${dok32.reason ?? ""}`}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}

// Try the reminder on one appointment: pick a day and which send (48h / 24h),
// see who'd get it and when, and send to one row.
function TestPanel({ page, dirty, onSent }: { page: AppointmentReminderPage; dirty: boolean; onSent: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(tomorrow);
  const [kind, setKind] = useState<ReminderKind>("h24");
  const [preview, setPreview] = useState<AppointmentReminderPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [single, setSingle] = useState<{ id: string; name: string; phone: string | null; time: string } | null>(null);
  // The reminder an admin is about to reset, so it can be sent again.
  const [resetting, setResetting] = useState<{ reminderId: number; name: string; phone: string | null; time: string } | null>(null);
  const [sending, setSending] = useState(false);
  const ready = !!page.settings.templateId;

  async function look() {
    setLoading(true);
    try {
      setPreview((await apiPreviewAppointmentReminder(date, kind)).data);
      setSingle(null);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't read the appointments."));
    } finally {
      setLoading(false);
    }
  }
  async function reset() {
    if (!resetting || !preview) return;
    setSending(true);
    try {
      await apiResetAppointmentReminder(resetting.reminderId);
      toast.success("Reset. You can send it again now.");
      setResetting(null);
      setPreview((await apiPreviewAppointmentReminder(preview.date, preview.kind)).data);
      onSent();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't reset it."));
    } finally {
      setSending(false);
    }
  }
  async function send() {
    if (!single || !preview) return;
    setSending(true);
    try {
      const r = await apiRunAppointmentReminder({ date: preview.date, kind: preview.kind, appointmentId: single.id });
      toast.success(r.data.sent ? `Reminder sent to ${single.name || single.phone}` : r.data.skipped ? "Not sent: the patient opted out on this line" : "Not sent: WhatsApp refused it (see Last 30 days)");
      setSingle(null);
      setPreview((await apiPreviewAppointmentReminder(preview.date, preview.kind)).data);
      onSent();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't send."));
    } finally {
      setSending(false);
    }
  }

  return (
    <SectionCard title="Try it on one appointment" description="See who would get the reminder for a day's appointments, and when — then send it to one row to test. Each appointment gets each send (48h, 24h) once at most, unless you reset it here.">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className={labelCls}>Appointments on</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="text-[13px] border border-gray-200 rounded-xl px-2.5 py-2 bg-white" />
        </label>
        <label className="block">
          <span className={labelCls}>Send</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ReminderKind)} className="text-[13px] border border-gray-200 rounded-xl px-2.5 py-2 bg-white cursor-pointer">
            {page.kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={look} disabled={loading || !ready || dirty} className={secondaryBtnCls} title={dirty ? "Save first" : !ready ? "Choose the template first" : undefined}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Who gets it?
        </button>
      </div>

      {preview && (
        <div className="mt-4 rounded-xl border border-gray-200 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-gray-50 flex items-center justify-between text-[13px]">
            <span className="font-semibold text-gray-800">
              {preview.date} · {page.kinds.find((k) => k.key === preview.kind)?.label}: {preview.toSend} would get it {preview.mode === "test" && <span className="font-normal text-gray-500">(test mode)</span>}
            </span>
            <button type="button" onClick={() => { setPreview(null); setSingle(null); setResetting(null); }} className="text-[12px] text-gray-500 hover:underline cursor-pointer">Hide</button>
          </div>
          {single && (
            <div className="mx-3.5 my-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900 flex flex-wrap items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="flex-1 min-w-[200px]">
                Send the reminder ({page.kinds.find((k) => k.key === preview.kind)?.label.toLowerCase()}) now to <b dir="auto">{single.name || "this patient"}</b> ({single.phone}) for the {single.time} appointment on {preview.date}?
              </span>
              <button type="button" onClick={send} disabled={sending} className={primaryBtnCls}>{sending && <Loader2 className="w-4 h-4 animate-spin" />} Send</button>
              <button type="button" onClick={() => setSingle(null)} disabled={sending} className={secondaryBtnCls}>Cancel</button>
            </div>
          )}
          {resetting && (
            <div className="mx-3.5 my-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900 flex flex-wrap items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="flex-1 min-w-[200px]">
                Reset the reminder ({page.kinds.find((k) => k.key === preview.kind)?.label.toLowerCase()}) of <b dir="auto">{resetting.name || "this patient"}</b> ({resetting.phone}) for the {resetting.time} appointment on {preview.date}? Nothing is sent now. If you send it again and the first one arrived, the patient gets the same message twice.
              </span>
              <button type="button" onClick={reset} disabled={sending} className={primaryBtnCls}>{sending && <Loader2 className="w-4 h-4 animate-spin" />} Reset</button>
              <button type="button" onClick={() => setResetting(null)} disabled={sending} className={secondaryBtnCls}>Cancel</button>
            </div>
          )}
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-gray-400">
                  <th className="px-3 py-1.5 font-medium">Time</th>
                  <th className="px-3 py-1.5 font-medium">Patient</th>
                  <th className="px-3 py-1.5 font-medium">Phone</th>
                  <th className="px-3 py-1.5 font-medium">Session</th>
                  <th className="px-3 py-1.5 font-medium">Goes at</th>
                  <th className="px-3 py-1.5 font-medium">Reminder</th>
                  <th className="px-3 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-50">
                    <td className="px-3 py-1.5 tabular-nums whitespace-nowrap">{r.time}</td>
                    <td className="px-3 py-1.5" dir="auto">{r.name}</td>
                    <td className="px-3 py-1.5 text-gray-500 tabular-nums whitespace-nowrap">{r.phone}</td>
                    <td className="px-3 py-1.5 text-gray-500">{r.session}</td>
                    <td className="px-3 py-1.5 text-gray-500 whitespace-nowrap">{fmt(r.dueAt)}</td>
                    <td className="px-3 py-1.5 whitespace-nowrap">{r.send ? <span className="text-emerald-700 font-semibold">Will get it</span> : <span className="text-gray-400">{r.skip}</span>}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {r.phone && !r.already && (
                        <button type="button" onClick={() => { setResetting(null); setSingle({ id: r.id, name: r.name, phone: r.phone, time: r.time }); }} className="text-[12px] font-semibold text-brand-fg hover:underline cursor-pointer">
                          Send to this one
                        </button>
                      )}
                      {r.already && r.reminderId && (
                        <button type="button" onClick={() => { setSingle(null); setResetting({ reminderId: r.reminderId!, name: r.name, phone: r.phone, time: r.time }); }} className="text-[12px] font-semibold text-amber-700 hover:underline cursor-pointer">
                          Reset
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!preview.rows.length && <tr><td colSpan={7} className="px-3 py-4 text-gray-400">No appointments on this day.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
