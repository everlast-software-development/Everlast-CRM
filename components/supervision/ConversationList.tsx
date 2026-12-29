"use client";

import type { ReactNode } from "react";
import { MousePointerClick, Search, StickyNote, X } from "lucide-react";
import type { SupervisionConversation, SupervisionFilter } from "@/types";
import { Spinner } from "@/components/ui/spinner";
import { waitingReason } from "@/lib/chatOutcome";
import { FlowChip, NumberChip, OutcomeChip, WaitChip } from "./chips";
import { WAIT_WARN_MINUTES, formatPhone, initials, messagePreview, patientName, personName, timeAgo } from "./format";

// The same places as the inbox's tabs, for the whole team.
export const FILTER_TABS: { value: SupervisionFilter; label: string }[] = [
  { value: "waiting", label: "Waiting" },
  { value: "with_agents", label: "With agents" },
  { value: "browsing", label: "Browsing" },
  { value: "follow_up", label: "Follow-ups" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All" },
];

const EMPTY: Record<SupervisionFilter, { title: string; sub: string }> = {
  waiting: { title: "Nobody is waiting.", sub: "Patients who need a person and have no agent, or whose agent is offline, show here." },
  with_agents: { title: "No open chats with agents.", sub: "Chats an agent replied in, until they resolve them, show here." },
  browsing: { title: "Nobody is browsing.", sub: "People who only tapped buttons, and were answered by a flow, show here." },
  follow_up: { title: "No follow-ups scheduled.", sub: "Chats an agent marked “Follow up” show here, soonest first." },
  resolved: { title: "Nothing resolved yet.", sub: "Finished chats show here. One reopens if the patient writes again." },
  all: { title: "No chats here yet.", sub: "Conversations from every WhatsApp line show here." },
};

const REASON_CHIP = "text-[10.5px] font-semibold rounded px-1.5 py-px border whitespace-nowrap";

const SENDER_PREFIX: Record<string, string> = { CUSTOMER: "Patient: ", AGENT: "Agent: ", BOT: "Bot: " };

const SCROLL =
  "[&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-brand/25 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-brand/50";

function Row({
  c,
  filter,
  selected,
  slaMinutes,
  now,
  onSelect,
}: {
  c: SupervisionConversation;
  filter: SupervisionFilter;
  selected: boolean;
  slaMinutes: number;
  now: number;
  onSelect: () => void;
}) {
  const waiting = c.waitingMinutes;
  const late = c.overSla || (waiting !== null && waiting >= slaMinutes);
  const warn = !late && waiting !== null && waiting >= WAIT_WARN_MINUTES;
  const name = patientName(c.customer);
  const prefix = c.lastSenderType ? SENDER_PREFIX[c.lastSenderType] : "";
  const browsing = filter === "browsing";
  const reason = filter === "waiting" ? waitingReason(c) : null;
  // People who only tap buttons aren't unread work.
  const unread = browsing ? 0 : c.unreadCount;
  const preview = c.lastMessage ? messagePreview({ messageType: null, content: c.lastMessage }) : "";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={`group relative w-full text-left flex gap-3 px-4 py-3 border-b border-gray-100 transition-colors cursor-pointer ${
        selected ? "bg-brand-100" : late ? "bg-red-50 hover:bg-red-100/70" : "bg-white hover:bg-gray-50"
      }`}
    >
      <span
        aria-hidden
        className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full ${
          selected ? "bg-brand" : late ? "bg-red-500" : warn ? "bg-amber-400" : "bg-transparent"
        }`}
      />

      <div className="shrink-0 mt-0.5">
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-[12px] ${
            selected || waiting !== null ? "bg-brand-200 text-brand-strong" : "bg-[#EEF1EF] text-gray-500"
          }`}
        >
          {initials(c.customer.name || c.customer.phone)}
        </div>
      </div>

      <div className="flex-1 min-w-0">
        {/* Name + when */}
        <div className="flex justify-between items-baseline gap-2">
          <span className="min-w-0 truncate">
            <span className={`text-[14px] ${waiting !== null ? "font-bold text-gray-900" : "font-semibold text-gray-800"}`}>{name}</span>
            {c.customer.name && <span dir="ltr" className="inline-block text-[11.5px] text-gray-400 mx-1.5">{formatPhone(c.customer.phone)}</span>}
          </span>
          <span className={`text-[11px] shrink-0 tabular-nums ${late ? "text-red-600 font-semibold" : "text-gray-400"}`}>
            {c.lastMessageAt ? timeAgo(c.lastMessageAt, now) : "—"}
          </span>
        </div>

        {/* Latest message + the wait */}
        <div className="flex justify-between items-center gap-2 mt-0.5">
          {browsing && c.lastTap ? (
          <span className="min-w-0 flex items-center gap-1 text-[13px] text-gray-700">
            <MousePointerClick className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <span className="bidi-line truncate">{c.lastTap}</span>
          </span>
          ) : (
          <span className={`min-w-0 flex text-[13px] ${c.lastSenderType === "CUSTOMER" ? "text-gray-700" : "text-gray-500"}`}>
            {prefix && <span className={`shrink-0 whitespace-pre ${c.lastSenderType === "CUSTOMER" ? "text-gray-500 font-medium" : "text-gray-400"}`}>{prefix}</span>}
            <span className="bidi-line truncate">{preview || <span className="italic text-gray-400">No messages yet</span>}</span>
          </span>
          )}
          <span className="flex items-center gap-1.5 shrink-0">
            <WaitChip minutes={waiting} slaMinutes={slaMinutes} />
            {unread > 0 && (
              <span
                title={`${unread} unread message${unread === 1 ? "" : "s"}`}
                className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand text-white text-[11px] font-bold tabular-nums flex items-center justify-center"
              >
                {unread}
              </span>
            )}
          </span>
        </div>

        {/* State: why they wait, follow-up, flow, notes · line, owner */}
        <div className="flex items-center gap-1.5 mt-1.5 min-h-[20px]">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            {reason && (
              <span className={`${REASON_CHIP} ${reason === "Asked for an agent" ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-gray-50 text-gray-600 border-gray-200"}`}>
                {reason}
              </span>
            )}
            {(browsing || filter === "waiting") && c.interest && c.interest !== c.lastTap && (
              <span title={`Interested in ${c.interest}`} className={`${REASON_CHIP} bidi-line max-w-[140px] truncate bg-brand-50 text-brand-fg border-brand-200`}>{c.interest}</span>
            )}
            {browsing && c.lastCampaign && (
              <span title={`Campaign: ${c.lastCampaign.name}`} className="min-w-0 truncate text-[11px] text-gray-400">{c.lastCampaign.name}</span>
            )}
            <OutcomeChip outcome={c.outcome} followUpAt={c.followUpAt} followUpOverdue={c.followUpOverdue} />
            <FlowChip flow={c.flow} />
            {c.noteCount > 0 && (
              <span title={`${c.noteCount} note${c.noteCount === 1 ? "" : "s"}`} className="inline-flex items-center gap-0.5 text-[10.5px] text-gray-400">
                <StickyNote className="w-3 h-3" />
                {c.noteCount}
              </span>
            )}
          </div>
          <NumberChip label={c.whatsappNumber.label} />
          {c.otherChats.length > 0 && (
            <span
              title={c.otherChats.map((o) => `Also on ${o.whatsappNumber.label}`).join("\n")}
              className="shrink-0 text-[10.5px] font-semibold text-gray-500 bg-gray-100 rounded-full px-1.5 py-0.5"
            >
              +{c.otherChats.length} line{c.otherChats.length === 1 ? "" : "s"}
            </span>
          )}
          {c.assignedAgent ? (
            <span
              title={`Assigned to ${personName(c.assignedAgent)}`}
              className="shrink-0 max-w-[140px] truncate text-[11px] font-semibold text-gray-700"
            >
              {personName(c.assignedAgent)}
              {c.assignedAgent.status === "OFFLINE" && <span className="font-medium text-amber-700"> · offline</span>}
            </span>
          ) : c.status !== "RESOLVED" && !browsing ? (
            <span className="text-[10.5px] font-medium text-amber-600 shrink-0">No agent</span>
          ) : null}
        </div>
      </div>
    </button>
  );
}

