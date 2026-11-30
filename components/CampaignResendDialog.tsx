"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, Check, ChevronDown, Loader2, Repeat2, Search, X } from "lucide-react";
import { apiGetCampaignResendOptions, apiGetLists, apiGetTemplates, apiResendCampaign } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import type {
  Campaign,
  CampaignResendGroup,
  CampaignResendOptions,
  CampaignResendSummary,
  ContactList,
  Template,
} from "@/types";

// Resend: a new DRAFT campaign from a finished campaign's results, in four
// steps — Who → Add & leave out → Message → Review. The count and warnings are
// worked out live by the server (dry run); the draft then opens in the
// campaign wizard to be tested and sent as usual.
// Server: modules/campaigns/campaignResend.js.

const GROUP_INFO: Record<CampaignResendGroup, { label: string; hint: string }> = {
  replied: { label: "Replied", hint: "Answered the campaign" },
  read: { label: "Read, didn't reply", hint: "Opened it" },
  delivered: { label: "Delivered, not read", hint: "On their phone, never opened" },
  sent: { label: "Sent, no delivery report", hint: "Meta accepted it; no report came back" },
  marketing_limit: { label: "Meta's marketing limit", hint: "Not delivered: Meta held it back (131049)" },
  failed_other: { label: "Failed (other)", hint: "Not delivered: Meta refused or was busy" },
  skipped_limit: { label: "Skipped by the frequency limit", hint: "Had another campaign too recently" },
  not_sent: { label: "Never sent", hint: "The campaign was cancelled before their turn" },
  not_confirmed: { label: "Not confirmed", hint: "The send was interrupted: they may already have it" },
};
const GOT_IT: CampaignResendGroup[] = ["replied", "read", "delivered", "sent"];
const DIDNT: CampaignResendGroup[] = ["marketing_limit", "failed_other", "skipped_limit", "not_sent"];

const PRESETS: { key: string; label: string; hint: string; groups: CampaignResendGroup[] }[] = [
  { key: "failed", label: "Didn't get it", hint: "Meta held it back or refused it, or their turn never came.", groups: ["marketing_limit", "failed_other", "not_sent"] },
  { key: "not_read", label: "Didn't read", hint: "Delivered to their phone, never opened.", groups: ["delivered", "sent"] },
  { key: "not_replied", label: "Didn't reply", hint: "Got it (read or not) but never answered.", groups: ["read", "delivered", "sent"] },
  { key: "everyone", label: "Everyone again", hint: "All who can still receive it, replied included.", groups: [...GOT_IT, ...DIDNT] },
];

const STEPS = ["Who", "Add & leave out", "Message", "Review"] as const;

