"use client";

import type { ReactNode } from "react";
import { CalendarClock, CheckCheck, CircleCheckBig, Clock, MousePointerClick, UserRound } from "lucide-react";
import type { SupervisionFilter, SupervisionOverview } from "@/types";
import { formatMinutes } from "./format";

interface CardProps {
  title: string;
  icon: ReactNode;
  value: ReactNode;
  sub: ReactNode;
  active?: boolean;
  alert?: boolean;
  onClick?: () => void;
}

// Same anatomy as the Dashboard's StatCard, made clickable: each card is a
// shortcut to the chat list filtered to exactly those chats. Also the
// Marketing dashboard's audience tiles.
export function KpiCard({ title, icon, value, sub, active, alert, onClick }: CardProps) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-gray-400 uppercase tracking-wide leading-tight truncate">{title}</span>
        <span className={alert ? "text-red-500" : active ? "text-brand-fg" : "text-gray-300"}>{icon}</span>
      </span>
      <span className={`text-[26px] font-bold leading-tight tabular-nums ${alert ? "text-red-600" : "text-gray-900"}`}>{value}</span>
      <span className="text-[12px] font-medium leading-tight text-gray-400 min-h-[16px]">{sub}</span>
    </>
  );
  const base = "relative text-left bg-white rounded-xl border p-4 flex flex-col gap-1 transition-colors min-w-0";
  if (!onClick) {
    return <div className={`${base} border-gray-100`}>{body}</div>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`${base} cursor-pointer ${
        active
          ? "border-brand bg-brand-50 ring-1 ring-brand/15"
          : alert
            ? "border-red-200 hover:border-red-300 hover:bg-red-50/40"
            : "border-gray-100 hover:border-gray-200 hover:bg-gray-50/60"
      }`}
    >
      {alert && !active && <span aria-hidden className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-red-500" />}
      {body}
    </button>
  );
}

export function KpiStrip({
  overview,
  loading,
  filter,
  onFilter,
}: {
  overview: SupervisionOverview | null;
  loading: boolean;
  /** The list's current filter, or null when the list isn't showing. */
  filter: SupervisionFilter | null;
  onFilter: (f: SupervisionFilter) => void;
}) {
  if (!overview) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className={`h-[104px] bg-white rounded-xl border border-gray-100 p-4 ${loading ? "animate-pulse" : ""}`}>
            <div className="h-2.5 w-24 bg-gray-100 rounded" />
            <div className="h-6 w-12 bg-gray-100 rounded mt-3" />
            <div className="h-2.5 w-20 bg-gray-100 rounded mt-3" />
          </div>
        ))}
      </div>
    );
  }

  const k = overview.kpis;
  const sla = overview.slaMinutes;

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <KpiCard
        title="Waiting"
        icon={<Clock className="w-4 h-4" />}
        value={k.waiting}
        alert={k.waitingOverSla > 0}
        active={filter === "waiting"}
        onClick={() => onFilter("waiting")}
        sub={
          k.waiting === 0 ? (
            <>
              Nobody is waiting
              {k.after24h > 0 && <span className="block text-red-600 font-semibold">{k.after24h} after 24 hours</span>}
            </>
          ) : (
            <>
              {k.waitingOverSla > 0 ? (
                <span className="text-red-600 font-semibold">{k.waitingOverSla} over {sla} min</span>
              ) : (
                <span className="text-brand-fg">All under {sla} min</span>
              )}
              <span> · longest {formatMinutes(k.longestWaitMinutes)}</span>
              {k.agentOfflineWaiting > 0 && <span className="block">{k.agentOfflineWaiting} with an offline agent</span>}
              {k.after24h > 0 && <span className="block text-red-600 font-semibold">{k.after24h} more after 24 hours</span>}
            </>
          )
        }
      />
      <KpiCard
        title="Waiting for their agent"
        icon={<UserRound className="w-4 h-4" />}
        value={k.waitingWithAgents}
        alert={k.waitingWithAgentsOverSla > 0}
        active={filter === "with_agents"}
        onClick={() => onFilter("with_agents")}
        sub={
          k.waitingWithAgentsOverSla > 0 ? (
            <span className="text-red-600 font-semibold">{k.waitingWithAgentsOverSla} over {sla} min</span>
          ) : k.waitingWithAgents > 0 ? (
            <span className="text-brand-fg">All under {sla} min</span>
          ) : (
            "Agents are up to date"
          )
        }
      />
      <KpiCard
        title="Not resolved"
        icon={<CircleCheckBig className="w-4 h-4" />}
        value={k.answeredNotResolved}
        onClick={() => onFilter("with_agents")}
        sub="Answered, still open with an agent"
      />
      <KpiCard
        title="Browsing"
        icon={<MousePointerClick className="w-4 h-4" />}
        value={k.browsing}
        active={filter === "browsing"}
        onClick={() => onFilter("browsing")}
        sub={`${k.droppedHalfwayToday} dropped halfway today`}
      />
      <KpiCard
        title="Follow-ups due"
        icon={<CalendarClock className="w-4 h-4" />}
        value={k.followUpsDue}
        alert={k.followUpsDue > 0}
        active={filter === "follow_up"}
        onClick={() => onFilter("follow_up")}
        sub={k.followUpsDue > 0 ? <span className="text-red-600 font-semibold">Due now or overdue</span> : "Nothing due"}
      />
      <KpiCard
        title="Answered today"
        icon={<CheckCheck className="w-4 h-4" />}
        value={k.answeredToday}
        sub={
          <>
            First reply in {formatMinutes(k.avgFirstResponseMinutes)}
            {k.unansweredToday > 0 && <span className="text-red-600 font-semibold"> · {k.unansweredToday} unanswered</span>}
          </>
        }
      />
    </div>
  );
}
