"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarClock, Clock, Hourglass, Lock, MousePointerClick } from "lucide-react";
import type { ConversationView } from "@/types";
import { WINDOW_MS, isWindowClosed, windowRemainingMs } from "@/lib/messagingWindow";
import {
  OUTCOME_CHIP, OUTCOME_LABEL, OVERDUE_CHIP,
  activeOutcome, fmtElapsed, fmtWhen, isOverdue, personName, tapSinceReply, waitTone, waitingReason,
  type InboxConversation,
} from "@/lib/chatOutcome";

// "Closing soon": the last hours of the 24-hour window (the API's CLOSING_SOON_MS).
const CLOSING_SOON_MS = 4 * 60 * 60 * 1000;
const CHIP = "text-[10.5px] font-semibold rounded px-1.5 py-px border whitespace-nowrap";

function initialsOf(name: string | undefined | null): string {
  if (!name) return "?";
  return name.split(" ").slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const diffDays = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (diffDays === 0) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// The row's content: a link to the chat, or only information when the chat has
// no agent and this person can't open it.
function RowBody({ href, locked, className, children }: { href: string; locked: boolean; className: string; children: ReactNode }) {
  return locked
    ? <div className={className} title="No agent has this chat. It opens for the agent it is given to.">{children}</div>
    : <Link href={href} className={className}>{children}</Link>;
}

/** One chat in the inbox list: what matters depends on the tab it's in. */
export function ChatRow({ chat: c, view, isOpen, meId, now, selected, onSelect }: {
  chat: InboxConversation;
  view: ConversationView;
  isOpen: boolean;
  meId: number | undefined;
  now: number;
  /** My chats: the tick box to resolve several at once. */
  selected?: boolean;
  onSelect?: (on: boolean) => void;
}) {
  const id = String(c.id ?? c._id);
  const browsing = view === "browsing";
  const locked = !!c.locked;
  // People who only tap buttons aren't unread work, nor is a chat someone else will get.
  const unread = isOpen || browsing || locked ? 0 : c.unreadCount;
  const displayName = c.customer?.name || c.customer?.phone || "Unknown";
  const windowClosed = isWindowClosed(c.lastCustomerMessageAt, now);
  const waiting = !!c.awaitingReplySince && c.status !== "RESOLVED";
  const waitingMs = waiting ? now - new Date(c.awaitingReplySince!).getTime() : null;
  const leftMs = windowRemainingMs(c.lastCustomerMessageAt, now);
  const closingSoon = (waiting || browsing) && leftMs > 0 && leftMs <= CLOSING_SOON_MS;
  // Red where someone still has to write to them; a list of finished chats
  // would otherwise be red from top to bottom.
  const alarm = windowClosed && (waiting || browsing || view === "follow_ups");

  // Only a follow-up shows; legacy Booked / Not interested / No answer rows read as none.
  const outcome = activeOutcome(c.outcome);
  const overdue = !!outcome && isOverdue(c.followUpAt, now);
  const followUpLine = view === "follow_ups" && !!outcome && !!c.followUpAt;

  const mine = !!c.assignedAgent && c.assignedAgent.id === meId;
  const ownerAway = c.assignedAgent?.status === "OFFLINE";
  // Who spoke last, so the preview reads like WhatsApp's.
  const lastBy = c.lastSenderType === "BOT" ? "⚡ " : c.lastSenderType === "AGENT" ? (c.assignedAgent && !mine ? "Team: " : "You: ") : "";
  const tapped = browsing ? c.lastTap ?? null : view === "mine" ? tapSinceReply(c) : null;
  const time = browsing ? c.lastTapAt ?? c.browsingAt ?? c.lastMessageAt : c.lastMessageAt;
  const needsPerson = view === "waiting" || view === "after_24h";
  const inWaiting = needsPerson || locked;
  const reason = inWaiting ? waitingReason(c) : null;

  return (
    <div
      className={`group relative flex border-b border-gray-100 transition-colors ${
        isOpen ? "bg-brand-100" : locked ? "bg-white" : alarm ? "bg-red-50 hover:bg-red-100/70" : unread > 0 ? "bg-white hover:bg-brand-50" : "bg-white hover:bg-gray-50"
      }`}
    >
      {/* Left rail: open chat or unread */}
      <span
        aria-hidden
        className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full ${
          isOpen ? "bg-brand" : alarm && !locked ? "bg-red-500" : unread > 0 ? "bg-brand/70" : "bg-transparent"
        }`}
      />
      {onSelect && (
        <label className="flex items-center pl-4 pr-1 cursor-pointer" title="Tick to resolve">
          <input
            type="checkbox"
            checked={!!selected}
            onChange={(e) => onSelect(e.target.checked)}
            aria-label={`Select ${displayName}`}
            className="w-4 h-4 accent-brand cursor-pointer"
          />
        </label>
      )}
      <RowBody href={`/chats/${id}`} locked={locked} className={`flex flex-1 min-w-0 gap-3 py-2.5 pr-4 ${onSelect ? "pl-2" : "pl-4"}`}>
        <span className={`w-10 h-10 mt-0.5 rounded-full flex items-center justify-center font-bold text-[12px] shrink-0 ${
          unread > 0 || isOpen ? "bg-brand-200 text-brand-strong" : "bg-[#EEF1EF] text-gray-500"
        }`}>
          {initialsOf(displayName)}
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-baseline gap-2">
            <span className={`bidi-line text-[14px] truncate ${unread > 0 ? "font-bold text-gray-900" : "font-semibold text-gray-800"}`}>
              {displayName}
            </span>
            <span className={`text-[11px] shrink-0 tabular-nums ${unread > 0 ? "text-brand-fg font-semibold" : "text-gray-400"}`}>
              {time ? formatTime(time) : "—"}
            </span>
          </div>

          {followUpLine && (
            <div className={`mt-1 inline-flex max-w-full items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[12px] font-semibold tabular-nums ${overdue ? OVERDUE_CHIP : OUTCOME_CHIP.FOLLOW_UP}`}>
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{overdue ? "Overdue · was due " : "Follow up "}{fmtWhen(c.followUpAt!)}</span>
            </div>
          )}

          {/* What they tapped (browsing), or the last message */}
          <div className="flex justify-between items-center gap-2 mt-0.5">
            {locked ? (
              <span className="min-w-0 flex items-center gap-1 text-[13px] text-gray-400">
                <Lock className="w-3 h-3 shrink-0" />
                <span className="truncate">Waiting for an agent</span>
              </span>
            ) : browsing && tapped ? (
              <span className="min-w-0 flex items-center gap-1 text-[13px] text-gray-700">
                <MousePointerClick className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                <span className="bidi-line truncate">{tapped}</span>
              </span>
            ) : (
              <span className={`min-w-0 flex text-[13px] ${unread > 0 ? "text-gray-700" : "text-gray-500"}`}>
                {lastBy && <span className="shrink-0 whitespace-pre text-gray-400">{lastBy}</span>}
                <span className="bidi-line truncate">{c.lastMessage || "No messages yet"}</span>
              </span>
            )}
            {unread > 0 && (
              <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-brand text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5 min-h-[20px]">
            {inWaiting && c.assignedAgent && (
              <span className={`${CHIP} max-w-[170px] truncate bg-gray-100 text-gray-700 border-gray-200`} title={`${personName(c.assignedAgent)} had this chat`}>
                {personName(c.assignedAgent)} is offline
              </span>
            )}
            {reason && (
              <span className={`${CHIP} ${reason === "Asked for an agent" ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-gray-50 text-gray-600 border-gray-200"}`}>
                {reason}
              </span>
            )}
            {(needsPerson || browsing) && c.interest && c.interest !== tapped && (
              <span className={`${CHIP} bidi-line max-w-[170px] truncate bg-brand-50 text-brand-fg border-brand-200`} title={`Interested in ${c.interest}`}>{c.interest}</span>
            )}
            {browsing && c.lastCampaign && (
              <span className="min-w-0 max-w-full truncate text-[11px] text-gray-400" title={`Campaign: ${c.lastCampaign.name}`}>{c.lastCampaign.name}</span>
            )}
            {!browsing && tapped && (
              <span className={`${CHIP} inline-flex items-center gap-1 max-w-[200px] bg-gray-50 text-gray-600 border-gray-200`} title="Tapped a button after your last reply">
                <MousePointerClick className="w-3 h-3 shrink-0" /> <span className="bidi-line truncate">Tapped: {tapped}</span>
              </span>
            )}
            {c.status !== "OPEN" && (
              <span className={`text-[10.5px] font-semibold px-1.5 py-px rounded ${c.status === "PENDING" ? "bg-amber-50 text-amber-600" : "bg-gray-100 text-gray-500"}`}>
                {c.status === "PENDING" ? "Pending" : "Resolved"}
              </span>
            )}
            {outcome && !followUpLine && (
              <span title={c.followUpAt ? `Follow up ${overdue ? "was due" : "due"} ${fmtWhen(c.followUpAt)}` : OUTCOME_LABEL[outcome]} className={`${CHIP} ${overdue ? OVERDUE_CHIP : OUTCOME_CHIP[outcome]}`}>
                {OUTCOME_LABEL[outcome]}
              </span>
            )}
            {view === "all" && !locked && (c.assignedAgent ? (
              <span className={`${CHIP} max-w-[150px] truncate ${mine ? "bg-brand-100 text-brand-fg border-brand-200" : "bg-gray-100 text-gray-600 border-gray-200"}`}>
                {mine ? "You" : personName(c.assignedAgent)}{ownerAway ? " · offline" : ""}
              </span>
            ) : c.browsingAt && !waiting && c.status !== "RESOLVED" ? (
              <span className={`${CHIP} bg-gray-50 text-gray-500 border-gray-200`}>Browsing</span>
            ) : null)}
            {c.aiActiveAt && !c.assignedAgent && c.status !== "RESOLVED" && (
              <span title="The store's AI is answering" className="text-[10.5px] font-semibold text-teal-700">AI answering</span>
            )}
            {windowClosed && (
              <span
                title="24-hour window closed: only templates can be sent"
                className={`${CHIP} inline-flex items-center gap-1 ${alarm ? "text-red-700 bg-red-100 border-red-300" : "text-gray-500 bg-gray-50 border-gray-200"}`}
              >
                <Clock className="w-3 h-3" /> Window closed
              </span>
            )}
            {browsing && !windowClosed && !closingSoon && (
              <span title="Still inside the 24-hour window: no template needed" className={`${CHIP} text-emerald-700 bg-emerald-50 border-emerald-200`}>Can write now</span>
            )}
            {closingSoon && (
              <span title={`The 24-hour window closes at ${fmtWhen(new Date(new Date(c.lastCustomerMessageAt!).getTime() + WINDOW_MS).toISOString())}`} className={`${CHIP} inline-flex items-center gap-1 text-orange-700 bg-orange-50 border-orange-200`}>
                <Clock className="w-3 h-3" /> closes in {fmtElapsed(leftMs)}
              </span>
            )}
            {waitingMs !== null && (
              <span
                title={`Waiting for a reply since ${fmtWhen(c.awaitingReplySince!)}`}
                className={`ml-auto shrink-0 inline-flex items-center gap-1 tabular-nums ${CHIP} ${waitTone(waitingMs)}`}
              >
                <Hourglass className="w-3 h-3" /> waiting {fmtElapsed(waitingMs)}
              </span>
            )}
          </div>
        </div>
      </RowBody>
    </div>
  );
}