export function ConversationList({
  filter,
  onFilter,
  counts,
  search,
  onSearch,
  days,
  onDays,
  rows,
  total,
  loading,
  loadingMore,
  hasMore,
  onLoadMore,
  selectedId,
  onSelect,
  slaMinutes,
  now,
  scopeLabel,
  filterBar,
  filtered,
}: {
  filter: SupervisionFilter;
  onFilter: (f: SupervisionFilter) => void;
  counts: Partial<Record<SupervisionFilter, number>>;
  search: string;
  onSearch: (s: string) => void;
  /** Only chats with a message in the last N days (0 = any time). */
  days: number;
  onDays: (d: number) => void;
  rows: SupervisionConversation[] | null;
  total: number | null;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  slaMinutes: number;
  now: number;
  /** "Sara's chats", "Unassigned chats" — shown when an agent filter is on. */
  scopeLabel: string | null;
  /** The filters inside Waiting / Browsing. */
  filterBar?: ReactNode;
  /** Some of them are on. */
  filtered: boolean;
}) {
  const empty = EMPTY[filter];

  return (
    <div className="flex flex-col min-h-0 h-full">
      {/* Search */}
      <div className="px-4 pt-4 pb-3 flex items-center gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2.5 focus-within:border-brand/40">
          <Search className="w-3.5 h-3.5 text-gray-400 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search patient name or number..."
            aria-label="Search chats"
            className="flex-1 min-w-0 text-[13px] text-gray-600 placeholder:text-gray-400 outline-none bg-transparent [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <button type="button" onClick={() => onSearch("")} aria-label="Clear search" className="text-gray-300 hover:text-gray-500 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <select
          value={days}
          onChange={(e) => onDays(Number(e.target.value))}
          aria-label="Last message within"
          title="Only chats with a message in this period"
          className="shrink-0 text-[12.5px] text-gray-600 bg-gray-50 border border-gray-100 rounded-xl px-2 py-2.5 outline-none focus:border-brand/40 cursor-pointer"
        >
          <option value={0}>Any time</option>
          <option value={1}>Last 24h</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      {/* Filter tabs */}
      <div
        role="tablist"
        aria-label="Chat filter"
        className="flex gap-2.5 pl-4 pr-2 border-b border-gray-100 overflow-x-auto shrink-0 [scrollbar-width:thin] [scrollbar-color:rgba(59,105,76,0.25)_transparent] [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-brand/25 [&::-webkit-scrollbar-thumb]:rounded-full"
      >
        {FILTER_TABS.map((t) => {
          const active = filter === t.value;
          const n = counts[t.value];
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFilter(t.value)}
              className={`shrink-0 flex items-center gap-1 pb-2 -mb-px border-b-2 text-[12.5px] transition-colors cursor-pointer ${
                active ? "border-brand text-brand-fg font-semibold" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {t.label}
              {n !== undefined && n > 0 && (
                <span
                  className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10.5px] font-semibold flex items-center justify-center tabular-nums ${
                    t.value === "waiting" ? "bg-amber-100 text-amber-700" : active ? "bg-brand-200 text-brand-fg" : "bg-gray-100 text-gray-500"
                  }`}
                >
                  {n > 999 ? "999+" : n}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {filterBar && <div className="px-4 py-2.5 border-b border-gray-100 shrink-0">{filterBar}</div>}

      {scopeLabel && (
        <div className="px-4 py-1.5 text-[11.5px] text-gray-500 bg-gray-50/70 border-b border-gray-100 shrink-0">
          Showing <span className="font-semibold text-gray-700">{scopeLabel}</span>
          {total !== null && ` · ${total} chat${total === 1 ? "" : "s"}`}
        </div>
      )}

      {/* Rows */}
      <div
        onScroll={(e) => {
          const el = e.currentTarget;
          if (hasMore && !loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 150) onLoadMore();
        }}
        className={`flex-1 min-h-0 overflow-y-auto ${SCROLL}`}
      >
        {rows === null || (loading && rows.length === 0) ? (
          Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex gap-3 px-4 py-3 border-b border-gray-100 animate-pulse">
              <div className="w-10 h-10 rounded-full bg-gray-200 shrink-0" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-3 bg-gray-200 rounded w-2/3" />
                <div className="h-2.5 bg-gray-100 rounded w-full" />
                <div className="h-2.5 bg-gray-100 rounded w-1/3" />
              </div>
            </div>
          ))
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-14">
            <p className="text-[14px] font-semibold text-gray-700">
              {search ? `No chats match “${search}”` : filtered ? "No chats match these filters." : empty.title}
            </p>
            <p className="text-[12.5px] text-gray-400 mt-1 max-w-[280px]">
              {search ? "Try a different name or number, or another tab." : filtered ? "Clear one to see more." : scopeLabel ? `Nothing for ${scopeLabel.toLowerCase()} in this tab.` : empty.sub}
            </p>
          </div>
        ) : (
          rows.map((c) => (
            <Row key={c.id} c={c} filter={filter} selected={selectedId === c.id} slaMinutes={slaMinutes} now={now} onSelect={() => onSelect(c.id)} />
          ))
        )}

        {rows && rows.length > 0 && (
          <div className="flex items-center justify-center py-3">
            {loadingMore ? (
              <Spinner size="sm" label="Loading more" />
            ) : hasMore ? (
              <button type="button" onClick={onLoadMore} className="text-[12px] font-semibold text-brand-fg hover:underline cursor-pointer">
                Load more
              </button>
            ) : (
              <span className="text-[11px] text-gray-300">No more chats</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
