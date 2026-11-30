"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, Loader2, Repeat2, Search, X } from "lucide-react";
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

// Resend: a new DRAFT campaign from a finished campaign's results. Pick who
// (by what happened to them the first time), optionally add lists, leave out
// people messaged recently, keep the template or pick another, and save the
// audience as a list. The preview shows the count and the warnings live; the
// draft then opens in the campaign wizard to be checked and sent as usual.
// Server: modules/campaigns/campaignResend.js.

const GROUP_INFO: Record<CampaignResendGroup, { label: string; hint: string }> = {
  replied: { label: "Replied", hint: "Answered the campaign" },
  read: { label: "Read, didn't reply", hint: "Opened it" },
  delivered: { label: "Delivered, not read", hint: "On their phone, never opened" },
  sent: { label: "Sent, no delivery report", hint: "Meta accepted it; no report came back" },
  marketing_limit: { label: "Meta's marketing limit", hint: "Not delivered: Meta held it back (131049). Worth trying again after a day or more" },
  failed_other: { label: "Failed (other)", hint: "Not delivered: Meta refused or was busy" },
  skipped_limit: { label: "Skipped by the frequency limit", hint: "Had another campaign too recently" },
  not_sent: { label: "Never sent", hint: "The campaign was cancelled before their turn" },
  not_confirmed: { label: "Not confirmed", hint: "The send was interrupted: they may already have it" },
};
const GOT_IT: CampaignResendGroup[] = ["replied", "read", "delivered", "sent"];
const DIDNT: CampaignResendGroup[] = ["marketing_limit", "failed_other", "skipped_limit", "not_sent"];

const PRESETS: { key: string; label: string; groups: CampaignResendGroup[] }[] = [
  { key: "everyone", label: "Everyone again", groups: [...GOT_IT, ...DIDNT] },
  { key: "not_read", label: "Didn't read", groups: ["delivered", "sent"] },
  { key: "not_replied", label: "Didn't reply", groups: ["read", "delivered", "sent"] },
  { key: "failed", label: "Didn't get it", groups: ["marketing_limit", "failed_other", "not_sent"] },
  { key: "limit", label: "Marketing limit only", groups: ["marketing_limit"] },
];

const sameSet = (a: CampaignResendGroup[], b: Set<CampaignResendGroup>) => a.length === b.size && a.every((g) => b.has(g));

