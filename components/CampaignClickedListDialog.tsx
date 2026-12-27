"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ListPlus, Loader2, X } from "lucide-react";
import { apiCampaignClickedList } from "@/lib/api";
import type { CampaignClickedList } from "@/types";

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? "person" : "people"}`;

/**
 * Save the people who tapped one of the campaign's buttons but never went to
 * the call center as a contact list — the same people as the export's
 * "Clicked, no call center" sheet for the whole campaign, minus opt-outs.
 */
export function CampaignClickedListDialog({ campaignId, onClose }: { campaignId: number; onClose: () => void }) {
  const router = useRouter();
  const [counts, setCounts] = useState<CampaignClickedList | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: number; name: string; total: number } | null>(null);

  useEffect(() => {
    let alive = true;
    apiCampaignClickedList(campaignId, { dryRun: true })
      .then((r) => {
        if (!alive) return;
        setCounts(r.data);
        setName(r.data.suggestedName ?? "");
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Couldn't count who clicked"));
    return () => { alive = false; };
  }, [campaignId]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { data } = await apiCampaignClickedList(campaignId, { name: name.trim() });
      if (data.list) setSaved({ ...data.list, total: data.total });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the list");
    } finally {
      setSaving(false);
    }
  }

  const secondary = "text-[13px] font-medium text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2 rounded-xl cursor-pointer";
  const primary = "flex items-center gap-1.5 text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5540] px-4 py-2 rounded-xl cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4" onClick={() => !saving && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Save clickers as a list" className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-brand/10 flex items-center justify-center shrink-0">
            {saved ? <CheckCircle2 className="w-5 h-5 text-brand-fg" /> : <ListPlus className="w-5 h-5 text-brand-fg" />}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[16px] font-bold text-gray-900">{saved ? "List saved" : "Save clickers as a list"}</h2>
            <p className="text-[12.5px] text-gray-400 mt-0.5 break-words">
              {saved ? `${people(saved.total)} in “${saved.name}”.` : "People who tapped a button but never went to the call center."}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="p-1 text-gray-300 hover:text-gray-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {saved ? (
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => router.push(`/customers/lists/${saved.id}`)} className={secondary}>Open the list</button>
            <button type="button" onClick={() => router.push(`/campaigns/new?listId=${saved.id}`)} className={primary}>New campaign to them</button>
          </div>
        ) : (
          <>
            {!counts && !error && (
              <p className="flex items-center gap-2 text-[13px] text-gray-400"><Loader2 className="w-4 h-4 animate-spin" /> Counting…</p>
            )}
            {counts && (
              <>
                <div className="rounded-xl border border-gray-200 px-4 py-3">
                  <p className="text-[22px] font-bold text-gray-900 leading-tight">{people(counts.total)}</p>
                  <p className="text-[12.5px] text-gray-500 mt-1">
                    {counts.clicked.toLocaleString()} clicked · {counts.callCenter.toLocaleString()} went to the call center
                    {counts.optedOut > 0 && ` · ${counts.optedOut.toLocaleString()} opted out`}
                  </p>
                </div>
                {counts.total > 0 && (
                  <label className="block space-y-1">
                    <span className="text-[12px] font-medium text-gray-500">List name</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      dir="auto"
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-[13px] text-gray-700 outline-none focus:border-brand/40"
                    />
                  </label>
                )}
              </>
            )}
            {error && <p role="alert" className="text-[12.5px] text-red-600">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} disabled={saving} className={secondary}>Cancel</button>
              <button type="button" onClick={save} disabled={saving || !counts || counts.total === 0 || !name.trim()} className={primary}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ListPlus className="w-4 h-4" />}
                {saving ? "Saving…" : "Save list"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
