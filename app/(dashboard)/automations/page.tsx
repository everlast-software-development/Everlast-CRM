"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, CalendarClock, CheckCircle2, Eye, Loader2, Send, XCircle } from "lucide-react";
import {
  apiGetAppointmentReminder,
  apiPreviewAppointmentReminder,
  apiRunAppointmentReminder,
  apiSaveAppointmentReminder,
} from "@/lib/api";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { NoAccess } from "@/components/NoAccess";
import { PageSpinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { LoadError, SectionCard, Toggle, errorMessage, inputCls, labelCls, primaryBtnCls, secondaryBtnCls } from "@/components/settings/shared";
import type { AppointmentReminderPage, AppointmentReminderPreview, AppointmentReminderSettings } from "@/types";

// Automated messages (admins): messages the CRM sends by itself. For now one,
// the appointment reminder — tomorrow's Dok32 appointments get the approved
// reminder template every day at the set time; Confirm / Reschedule taps are
// handled (the API's utils/appointmentReminder.js).

const TZ = "Asia/Dubai";
const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function AutomationsPage() {
  const { ready, can } = useCurrentUser();
  const allowed = can("settings:write");
  const toast = useToast();
  const [page, setPage] = useState<AppointmentReminderPage | null>(null);
  const [draft, setDraft] = useState<AppointmentReminderSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<AppointmentReminderPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [confirmRun, setConfirmRun] = useState(false);
  // The preview's day (default tomorrow), and the one row picked to send to.
  const [previewDate, setPreviewDate] = useState(() => { const d = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" }) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); });
  const [single, setSingle] = useState<{ id: string; name: string; phone: string | null; time: string } | null>(null);
  const [running, setRunning] = useState(false);

  const load = useCallback(() => {
    return apiGetAppointmentReminder()
      .then((r) => { setPage(r.data); setDraft(r.data.settings); setLoadError(null); })
      .catch((e) => setLoadError(errorMessage(e, "Couldn't load the automated messages.")));
  }, []);
  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  const template = useMemo(() => page?.templates.find((t) => t.id === draft?.templateId) ?? null, [page, draft?.templateId]);
  const lineTemplates = useMemo(() => {
    const line = page?.lines.find((l) => l.id === draft?.numberId);
    return (page?.templates ?? []).filter((t) => !line || t.wabaId === line.wabaId);
  }, [page, draft?.numberId]);
  const sampleOf = useCallback((key: string) => page?.fields.find((f) => f.key === key)?.sample ?? "—", [page]);
  const filledPreview = useMemo(() => {
    if (!template || !draft) return "";
    return template.body.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, n) => (draft.blanks[Number(n) - 1] ? sampleOf(draft.blanks[Number(n) - 1]) : `[{{${n}}} not set]`));
  }, [template, draft, sampleOf]);

  if (!ready) return <PageSpinner />;
  if (!allowed) return <NoAccess what="automated messages" />;
  if (loadError) return <div className="p-6"><LoadError message={loadError} onRetry={load} /></div>;
  if (!page || !draft) return <PageSpinner label="Loading" />;

  const saved = page.settings;
  const dirty = JSON.stringify({ ...draft, lastRunDay: null }) !== JSON.stringify({ ...saved, lastRunDay: null });
  const blanksNeeded = template?.blanks ?? 0;
  const blanksReady = !!template && draft.blanks.length >= blanksNeeded && draft.blanks.slice(0, blanksNeeded).every(Boolean);
  const set = (patch: Partial<AppointmentReminderSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  async function save(patch?: Partial<AppointmentReminderSettings>) {
    const next = { ...draft!, ...(patch || {}) };
    setSaving(true);
    try {
      const { lastRunDay: _ignored, ...body } = next;
      void _ignored;
      const r = await apiSaveAppointmentReminder({ ...body, blanks: body.blanks.slice(0, blanksNeeded || body.blanks.length) });
      setPage((p) => (p ? { ...p, settings: r.data } : p));
      setDraft(r.data);
      toast.success(patch?.enabled === true ? "Appointment reminder switched on" : patch?.enabled === false ? "Appointment reminder switched off" : "Saved");
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save."));
    } finally {
      setSaving(false);
    }
  }

  async function runPreview() {
    setPreviewing(true);
    try {
      const r = await apiPreviewAppointmentReminder(previewDate);
      setPreview(r.data);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't read tomorrow's appointments."));
    } finally {
      setPreviewing(false);
    }
  }

  async function sendOne() {
    if (!single || !preview) return;
    setRunning(true);
    try {
      const r = await apiRunAppointmentReminder({ date: preview.date, appointmentId: single.id });
      toast.success(r.data.sent ? `Reminder sent to ${single.name || single.phone}` : r.data.skipped ? "Not sent: the patient opted out on this line" : "Not sent: WhatsApp refused it (see Last 30 days)");
      setSingle(null);
      const p = await apiPreviewAppointmentReminder(preview.date);
      setPreview(p.data);
      load();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't send."));
    } finally {
      setRunning(false);
    }
  }

  async function runNow() {
    setRunning(true);
    try {
      const r = await apiRunAppointmentReminder();
      toast.success(`Sent ${r.data.sent}${r.data.failed ? ` · ${r.data.failed} failed` : ""}${r.data.skipped ? ` · ${r.data.skipped} skipped` : ""} for ${r.data.date}`);
      setConfirmRun(false);
      setPreview(null);
      load();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't send."));
    } finally {
      setRunning(false);
    }
  }

  const s = page.stats;
  return (
    <div className="p-6 lg:p-8 bg-canvas min-h-full overflow-y-auto">
      <div className="max-w-4xl space-y-6">
        <div>
          <h1 className="font-bold text-2xl text-gray-900">Automated messages</h1>
          <p className="text-sm text-gray-400 mt-0.5">Messages the CRM sends by itself, with an approved WhatsApp template.</p>
        </div>

        <SectionCard
          title="Appointment reminder"
          description="Every day at the set time, patients with an appointment tomorrow get the reminder: those still Unconfirmed or No answer in Dok32, one message per phone. Nothing is written to Dok32."
        >
          <div className="space-y-6">
            {/* On / off + status */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${saved.enabled ? "bg-emerald-50 text-emerald-600" : "bg-gray-100 text-gray-400"}`}>
                  <BellRing className="w-4 h-4" />
                </span>
                <div>
                  <p className="text-[14px] font-semibold text-gray-800">
                    {saved.enabled ? (saved.mode === "test" ? "On · test mode" : "On · sending to patients") : "Off"}
                  </p>
                  <p className="text-[12px] text-gray-500 mt-0.5">
                    {saved.enabled
                      ? `Next run: ${saved.lastRunDay === new Date().toLocaleDateString("en-CA", { timeZone: TZ }) ? "tomorrow" : "today"} at ${saved.sendAt} (Dubai).`
                      : "Nothing is sent while it's off."}
                    {saved.lastRunDay && ` Last run: ${saved.lastRunDay}.`}
                  </p>
                </div>
              </div>
              <Toggle
                checked={saved.enabled}
                onChange={(on) => save({ enabled: on })}
                disabled={saving || (!saved.enabled && (!draft.numberId || !draft.templateId || !blanksReady || dirty))}
                label="Appointment reminder on"
              />
            </div>
            {!saved.enabled && (dirty || !blanksReady) && (
              <p className="-mt-3 text-[12px] text-amber-700">Set the line, the template and every blank, and save, before switching it on.</p>
            )}

            {/* Mode */}
            <div>
              <p className={labelCls}>Who gets it</p>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {[
                  { v: "test" as const, title: "Test: staff test phones only", sub: page.testPhones.length ? `Only appointments whose phone is a test phone (${page.testPhones.length} set in Settings → Campaign safety).` : "Add your phone in Settings → Campaign safety → Test phones, and make a dummy appointment for it tomorrow." },
                  { v: "live" as const, title: "Live: every patient", sub: "Every appointment tomorrow that's Unconfirmed or No answer." },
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

            {/* Line + template + time */}
            <div className="grid sm:grid-cols-3 gap-3">
              <label className="block">
                <span className={labelCls}>WhatsApp line</span>
                <select value={draft.numberId ?? ""} onChange={(e) => set({ numberId: e.target.value ? Number(e.target.value) : null, templateId: null, blanks: [] })} className={inputCls}>
                  <option value="">Choose…</option>
                  {page.lines.map((l) => <option key={l.id} value={l.id}>{l.label}{l.displayPhoneNumber ? ` · ${l.displayPhoneNumber}` : ""}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Template</span>
                <select value={draft.templateId ?? ""} onChange={(e) => set({ templateId: e.target.value ? Number(e.target.value) : null, blanks: [] })} className={inputCls} disabled={!draft.numberId}>
                  <option value="">Choose…</option>
                  {lineTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.blanks ? ` · ${t.blanks} blanks` : ""}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={labelCls}>Send every day at (Dubai)</span>
                <input type="time" value={draft.sendAt} onChange={(e) => set({ sendAt: e.target.value || "10:00" })} className={inputCls} />
              </label>
            </div>

            {/* Blanks */}
            {template && blanksNeeded > 0 && (
              <div>
                <p className={labelCls}>What fills each blank</p>
                <div className="rounded-xl border border-gray-200 divide-y divide-gray-100">
                  {Array.from({ length: blanksNeeded }, (_, i) => (
                    <div key={i} className="flex items-center gap-3 px-3.5 py-2">
                      <span className="w-12 text-[12.5px] font-mono text-gray-500">{`{{${i + 1}}}`}</span>
                      <select
                        value={draft.blanks[i] ?? ""}
                        onChange={(e) => {
                          const next = [...draft.blanks];
                          while (next.length < blanksNeeded) next.push("");
                          next[i] = e.target.value;
                          set({ blanks: next });
                        }}
                        aria-label={`What fills {{${i + 1}}}`}
                        className="flex-1 text-[13px] bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 cursor-pointer"
                      >
                        <option value="">Choose…</option>
                        {page.fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                      <span className="w-36 truncate text-[12px] text-gray-400" dir="auto">{draft.blanks[i] ? `e.g. ${sampleOf(draft.blanks[i])}` : ""}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {template && (
              <div>
                <p className={labelCls}>How it reads</p>
                <div className="rounded-xl bg-[#EFEAE2] p-3">
                  <div className="bg-white rounded-lg shadow-sm px-3 py-2 max-w-md">
                    <p className="text-[13px] text-gray-800 whitespace-pre-wrap leading-snug" dir="auto">{filledPreview}</p>
                    {template.footer && <p className="text-[11.5px] text-gray-400 mt-1.5">{template.footer}</p>}
                    {!!template.buttons?.length && (
                      <div className="mt-2 border-t border-gray-100 pt-1.5 space-y-1">
                        {template.buttons.map((b, i) => (
                          <p key={i} className="text-center text-[12.5px] text-sky-600 font-medium">
                            {b.title}
                            {(b.type ?? "QUICK_REPLY") === "QUICK_REPLY" && (
                              <span className="text-gray-400 font-normal">{i === 0 ? " · confirms" : i === 1 ? " · asks to reschedule" : ""}</span>
                            )}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Replies */}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className={labelCls}>Reply after Confirm</span>
                <textarea value={draft.confirmReply} onChange={(e) => set({ confirmReply: e.target.value })} rows={4} dir="auto" className={inputCls} />
              </label>
              <label className="block">
                <span className={labelCls}>Reply after Reschedule</span>
                <textarea value={draft.rescheduleReply} onChange={(e) => set({ rescheduleReply: e.target.value })} rows={4} dir="auto" className={inputCls} />
                <span className="block text-[11.5px] text-gray-400 mt-1">The chat then goes to an agent, with a note saying which appointment.</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => save()} disabled={saving || !dirty} className={primaryBtnCls}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save
              </button>
              <span className="inline-flex items-center gap-1.5">
                <input
                  type="date"
                  value={previewDate}
                  onChange={(e) => e.target.value && setPreviewDate(e.target.value)}
                  aria-label="Day to preview"
                  className="text-[13px] border border-gray-200 rounded-xl px-2.5 py-2 bg-white"
                />
                <button type="button" onClick={runPreview} disabled={previewing || !saved.templateId || dirty} className={secondaryBtnCls} title={dirty ? "Save first" : undefined}>
                  {previewing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />} Who gets it?
                </button>
              </span>
              <button type="button" onClick={() => setConfirmRun(true)} disabled={!saved.templateId || !blanksReady || dirty} className={secondaryBtnCls} title={dirty ? "Save first" : undefined}>
                <Send className="w-4 h-4" /> Send tomorrow&apos;s now
              </button>
              {dirty && <span className="text-[12px] text-amber-700">Unsaved changes</span>}
            </div>

            {confirmRun && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 space-y-2">
                <p className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                  {saved.mode === "test"
                    ? "Sends tomorrow's reminders now, to staff test phones only (test mode)."
                    : "Sends tomorrow's reminders now, to every patient who'd get them. Each appointment gets it once at most, so the daily run won't send them again."}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={runNow} disabled={running} className={primaryBtnCls}>{running && <Loader2 className="w-4 h-4 animate-spin" />} Send now</button>
                  <button type="button" onClick={() => setConfirmRun(false)} disabled={running} className={secondaryBtnCls}>Cancel</button>
                </div>
              </div>
            )}

            {preview && (
              <div className="rounded-xl border border-gray-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-gray-50 flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-gray-800">{preview.date}: {preview.toSend} would get it {preview.mode === "test" && <span className="font-normal text-gray-500">(test mode)</span>}</span>
                  <button type="button" onClick={() => { setPreview(null); setSingle(null); }} className="text-[12px] text-gray-500 hover:underline cursor-pointer">Hide</button>
                </div>
                <p className="px-3.5 py-2 text-[12px] text-gray-500 border-t border-gray-100">
                  To test on one appointment, press <b>Send to this one</b> on its row: it goes to that patient only, whatever the mode or its Dok32 status (never twice).
                </p>
                {single && (
                  <div className="mx-3.5 mb-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900 flex flex-wrap items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="flex-1 min-w-[200px]">
                      Send the reminder now to <b dir="auto">{single.name || "this patient"}</b> ({single.phone}) for the {single.time} appointment on {preview.date}?
                    </span>
                    <button type="button" onClick={sendOne} disabled={running} className={primaryBtnCls}>{running && <Loader2 className="w-4 h-4 animate-spin" />} Send</button>
                    <button type="button" onClick={() => setSingle(null)} disabled={running} className={secondaryBtnCls}>Cancel</button>
                  </div>
                )}
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-[12.5px]">
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.id} className="border-t border-gray-50">
                          <td className="px-3 py-1.5 tabular-nums whitespace-nowrap">{r.time}</td>
                          <td className="px-3 py-1.5" dir="auto">{r.name}</td>
                          <td className="px-3 py-1.5 text-gray-500 tabular-nums whitespace-nowrap">{r.phone}</td>
                          <td className="px-3 py-1.5 text-gray-500">{r.session}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap">{r.send ? <span className="text-emerald-700 font-semibold">Will get it</span> : <span className="text-gray-400">{r.skip}</span>}</td>
                          <td className="px-3 py-1.5 text-right whitespace-nowrap">
                            {r.phone && !/^Reminder already/.test(r.skip || "") && (
                              <button
                                type="button"
                                onClick={() => setSingle({ id: r.id, name: r.name, phone: r.phone, time: r.time })}
                                className="text-[12px] font-semibold text-brand-fg hover:underline cursor-pointer"
                              >
                                Send to this one
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                      {!preview.rows.length && <tr><td className="px-3 py-4 text-gray-400">No appointments on this day.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </SectionCard>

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
                    <th className="px-3 py-2 font-medium">Patient</th>
                    <th className="px-3 py-2 font-medium">Appointment</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Answer</th>
                  </tr>
                </thead>
                <tbody>
                  {page.recent.map((r) => (
                    <tr key={r.id} className="border-t border-gray-50 align-top">
                      <td className="px-3 py-2 whitespace-nowrap text-gray-500">{fmt(r.createdAt)}{r.test && <span className="ml-1 text-[10.5px] text-sky-600">test</span>}</td>
                      <td className="px-3 py-2" dir="auto">
                        {r.conversationId ? <Link href={`/chats/${r.conversationId}`} className="text-brand-fg hover:underline">{r.details?.name || r.phone}</Link> : r.details?.name || r.phone}
                      </td>
                      <td className="px-3 py-2 text-gray-600">{[r.details?.treatment, r.details?.date, r.details?.time].filter(Boolean).join(" · ")}</td>
                      <td className="px-3 py-2">
                        <span className={r.status === "SENT" ? "text-gray-700" : r.status === "FAILED" ? "text-red-600" : "text-gray-400"}>{r.status.toLowerCase()}</span>
                        {r.error && <span className="block text-[11px] text-gray-400 max-w-[220px] truncate" title={r.error}>{r.error}</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {r.response === "CONFIRMED" ? <span className="text-emerald-700 font-semibold">Confirmed</span> : r.response === "RESCHEDULE" ? <span className="text-amber-700 font-semibold">Reschedule</span> : <span className="text-gray-300">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
