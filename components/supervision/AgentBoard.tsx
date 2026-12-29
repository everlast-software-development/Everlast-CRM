"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, Users } from "lucide-react";
import type { SupervisionAgent, SupervisionOverview } from "@/types";
import { apiSupervisionHandOver } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { HandOverDialog, handOverSummary } from "@/components/HandOverDialog";
import { PRESENCE } from "./chips";
import { formatMinutes, personInitials, personName, timeAgo } from "./format";

export type AgentFilter = number | null;

const PRESENCE_ORDER = { ONLINE: 0, ON_BREAK: 1, OFFLINE: 2 } as const;

const SCROLLER =
  "flex gap-3 overflow-x-auto pb-1.5 -mb-1.5 [scrollbar-width:thin] [scrollbar-color:rgba(59,105,76,0.25)_transparent] [&::-webkit-scrollbar]:h-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-brand/25 [&::-webkit-scrollbar-thumb]:rounded-full";

function Stat({ label, value, tone, title }: { label: string; value: string | number; tone?: "red" | "muted"; title?: string }) {
  return (
    <div className="min-w-0" title={title}>
      <p
        className={`text-[15px] font-bold leading-tight tabular-nums ${
          tone === "red" ? "text-red-600" : tone === "muted" ? "text-gray-300" : "text-gray-800"
        }`}
      >
        {value}
      </p>
      <p className="text-[10px] text-gray-400 uppercase tracking-wide mt-0.5 truncate">{label}</p>
    </div>
  );
}

function cardClass(active: boolean, alert: boolean) {
  return `shrink-0 w-[248px] text-left bg-white rounded-xl border p-3.5 transition-colors cursor-pointer ${
    active
      ? "border-brand bg-brand-50 ring-1 ring-brand/15"
      : alert
        ? "border-red-200 hover:border-red-300"
        : "border-gray-100 hover:border-gray-200"
  }`;
}

// An admin answers patients but never owns chats, so there is nothing to open.
function AdminCard({ agent, name, now }: { agent: SupervisionAgent; name: string; now: number }) {
  return (
    <div className="shrink-0 w-[248px] bg-white rounded-xl border border-gray-100 p-3.5">
      <CardHead agent={agent} name={name} now={now} />
      <div className="grid grid-cols-3 gap-x-1.5 gap-y-2.5 mt-3 pt-2.5 border-t border-gray-50">
        <Stat label="Answered" value={agent.answeredToday} tone={agent.answeredToday === 0 ? "muted" : undefined} title="Patients answered today" />
        <Stat label="Replies" value={agent.repliesToday} tone={agent.repliesToday === 0 ? "muted" : undefined} title="Messages sent today" />
        <Stat label="Avg" value={formatMinutes(agent.avgResponseMinutes)} tone={agent.avgResponseMinutes === null ? "muted" : undefined} title="Average time to reply today" />
      </div>
      <p className="mt-2.5 text-[11px] text-gray-400">Admins reply without taking chats</p>
    </div>
  );
}

function CardHead({ agent, name, now, roomForButton = false }: { agent: SupervisionAgent; name: string; now: number; roomForButton?: boolean }) {
  const presence = PRESENCE[agent.status] ?? PRESENCE.OFFLINE;
  return (
    <div className={`flex items-center gap-2.5 ${roomForButton ? "pr-7" : ""}`}>
      <span className="relative shrink-0">
        <span
          className={`w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold ${
            agent.status === "OFFLINE" ? "bg-gray-100 text-gray-500" : "bg-brand-100 text-brand-fg"
          }`}
        >
          {personInitials(agent)}
        </span>
        <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${presence.dot}`} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-gray-900 truncate">{name}</p>
        <p className="text-[11px] text-gray-400 truncate">
          {presence.label}
          {agent.status !== "ONLINE" && agent.lastActiveAt ? ` · active ${timeAgo(agent.lastActiveAt, now)}` : ""}
        </p>
      </div>
    </div>
  );
}

function AgentCard({ agent, name, active, now, onClick, onHandOver }: {
  agent: SupervisionAgent; name: string; active: boolean; now: number; onClick: () => void; onHandOver?: () => void;
}) {
  const late = agent.waitingOverSla > 0;
  return (
    <div className="relative shrink-0 group">
    <button type="button" onClick={onClick} aria-pressed={active} className={cardClass(active, late)}>
      <CardHead agent={agent} name={name} now={now} roomForButton={!!onHandOver} />
      <div className="grid grid-cols-3 gap-x-1.5 gap-y-2.5 mt-3 pt-2.5 border-t border-gray-50">
        <Stat label="Open" value={agent.openChats} tone={agent.openChats === 0 ? "muted" : undefined} />
        <Stat
          label={late ? `${agent.waitingOverSla} late` : "Waiting"}
          value={agent.waiting}
          tone={late ? "red" : agent.waiting === 0 ? "muted" : undefined}
        />
        <Stat
          label="To resolve"
          value={agent.answeredNotResolved}
          tone={agent.answeredNotResolved === 0 ? "muted" : undefined}
          title="Answered, the patient is quiet, and nobody has resolved it"
        />
        <Stat label="Answered" value={agent.answeredToday} tone={agent.answeredToday === 0 ? "muted" : undefined} />
        <Stat label="Replies" value={agent.repliesToday} tone={agent.repliesToday === 0 ? "muted" : undefined} />
        <Stat label="Avg" value={formatMinutes(agent.avgResponseMinutes)} tone={agent.avgResponseMinutes === null ? "muted" : undefined} />
      </div>
    </button>
    {/* A sibling, not inside the card: a button can't hold a button. */}
    {onHandOver && (
      <button
        type="button"
        onClick={onHandOver}
        title={`Hand over ${personName(agent)}'s chats…`}
        aria-label={`Hand over ${personName(agent)}'s chats`}
        className="absolute top-3 right-3 w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-brand-fg transition-colors cursor-pointer"
      >
        <ArrowRightLeft className="w-3.5 h-3.5" />
      </button>
    )}
    </div>
  );
}