export function CampaignResendDialog({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [options, setOptions] = useState<CampaignResendOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lists, setLists] = useState<ContactList[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);

  const [groups, setGroups] = useState<Set<CampaignResendGroup>>(new Set(PRESETS[0].groups));
  const [allowNotConfirmed, setAllowNotConfirmed] = useState(false);
  const [listIds, setListIds] = useState<Set<number>>(new Set());
  const [listSearch, setListSearch] = useState("");
  const [skipRecent, setSkipRecent] = useState(false);
  const [skipDays, setSkipDays] = useState(7);
  const [templateId, setTemplateId] = useState<number | null>(null); // null = same template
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
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "Couldn't load the campaign's results"));
    apiGetLists().then((r) => setLists(r.data)).catch(() => {});
    apiGetTemplates({ status: "APPROVED" })
      .then((r) => setTemplates(r.data.filter((t) => t.isActive && !(t as { websiteEvent?: string | null }).websiteEvent)))
      .catch(() => {});
  }, [campaign.id, campaign.name]);

  const request = useMemo(() => ({
    groups: [...groups],
    listIds: [...listIds],
    skipRecentDays: skipRecent ? skipDays : 0,
    allowNotConfirmed,
  }), [groups, listIds, skipRecent, skipDays, allowNotConfirmed]);

  // Live preview, a moment after the last change.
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
        templateId: templateId ?? undefined,
        saveAsList: saveList ? { name: listName.trim() } : null,
      });
      toast.success(
        `Draft "${r.data.campaign?.name}" made for ${r.data.total.toLocaleString()} people${r.data.savedList ? ` · list "${r.data.savedList.name}" saved` : ""}. Check it and send it.`,
      );
      router.push(`/campaigns/new?draft=${r.data.campaign?.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the resend");
      setCreating(false);
    }
  };

  const shownLists = lists.filter((l) => !listSearch || l.name.toLowerCase().includes(listSearch.toLowerCase()));
  const activePreset = PRESETS.find((p) => sameSet(p.groups, groups))?.key ?? "custom";
  const otherTemplate = templateId !== null && templateId !== campaign.templateId;

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[92vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-start gap-3 px-6 pt-5 pb-4 border-b border-gray-100">
          <div className="w-10 h-10 rounded-full bg-brand/10 flex items-center justify-center shrink-0">
            <Repeat2 className="w-5 h-5 text-brand-fg" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[15px] font-bold text-gray-900">Resend “{campaign.name}”</h3>
            <p className="text-[12.5px] text-gray-500 mt-0.5">
              Makes a new draft campaign from this one&apos;s results. It opens in the campaign wizard to check, test and send as usual.
              {options?.hoursSinceSent != null && <> This campaign went out {options.hoursSinceSent < 48 ? `${options.hoursSinceSent} hours` : `${Math.floor(options.hoursSinceSent / 24)} days`} ago.</>}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={creating} aria-label="Close" className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-50 hover:text-gray-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {loadError && <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-[13px] text-red-600">{loadError}</div>}
          {!options && !loadError && <div className="h-40 rounded-xl bg-gray-50 animate-pulse" />}

          {options && (
            <>
              {/* Who */}
              <section>
                <p className="text-[12px] font-semibold text-gray-500 uppercase tracking-wide mb-2">1 · Who, from this campaign</p>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {PRESETS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setGroups(new Set(p.groups))}
                      className={`px-2.5 py-1 rounded-full border text-[12.5px] font-medium cursor-pointer ${activePreset === p.key ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"}`}
                    >
                      {p.label} <span className="opacity-60">{p.groups.reduce((n, g) => n + (options.counts[g] || 0), 0)}</span>
                    </button>
                  ))}
                  {activePreset === "custom" && <span className="px-2.5 py-1 rounded-full text-[12.5px] font-medium bg-gray-900 text-white">Custom</span>}
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <GroupBox title="Got it" groups={GOT_IT} counts={options.counts} picked={groups} onToggle={toggle} />
                  <GroupBox title="Didn't get it" groups={DIDNT} counts={options.counts} picked={groups} onToggle={toggle} />
                </div>

                {/* Not confirmed: only on purpose */}
                {options.counts.not_confirmed > 0 && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5">
                    <GroupRow group="not_confirmed" count={options.counts.not_confirmed} checked={groups.has("not_confirmed")} onToggle={() => toggle("not_confirmed")} />
                    {groups.has("not_confirmed") && (
                      <label className="flex items-start gap-2 mt-2 ml-6 text-[12.5px] text-amber-800 cursor-pointer">
                        <input type="checkbox" checked={allowNotConfirmed} onChange={(e) => setAllowNotConfirmed(e.target.checked)} className="mt-0.5 accent-amber-600" />
                        I understand they may get this message twice.
                      </label>
                    )}
                  </div>
                )}

                {(options.counts.unreachable > 0 || options.counts.opted_out > 0) && (
                  <p className="mt-2 flex items-center gap-1.5 text-[12px] text-gray-400">
                    <Ban className="w-3.5 h-3.5" />
                    Never resent: {options.counts.opted_out} opted out · {options.counts.unreachable} can&apos;t receive WhatsApp (not on WhatsApp, or stopped your marketing).
                  </p>
                )}
              </section>

              {/* Add lists */}
              <section>
                <p className="text-[12px] font-semibold text-gray-500 uppercase tracking-wide mb-2">2 · Add people from lists <span className="normal-case font-normal">(optional)</span></p>
                {lists.length === 0 ? (
                  <p className="text-[12.5px] text-gray-400">No lists yet.</p>
                ) : (
                  <div className="rounded-xl border border-gray-200">
                    <div className="relative border-b border-gray-100">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input value={listSearch} onChange={(e) => setListSearch(e.target.value)} placeholder="Find a list" className="w-full text-[13px] pl-8 pr-3 py-2 outline-none rounded-t-xl" />
                    </div>
                    <div className="max-h-36 overflow-y-auto py-1">
                      {shownLists.map((l) => (
                        <label key={l.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-gray-700 hover:bg-gray-50 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={listIds.has(l.id)}
                            onChange={() => setListIds((prev) => { const n = new Set(prev); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })}
                            className="accent-teal-600"
                          />
                          <span className="flex-1 truncate">{l.name}</span>
                          <span className="text-[12px] text-gray-400 tabular-nums">{l.memberCount.toLocaleString()}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Leave out recent */}
              <section>
                <p className="text-[12px] font-semibold text-gray-500 uppercase tracking-wide mb-2">3 · Leave out</p>
                <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={skipRecent} onChange={(e) => setSkipRecent(e.target.checked)} className="accent-teal-600" />
                  People who got another campaign from this line in the last
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={skipDays}
                    onChange={(e) => setSkipDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
                    disabled={!skipRecent}
                    className="w-14 border border-gray-200 rounded-lg px-2 py-0.5 text-[13px] disabled:opacity-50"
                  />
                  days
                </label>
                <p className="text-[12px] text-gray-400 mt-1 ml-6">Opted-out people are always left out.{options.frequencyCapDays > 0 && ` Your frequency limit (one campaign every ${options.frequencyCapDays} day(s)) still applies when it sends.`}</p>
              </section>

              {/* Template + name + list */}
              <section className="grid sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[12px] font-semibold text-gray-500 uppercase tracking-wide">4 · Template</span>
                  <select
                    value={templateId ?? ""}
                    onChange={(e) => setTemplateId(e.target.value ? Number(e.target.value) : null)}
                    className="mt-1.5 w-full text-[13px] bg-white border border-gray-200 rounded-xl px-2.5 py-2 cursor-pointer"
                  >
                    <option value="">Same as before ({campaign.template?.name ?? "—"})</option>
                    {templates.filter((t) => t.id !== campaign.templateId).map((t) => (
                      <option key={t.id} value={t.id}>{t.name} · {t.language}</option>
                    ))}
                  </select>
                  {otherTemplate && campaign.flowId && <span className="block text-[11.5px] text-amber-700 mt-1">The automation (flow) isn&apos;t carried over: it answers the old template&apos;s buttons. Attach one in the wizard if needed.</span>}
                </label>
                <label className="block">
                  <span className="text-[12px] font-semibold text-gray-500 uppercase tracking-wide">Campaign name</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 w-full text-[13px] border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-teal-400" />
                </label>
              </section>

              <section>
                <label className="flex items-center gap-2 text-[13px] text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={saveList} onChange={(e) => setSaveList(e.target.checked)} className="accent-teal-600" />
                  Also save these people as a new list
                </label>
                {saveList && (
                  <input value={listName} onChange={(e) => setListName(e.target.value)} placeholder="List name" className="mt-2 ml-6 w-[calc(100%-1.5rem)] text-[13px] border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-teal-400" />
                )}
              </section>
            </>
          )}
        </div>

        {/* Preview + actions */}
        <div className="border-t border-gray-100 px-6 py-4 space-y-3">
          {previewError && <p className="text-[12.5px] text-red-600">{previewError}</p>}
          {preview && preview.flags.length > 0 && (
            <ul className="space-y-1.5">
              {preview.flags.map((f) => (
                <li key={f.kind} className="flex items-start gap-2 text-[12.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
                  {f.message}
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-3">
            <div className="flex-1 min-w-0 text-[13px] text-gray-600">
              {previewing && !preview ? (
                <span className="inline-flex items-center gap-1.5 text-gray-400"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Counting…</span>
              ) : preview ? (
                <>
                  <span className="text-[18px] font-bold text-gray-900 tabular-nums">{preview.total.toLocaleString()}</span> people
                  <span className="text-gray-400">
                    {" "}· {preview.fromCampaign.toLocaleString()} from this campaign
                    {preview.fromLists > 0 && ` · ${preview.fromLists.toLocaleString()} new from lists`}
                    {(preview.leftOut.optedOut > 0 || preview.leftOut.recentlyMessaged > 0) &&
                      ` · left out: ${[preview.leftOut.optedOut && `${preview.leftOut.optedOut} opted out`, preview.leftOut.recentlyMessaged && `${preview.leftOut.recentlyMessaged} messaged recently`].filter(Boolean).join(", ")}`}
                  </span>
                  {previewing && <Loader2 className="inline w-3.5 h-3.5 ml-1.5 animate-spin text-gray-400" />}
                </>
              ) : (
                <span className="text-gray-400">Pick who to resend to.</span>
              )}
            </div>
            <button type="button" onClick={onClose} disabled={creating} className="text-[13px] font-medium text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2 rounded-xl cursor-pointer disabled:opacity-50">
              Cancel
            </button>
            <button
              type="button"
              onClick={create}
              disabled={creating || previewing || !preview || preview.total === 0 || (saveList && !listName.trim())}
              className="flex items-center gap-1.5 text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5540] px-4 py-2 rounded-xl cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Repeat2 className="w-4 h-4" />}
              Make draft
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function GroupBox({ title, groups, counts, picked, onToggle }: {
  title: string;
  groups: CampaignResendGroup[];
  counts: CampaignResendOptions["counts"];
  picked: Set<CampaignResendGroup>;
  onToggle: (g: CampaignResendGroup) => void;
}) {
  return (
    <div className="rounded-xl border border-gray-200 px-3 py-2.5">
      <p className="text-[11.5px] font-semibold text-gray-400 mb-1.5">{title}</p>
      <div className="space-y-1.5">
        {groups.map((g) => <GroupRow key={g} group={g} count={counts[g] || 0} checked={picked.has(g)} onToggle={() => onToggle(g)} />)}
      </div>
    </div>
  );
}

function GroupRow({ group, count, checked, onToggle }: { group: CampaignResendGroup; count: number; checked: boolean; onToggle: () => void }) {
  const info = GROUP_INFO[group];
  return (
    <label className={`flex items-start gap-2 cursor-pointer ${count === 0 ? "opacity-50" : ""}`} title={info.hint}>
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-0.5 accent-teal-600" />
      <span className="flex-1 min-w-0">
        <span className="text-[13px] text-gray-800">{info.label}</span>
        <span className="block text-[11.5px] text-gray-400 leading-snug">{info.hint}</span>
      </span>
      <span className="text-[13px] font-semibold text-gray-700 tabular-nums">{count.toLocaleString()}</span>
    </label>
  );
}
