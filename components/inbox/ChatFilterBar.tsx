"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ChatFilterOptions, ChatFilters, FilterPlace } from "@/types";

// The filters inside Waiting, After 24h and Browsing, in the inbox and on the Supervision
// page. Filtered on the server (utils/chatPlaces.js), so nothing is missed on
// a later page.

const REASONS = [
  ["asked", "Asked for an agent"],
  ["new", "New, never answered"],
  ["back", "Came back after resolved"],
  ["away", "Their agent is offline"],
] as const;
const WAITS = [
  ["lt15", "Under 15 min"],
  ["15to30", "15 to 30 min"],
  ["gt30", "Over 30 min"],
  ["gt1d", "Over a day"],
] as const;
const ACTIVE = [
  ["1", "Last 24 hours"],
  ["3", "Last 3 days"],
  ["7", "Last 7 days"],
] as const;

/** The campaigns and interests to offer; read again when the tab opens. */
export function useChatFilterOptions(
  place: FilterPlace | null,
  load: (place: FilterPlace) => Promise<{ data: ChatFilterOptions }>,
): ChatFilterOptions {
  const [options, setOptions] = useState<ChatFilterOptions>({ campaigns: [], interests: [] });
  useEffect(() => {
    if (!place) return;
    let alive = true;
    load(place).then((r) => { if (alive) setOptions(r.data); }).catch(() => {});
    return () => { alive = false; };
  }, [place, load]);
  return options;
}

function Pick({ label, value, onChange, options }: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  options: readonly (readonly [string, string])[];
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      className={`h-8 max-w-[180px] rounded-full border px-2.5 text-[12.5px] outline-none cursor-pointer truncate focus-visible:border-brand ${
        value ? "bg-brand-200 border-brand text-brand-fg font-semibold" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
      }`}
    >
      <option value="">{label}</option>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}

function Toggle({ label, title, on, onChange }: { label: string; title: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={() => onChange(!on)}
      className={`h-8 rounded-full border px-3 text-[12.5px] whitespace-nowrap cursor-pointer transition-colors ${
        on ? "bg-brand-200 border-brand text-brand-fg font-semibold" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
      }`}
    >
      {label}
    </button>
  );
}

export function ChatFilterBar({ place, filters, onChange, options, showHalfway = false }: {
  place: FilterPlace;
  filters: ChatFilters;
  onChange: (filters: ChatFilters) => void;
  options: ChatFilterOptions;
  /** Supervision only: chats that stopped halfway through a flow. */
  showHalfway?: boolean;
}) {
  const set = (change: Partial<ChatFilters>) => {
    const next = { ...filters, ...change };
    onChange(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as ChatFilters);
  };
  const campaigns = options.campaigns.map((c) => [String(c.id), `${c.name} (${c.count})`] as const);
  const interests = options.interests.map((i) => [i.value, `${i.value} (${i.count})`] as const);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {place !== "browsing" ? (
        <>
          <Pick label={place === "waiting" ? "Everyone waiting" : "Everyone after 24h"} value={filters.reason} options={REASONS} onChange={(v) => set({ reason: v as ChatFilters["reason"] })} />
          {place === "waiting" && (
            <Pick label="Any wait" value={filters.wait} options={WAITS} onChange={(v) => set({ wait: v as ChatFilters["wait"] })} />
          )}
        </>
      ) : (
        <>
          {(interests.length > 0 || filters.interest) && (
            <Pick label="Any interest" value={filters.interest} options={interests} onChange={(v) => set({ interest: v })} />
          )}
          <Pick label="Active any time" value={filters.active} options={ACTIVE} onChange={(v) => set({ active: v as ChatFilters["active"] })} />
        </>
      )}
      {(campaigns.length > 0 || filters.campaignId) && (
        <Pick label="Any campaign" value={filters.campaignId} options={campaigns} onChange={(v) => set({ campaignId: v })} />
      )}
      {place === "after_24h" ? null : place === "waiting" ? (
        <Toggle label="Closing soon" title="The 24-hour reply window closes in the next 4 hours" on={filters.closing === "1"} onChange={(on) => set({ closing: on ? "1" : undefined })} />
      ) : (
        <Toggle label="Can write now" title="Still inside the 24-hour window: no template needed" on={filters.canWrite === "1"} onChange={(on) => set({ canWrite: on ? "1" : undefined })} />
      )}
      {place === "browsing" && showHalfway && (
        <Toggle label="Dropped halfway" title="Stopped in the middle of a flow" on={filters.halfway === "1"} onChange={(on) => set({ halfway: on ? "1" : undefined })} />
      )}
      {Object.keys(filters).length > 0 && (
        <button type="button" onClick={() => onChange({})} className="h-8 inline-flex items-center gap-1 px-2 text-[12.5px] font-medium text-gray-500 hover:text-gray-800 cursor-pointer">
          <X className="w-3.5 h-3.5" /> Clear
        </button>
      )}
    </div>
  );
}