/**
 * One card per agent with today's numbers. Clicking a card narrows the chat
 * list to that agent's chats; clicking it again (or "Everyone") clears it.
 * Ordered by presence, then name, so cards don't jump around on refresh.
 */
export function AgentBoard({
  overview,
  loading,
  agentFilter,
  onAgentFilter,
  now,
  onHandedOver,
}: {
  overview: SupervisionOverview | null;
  loading: boolean;
  agentFilter: AgentFilter;
  onAgentFilter: (a: AgentFilter) => void;
  now: number;
  /** Shows a "Hand over…" action per agent (someone off or absent); called after one, to refresh. */
  onHandedOver?: () => void;
}) {
  const toast = useToast();
  const { me, can } = useCurrentUser();
  const [handingOver, setHandingOver] = useState<SupervisionAgent | null>(null);
  // Same rule as the server: only people who can assign (not a read-only
  // director), and not your own chats (that's "Hand over my chats").
  const mayHandOver = (a: SupervisionAgent) =>
    can("conversation:assign") && a.id !== me?.id && !a.isAdmin;
  const agents = useMemo(
    () =>
      [...(overview?.agents ?? [])].sort(
        (a, b) =>
          (PRESENCE_ORDER[a.status] ?? 3) - (PRESENCE_ORDER[b.status] ?? 3) ||
          personName(a).localeCompare(personName(b)),
      ),
    [overview],
  );

  if (!overview) {
    return (
      <div className={SCROLLER}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={`shrink-0 w-[248px] h-[118px] bg-white rounded-xl border border-gray-100 p-3.5 ${loading ? "animate-pulse" : ""}`}>
            <div className="flex gap-2.5">
              <div className="w-9 h-9 rounded-full bg-gray-100" />
              <div className="flex-1 space-y-1.5 pt-1">
                <div className="h-3 w-24 bg-gray-100 rounded" />
                <div className="h-2.5 w-16 bg-gray-100 rounded" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const online = agents.filter((a) => a.status === "ONLINE").length;
  const nameOf = (a: SupervisionAgent) =>
    a.isAdmin ? (a.id === me?.id ? "Admin (you)" : `${personName(a)} · Admin`) : a.id === me?.id ? `${personName(a)} (you)` : personName(a);

  return (
    <div>
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="text-[15px] font-bold text-gray-900">Team</h2>
        <p className="text-[12px] text-gray-400">
          {online} of {agents.length} online
        </p>
      </div>
      <div className={SCROLLER}>
        <button
          type="button"
          onClick={() => onAgentFilter(null)}
          aria-pressed={agentFilter === null}
          className={`${cardClass(agentFilter === null, false)} !w-[150px] flex flex-col justify-between`}
        >
          <span className="w-9 h-9 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </span>
          <span>
            <span className="block text-[13px] font-semibold text-gray-900">Everyone</span>
            <span className="block text-[11px] text-gray-400">All chats, all agents</span>
          </span>
        </button>

        {agents.map((a) => a.isAdmin ? (
          <AdminCard key={a.id} agent={a} name={nameOf(a)} now={now} />
        ) : (
          <AgentCard
            key={a.id}
            agent={a}
            name={nameOf(a)}
            now={now}
            active={agentFilter === a.id}
            onClick={() => onAgentFilter(agentFilter === a.id ? null : a.id)}
            onHandOver={onHandedOver && mayHandOver(a) ? () => setHandingOver(a) : undefined}
          />
        ))}

        {agents.length === 0 && (
          <div className="shrink-0 flex items-center px-4 text-[13px] text-gray-400">No agents on the team yet.</div>
        )}
      </div>

      {handingOver && (
        <HandOverDialog
          title={`Hand over ${personName(handingOver)}'s work`}
          intro={
            <>
              {personName(handingOver)} has {handingOver.openChats} open chat{handingOver.openChats === 1 ? "" : "s"}. Their open chats go to a
              colleague, or to whoever is online — useful when they&apos;re off or away.
            </>
          }
          excludeUserId={handingOver.id}
          confirmLabel="Hand over"
          onCancel={() => setHandingOver(null)}
          onConfirm={async (toUserId) => {
            try {
              const res = await apiSupervisionHandOver(handingOver.id, toUserId);
              setHandingOver(null);
              toast.success(handOverSummary(res.data));
              onHandedOver?.();
              return null;
            } catch (err) {
              return err instanceof Error ? err.message : "Couldn't hand over";
            }
          }}
        />
      )}
    </div>
  );
}