const sameSet = (a: CampaignResendGroup[], b: Set<CampaignResendGroup>) => a.length === b.size && a.every((g) => b.has(g));
const ago = (h: number) => (h < 48 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.floor(h / 24)} days`);
const n = (x: number) => x.toLocaleString("en-US");

export function CampaignResendDialog({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [options, setOptions] = useState<CampaignResendOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lists, setLists] = useState<ContactList[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);

  const [groups, setGroups] = useState<Set<CampaignResendGroup>>(new Set(PRESETS[0].groups));
  const [fineTune, setFineTune] = useState(false);
  const [allowNotConfirmed, setAllowNotConfirmed] = useState(false);
  const [listIds, setListIds] = useState<Set<number>>(new Set());
  const [listSearch, setListSearch] = useState("");
  const [skipRecent, setSkipRecent] = useState(false);
  const [skipDays, setSkipDays] = useState(7);
  const [useOther, setUseOther] = useState(false);
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [saveList, setSaveList] = useState(false);
  const [listName, setListName] = useState("");

  const [preview, setPreview] = useState<CampaignResendSummary | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    apiGetCampaignResendOptions(campaign.id)
      .then((r) => {
        setOptions(r.data);
        setName(r.data.suggestedName);
        setListName(`${campaign.name} – resend audience`);
        // Nobody failed: start on "Didn't read" rather than an empty pick.
        const failed = PRESETS[0].groups.reduce((s, g) => s + (r.data.counts[g] || 0), 0);
        if (failed === 0) setGroups(new Set(PRESETS[1].groups));
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Couldn't load the campaign's results"));
    apiGetLists().then((r) => setLists(r.data)).catch(() => {});
    apiGetTemplates({ status: "APPROVED" })
      .then((r) => setTemplates(r.data.filter((t) => t.isActive && t.id !== campaign.templateId && !(t as { websiteEvent?: string | null }).websiteEvent)))
      .catch(() => {});
  }, [campaign.id, campaign.name, campaign.templateId]);

  const request = useMemo(() => ({
    groups: [...groups],
    listIds: [...listIds],
    skipRecentDays: skipRecent ? skipDays : 0,
    allowNotConfirmed,
  }), [groups, listIds, skipRecent, skipDays, allowNotConfirmed]);

  // Live count, a moment after the last change.
  const seq = useRef(0);
  useEffect(() => {
    if (!options) return;
    if (!request.groups.length && !request.listIds.length) {
      Promise.resolve().then(() => { setPreview(null); setPreviewError(null); });
      return;
    }
    if (request.groups.includes("not_confirmed") && !allowNotConfirmed) {
      Promise.resolve().then(() => { setPreview(null); setPreviewError("Tick the box under “Not confirmed” to include them."); });
      return;
    }
    const mine = ++seq.current;
    const t = setTimeout(() => {
      setPreviewing(true);
      apiResendCampaign(campaign.id, { ...request, dryRun: true })
        .then((r) => { if (mine === seq.current) { setPreview(r.data); setPreviewError(null); } })
        .catch((e) => { if (mine === seq.current) { setPreview(null); setPreviewError(e instanceof Error ? e.message : "Couldn't count"); } })
        .finally(() => { if (mine === seq.current) setPreviewing(false); });
    }, 350);
    return () => clearTimeout(t);
  }, [campaign.id, options, request, allowNotConfirmed]);

  const toggle = (g: CampaignResendGroup) =>
    setGroups((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g);
      else next.add(g);
      return next;
    });

  const create = async () => {
    if (!preview || preview.total === 0) return;
    setCreating(true);
    try {
      const r = await apiResendCampaign(campaign.id, {
        ...request,
        name: name.trim() || undefined,
        templateId: useOther && templateId ? templateId : undefined,
        saveAsList: saveList ? { name: listName.trim() } : null,
      });
      toast.success(
        `Draft "${r.data.campaign?.name}" made for ${n(r.data.total)} people${r.data.savedList ? ` · list "${r.data.savedList.name}" saved` : ""}. Check it and send it.`,
      );
      router.push(`/campaigns/new?draft=${r.data.campaign?.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the resend");
      setCreating(false);
    }
  };

  const hours = options?.hoursSinceSent ?? null;
  const counts = options?.counts;
  const sumOf = (gs: CampaignResendGroup[]) => (counts ? gs.reduce((s, g) => s + (counts[g] || 0), 0) : 0);
  const activePreset = PRESETS.find((p) => sameSet(p.groups, groups))?.key ?? null;
  const recommendFailed = !!counts && counts.marketing_limit > 0 && hours !== null && hours >= (options?.marketingLimitWaitHours ?? 24);
  const sentTo = counts ? Object.values(counts).reduce((s, x) => s + x, 0) : 0;
  const shownLists = lists.filter((l) => !listSearch || l.name.toLowerCase().includes(listSearch.toLowerCase()));
  const chosenTemplate = templates.find((t) => t.id === templateId) ?? null;

  // What each step needs before Next.
  const canNext = [
    groups.size > 0 && !(groups.has("not_confirmed") && !allowNotConfirmed),
    !!preview && preview.total > 0,
    (!useOther || !!templateId) && (!saveList || !!listName.trim()) && !!name.trim(),
    true,
  ][step];

  const whoLabel = activePreset
    ? PRESETS.find((p) => p.key === activePreset)!.label
    : `${groups.size} group${groups.size === 1 ? "" : "s"}: ${[...groups].map((g) => GROUP_INFO[g].label).join(", ")}`;

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl h-[min(820px,92vh)] flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header + steps */}
        <div className="px-6 pt-5 pb-4 border-b border-gray-100 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-brand/10 flex items-center justify-center shrink-0">
              <Repeat2 className="w-5 h-5 text-brand-fg" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-[16px] font-bold text-gray-900">Resend campaign</h3>
              <p className="text-[12.5px] text-gray-500 mt-0.5 truncate">
                {campaign.name}
                {hours !== null && ` · sent ${ago(hours)} ago`}
                {sentTo > 0 && ` to ${n(sentTo)} people`}
              </p>
            </div>
            <button type="button" onClick={onClose} disabled={creating} aria-label="Close" className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-gray-600 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <ol className="flex items-center gap-2 text-[12.5px] font-semibold">
            {STEPS.map((label, i) => (
              <li key={label} className={`flex items-center gap-2 ${i < STEPS.length - 1 ? "flex-1" : ""}`}>
                <button
                  type="button"
                  onClick={() => i < step && setStep(i)}
                  disabled={i >= step}
                  className={`flex items-center gap-1.5 whitespace-nowrap ${i <= step ? "text-brand-fg" : "text-gray-400"} ${i < step ? "cursor-pointer hover:underline" : "cursor-default"}`}
                >
                  <span
                    className={`w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11.5px] ${
                      i < step ? "bg-brand/15 text-brand-fg" : i === step ? "bg-brand text-white" : "border-2 border-gray-200 text-gray-400"
                    }`}
                  >
                    {i < step ? <Check className="w-3 h-3" /> : i + 1}
                  </span>
                  <span className="hidden sm:inline">{label}</span>
                </button>
                {i < STEPS.length - 1 && <span className={`flex-1 h-0.5 rounded ${i < step ? "bg-brand" : "bg-gray-200"}`} />}
              </li>
            ))}
          </ol>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loadError && <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-[13px] text-red-600">{loadError}</div>}
          {!options && !loadError && <div className="h-48 rounded-xl bg-gray-50 animate-pulse" />}

          {options && counts && step === 0 && (
            <div className="space-y-4">
              <StepTitle title="Who should get it again?" sub="Based on what happened to each person the first time." />
              <div className="grid sm:grid-cols-2 gap-2.5">
                {PRESETS.map((p) => {
                  const on = activePreset === p.key;
                  const count = sumOf(p.groups);
                  return (
                    <label
                      key={p.key}
                      className={`flex gap-3 p-3.5 rounded-xl cursor-pointer transition-colors ${on ? "border-2 border-brand bg-brand/5" : "border border-gray-200 hover:bg-gray-50"} ${count === 0 ? "opacity-60" : ""}`}
                    >
                      <input type="radio" name="resend-who" checked={on} onChange={() => setGroups(new Set(p.groups))} className="mt-1 accent-[#2f5540]" />
                      <span className="flex-1 min-w-0">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-[14px] font-bold text-gray-900">{p.label}</span>
                          <span className="text-[18px] font-extrabold text-gray-900 tabular-nums">{n(count)}</span>
                        </span>
                        <span className="block text-[12px] text-gray-500 mt-0.5 leading-snug">{p.hint}</span>
                        {p.key === "failed" && recommendFailed && (
                          <span className="inline-block mt-2 text-[11px] font-bold text-brand-fg bg-brand/15 px-2 py-0.5 rounded-full">Recommended</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="rounded-xl border border-gray-200 overflow-hidden">
                <button type="button" onClick={() => setFineTune((v) => !v)} className="w-full flex items-center justify-between px-3.5 py-3 bg-gray-50 text-left cursor-pointer">
                  <span className="text-[13px] font-semibold text-gray-800">Fine-tune: pick groups yourself</span>
                  <span className="flex items-center gap-1 text-[12px] text-gray-500">
                    {groups.size} of {GOT_IT.length + DIDNT.length + (counts.not_confirmed > 0 ? 1 : 0)} ticked
                    <ChevronDown className={`w-4 h-4 transition-transform ${fineTune ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {fineTune && (
                  <div className="px-3.5 py-3 space-y-3">
                    <div className="grid sm:grid-cols-2 gap-x-5 gap-y-1">
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide py-1">Got it</p>
                        {GOT_IT.map((g) => <GroupRow key={g} group={g} count={counts[g] || 0} checked={groups.has(g)} onToggle={() => toggle(g)} />)}
                      </div>
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide py-1">Didn&apos;t get it</p>
                        {DIDNT.map((g) => <GroupRow key={g} group={g} count={counts[g] || 0} checked={groups.has(g)} onToggle={() => toggle(g)} />)}
                      </div>
                    </div>
                    {counts.not_confirmed > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5">
                        <GroupRow group="not_confirmed" count={counts.not_confirmed} checked={groups.has("not_confirmed")} onToggle={() => toggle("not_confirmed")} />
                        {groups.has("not_confirmed") && (
                          <label className="flex items-start gap-2 mt-2 ml-6 text-[12.5px] text-amber-800 cursor-pointer">
                            <input type="checkbox" checked={allowNotConfirmed} onChange={(e) => setAllowNotConfirmed(e.target.checked)} className="mt-0.5 accent-amber-600" />
                            I understand they may get this message twice.
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {(counts.unreachable > 0 || counts.opted_out > 0) && (
                <p className="flex items-center gap-1.5 text-[12px] text-gray-500">
                  <Ban className="w-3.5 h-3.5 text-gray-400" />
                  Never resent: {n(counts.unreachable)} can&apos;t receive WhatsApp · {n(counts.opted_out)} opted out
                </p>
              )}
            </div>
          )}

          {options && counts && step === 1 && (
            <div className="space-y-6">
              <section className="space-y-2.5">
                <StepTitle title={<>Add people from lists <span className="font-medium text-gray-400 text-[13px]">optional</span></>} sub="Anyone already picked is counted once." />
                {lists.length === 0 ? (
                  <p className="text-[12.5px] text-gray-400">No lists yet.</p>
                ) : (
                  <div className="rounded-xl border border-gray-200 overflow-hidden">
                    <div className="relative border-b border-gray-100">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input value={listSearch} onChange={(e) => setListSearch(e.target.value)} placeholder="Find a list" aria-label="Find a list" className="w-full text-[13px] pl-9 pr-3 py-2.5 outline-none" />
                    </div>
                    <div className="max-h-52 overflow-y-auto">
                      {shownLists.map((l) => (
                        <label key={l.id} className="flex items-center gap-2.5 px-3.5 py-2.5 text-[13.5px] text-gray-800 hover:bg-gray-50 border-b border-gray-50 last:border-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={listIds.has(l.id)}
                            onChange={() => setListIds((prev) => { const s = new Set(prev); if (s.has(l.id)) s.delete(l.id); else s.add(l.id); return s; })}
                            className="accent-[#2f5540]"
                          />
                          <span className="flex-1 truncate">{l.name}</span>
                          <span className="text-[12.5px] text-gray-400 tabular-nums">{n(l.memberCount)}</span>
                        </label>
                      ))}
                      {shownLists.length === 0 && <p className="px-3.5 py-3 text-[12.5px] text-gray-400">No list matches.</p>}
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-2.5">
                <StepTitle title="Leave out" sub="Messaging the same people too often leads to blocks and reports." />
                <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-gray-200">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={skipRecent}
                    aria-label="Leave out recently messaged people"
                    onClick={() => setSkipRecent((v) => !v)}
                    className={`relative w-10 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${skipRecent ? "bg-brand" : "bg-gray-300"}`}
                  >
                    <span className={`absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-all ${skipRecent ? "left-[19px]" : "left-[3px]"}`} />
                  </button>
                  <span className="flex-1 min-w-[200px] text-[13.5px] text-gray-800">People who got another campaign from this line in the last</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={skipDays}
                    onChange={(e) => setSkipDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
                    disabled={!skipRecent}
                    aria-label="Days"
                    className="w-16 border border-gray-200 rounded-lg px-2 py-1.5 text-[13.5px] disabled:opacity-50"
                  />
                  <span className="text-[13.5px] text-gray-800">days</span>
                </div>
                <div className="rounded-xl bg-gray-50 px-3.5 py-3 space-y-1.5 text-[12.5px] text-gray-600">
                  <Line label="Always left out: can't receive WhatsApp" value={n(counts.unreachable)} />
                  <Line label="Always left out: opted out" value={n(counts.opted_out + (preview?.leftOut.optedOut ?? 0))} />
                  {skipRecent && <Line label={`Left out: got another campaign in the last ${skipDays} days`} value={preview ? n(preview.leftOut.recentlyMessaged) : "…"} />}
                  {options.frequencyCapDays > 0 && (
                    <p className="text-gray-500 pt-1">Your frequency limit (one campaign every {options.frequencyCapDays} day(s)) still applies when it sends.</p>
                  )}
                </div>
              </section>
            </div>
          )}

          {options && step === 2 && (
            <div className="space-y-6">
              <section className="space-y-2.5">
                <StepTitle title="Which message?" />
                <Choice checked={!useOther} onPick={() => setUseOther(false)} title="The same message" sub={`${campaign.template?.name ?? "The same template"}${campaign.flowId ? ", with its image and automation (flow)" : ", with its image"}`} />
                <Choice
                  checked={useOther}
                  onPick={() => setUseOther(true)}
                  title="Another approved template"
                  sub={campaign.flowId ? "e.g. a softer reminder. The automation isn't carried over: attach one in the wizard." : "e.g. a softer reminder."}
                >
                  {useOther && (
                    <select
                      value={templateId ?? ""}
                      onChange={(e) => setTemplateId(e.target.value ? Number(e.target.value) : null)}
                      aria-label="Template"
                      className="mt-2 w-full text-[13px] bg-white border border-gray-200 rounded-lg px-2.5 py-2 cursor-pointer"
                    >
                      <option value="">Pick a template…</option>
                      {templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.language}</option>)}
                    </select>
                  )}
                </Choice>
              </section>

              <section className="space-y-2">
                <label htmlFor="resend-name" className="block text-[15px] font-bold text-gray-900">Campaign name</label>
                <input id="resend-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full text-[13.5px] border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:border-teal-400" />
              </section>

              <section className="rounded-xl border border-gray-200 p-3.5 space-y-2">
                <label className="flex items-center gap-2.5 text-[13.5px] font-semibold text-gray-800 cursor-pointer">
                  <input type="checkbox" checked={saveList} onChange={(e) => setSaveList(e.target.checked)} className="accent-[#2f5540]" />
                  Also save these people as a new list
                </label>
                {saveList && (
                  <>
                    <input value={listName} onChange={(e) => setListName(e.target.value)} placeholder="List name" aria-label="List name" className="ml-6 w-[calc(100%-1.5rem)] text-[13.5px] border border-gray-200 rounded-xl px-3 py-2.5 outline-none focus:border-teal-400" />
                    <p className="ml-6 text-[12px] text-gray-500">Handy to reuse later, or to see who they are in Contacts.</p>
                  </>
                )}
              </section>
            </div>
          )}

          {options && counts && step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-4 rounded-2xl bg-brand/5 px-5 py-4">
                <div>
                  <p className="text-[34px] font-extrabold leading-none text-gray-900 tabular-nums">{preview ? n(preview.total) : "…"}</p>
                  <p className="text-[13px] text-gray-600 mt-1">people will be in the new draft</p>
                </div>
                <div className="flex-1" />
                {preview && (
                  <p className="text-[12.5px] text-gray-600 text-right leading-relaxed">
                    {n(preview.fromCampaign)} from this campaign<br />
                    {n(preview.fromLists)} new from lists
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-gray-200 text-[13px] divide-y divide-gray-100">
                <ReviewRow label="Who" value={whoLabel} onChange={() => setStep(0)} />
                <ReviewRow label="Lists added" value={listIds.size ? lists.filter((l) => listIds.has(l.id)).map((l) => l.name).join(", ") : "None"} onChange={() => setStep(1)} />
                <ReviewRow
                  label="Left out"
                  value={[`${n(counts.unreachable)} can't receive`, counts.opted_out + (preview?.leftOut.optedOut ?? 0) > 0 && `${n(counts.opted_out + (preview?.leftOut.optedOut ?? 0))} opted out`, skipRecent && `${n(preview?.leftOut.recentlyMessaged ?? 0)} messaged in the last ${skipDays} days`].filter(Boolean).join(" · ")}
                  onChange={() => setStep(1)}
                />
                <ReviewRow label="Message" value={useOther && chosenTemplate ? `Another: ${chosenTemplate.name}` : `Same: ${campaign.template?.name ?? "—"}`} onChange={() => setStep(2)} />
                <ReviewRow label="Name" value={name} onChange={() => setStep(2)} />
                {saveList && <ReviewRow label="New list" value={listName} onChange={() => setStep(2)} />}
              </div>

              <div className="space-y-2">
                {groups.has("marketing_limit") && recommendFailed && (
                  <Note tone="good">It&apos;s been {ago(hours!)} since Meta held these back: a good time to try again.</Note>
                )}
                {preview?.flags.map((f) => <Note key={f.kind} tone="warn">{f.message}</Note>)}
                {previewError && <Note tone="warn">{previewError}</Note>}
              </div>

              <p className="text-[12.5px] text-gray-500">
                Nothing is sent yet. The draft opens in the campaign wizard to test, schedule or send, with approval, quiet hours and Meta&apos;s daily limit as usual.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-gray-100 px-6 py-4 flex items-center gap-3">
          <div className="flex-1 min-w-0 text-[13px] text-gray-500">
            {previewing && !preview ? (
              <span className="inline-flex items-center gap-1.5 text-gray-400"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Counting…</span>
            ) : preview ? (
              <>
                <span className="text-[20px] font-bold text-gray-900 tabular-nums">{n(preview.total)}</span> people
                {previewing && <Loader2 className="inline w-3.5 h-3.5 ml-1.5 animate-spin text-gray-400" />}
                {preview.flags.length > 0 && step < 3 && (
                  <span className="ml-2 inline-flex items-center gap-1 text-[12px] text-amber-700"><AlertTriangle className="w-3.5 h-3.5" />{preview.flags.length} warning{preview.flags.length > 1 ? "s" : ""}</span>
                )}
              </>
            ) : previewError && step < 3 ? (
              <span className="text-red-600 text-[12.5px]">{previewError}</span>
            ) : (
              <span className="text-gray-400">Pick who to resend to.</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
            disabled={creating}
            className="text-[13px] font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
          >
            {step === 0 ? "Cancel" : "← Back"}
          </button>
          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              disabled={!options || !canNext}
              className="text-[13px] font-bold text-white bg-brand hover:bg-[#2f5540] px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              Next: {STEPS[step + 1]} →
            </button>
          ) : (
            <button
              type="button"
              onClick={create}
              disabled={creating || previewing || !preview || preview.total === 0}
              className="flex items-center gap-1.5 text-[13px] font-bold text-white bg-brand hover:bg-[#2f5540] px-5 py-2.5 rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Repeat2 className="w-4 h-4" />}
              Make draft &amp; open wizard
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function StepTitle({ title, sub }: { title: React.ReactNode; sub?: string }) {
  return (
    <div>
      <h4 className="text-[15px] font-bold text-gray-900">{title}</h4>
      {sub && <p className="text-[13px] text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function GroupRow({ group, count, checked, onToggle }: { group: CampaignResendGroup; count: number; checked: boolean; onToggle: () => void }) {
  const info = GROUP_INFO[group];
  return (
    <label className={`flex items-start gap-2 py-1 cursor-pointer ${count === 0 ? "opacity-50" : ""}`} title={info.hint}>
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5 accent-[#2f5540]" />
      <span className="flex-1 min-w-0">
        <span className="text-[13px] text-gray-800">{info.label}</span>
        <span className="block text-[11.5px] text-gray-400 leading-snug">{info.hint}</span>
      </span>
      <span className="text-[13px] font-semibold text-gray-700 tabular-nums">{n(count)}</span>
    </label>
  );
}

function Choice({ checked, onPick, title, sub, children }: { checked: boolean; onPick: () => void; title: string; sub: string; children?: React.ReactNode }) {
  return (
    <label className={`flex gap-3 p-3.5 rounded-xl cursor-pointer ${checked ? "border-2 border-brand bg-brand/5" : "border border-gray-200 hover:bg-gray-50"}`}>
      <input type="radio" checked={checked} onChange={onPick} className="mt-1 accent-[#2f5540]" />
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] font-bold text-gray-900">{title}</span>
        <span className="block text-[12.5px] text-gray-500 mt-0.5">{sub}</span>
        {children}
      </span>
    </label>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="font-semibold text-gray-800 tabular-nums">{value}</span>
    </p>
  );
}

function ReviewRow({ label, value, onChange }: { label: string; value: string; onChange: () => void }) {
  return (
    <div className="flex items-start gap-3 px-3.5 py-2.5">
      <span className="w-24 shrink-0 text-gray-500">{label}</span>
      <span className="flex-1 min-w-0 font-semibold text-gray-800 break-words">{value || "—"}</span>
      <button type="button" onClick={onChange} className="text-[12px] font-semibold text-brand-fg hover:underline cursor-pointer">Change</button>
    </div>
  );
}

function Note({ tone, children }: { tone: "good" | "warn"; children: React.ReactNode }) {
  return tone === "good" ? (
    <p className="flex items-start gap-2 text-[12.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
      <Check className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" />
      {children}
    </p>
  ) : (
    <p className="flex items-start gap-2 text-[12.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
      <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
      {children}
    </p>
  );
}
