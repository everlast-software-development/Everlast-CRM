"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, FileText, MessagesSquare, MonitorPlay, RefreshCw } from "lucide-react";
import { apiGetSupervisionConversations, apiGetSupervisionCounts, apiGetSupervisionFilterOptions, apiGetSupervisionOverview, apiSupervisionAssign } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { homePathFor } from "@/lib/permissions";
import type { ChatFilters, SupervisionConversation, SupervisionFilter, SupervisionOverview, FilterPlace } from "@/types";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { useActiveNumber } from "@/components/WhatsAppNumberProvider";
import { useToast } from "@/components/ui/toast";
import { PageSpinner } from "@/components/ui/spinner";
import { ErrorPanel } from "@/components/ErrorPanel";
import { ChatFilterBar, useChatFilterOptions } from "@/components/inbox/ChatFilterBar";
import { KpiStrip } from "@/components/supervision/KpiStrip";
import { AgentBoard, type AgentFilter } from "@/components/supervision/AgentBoard";
import { ConversationList, FILTER_TABS } from "@/components/supervision/ConversationList";
import { ConversationDetail, type DetailMenu } from "@/components/supervision/ConversationDetail";
import { HandOverDialog } from "@/components/HandOverDialog";
import { personName } from "@/components/supervision/format";

// ── Supervision ───────────────────────────────────────────────────────────────
//
// The screen a supervisor lives in: who is waiting and for how long, what every
// agent is doing, and one chat in full on the right. Data spans ALL WhatsApp
// lines (the switcher doesn't scope it); the number filter here narrows it.
//
// Live: socket events schedule a debounced refresh; a 30s poll covers lines this
// socket isn't in (the socket only joins the active number's room).
//
// The filter, agent, line and open chat live in the URL. Switching the
// active number (needed to act on another line's chat) remounts the dashboard,
// and the URL is what brings the supervisor straight back to the same chat.

const NO_FILTERS: ChatFilters = {};
const NONE: ReadonlySet<number> = new Set();
const PAGE = 30;
const POLL_MS = 15_000;
const DEBOUNCE_MS = 800;
const LIVE_EVENTS = ["message.created", "conversation.updated", "conversation.assigned", "conversation.outcome", "conversation.note", "flow.handoff"];

type ListState = { key: string; rows: SupervisionConversation[] | null; total: number | null; error: Error | null };

const SECTION_SCROLL =
  "[&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-brand/25 [&::-webkit-scrollbar-thumb]:rounded-full";

function parseAgent(v: string | null): AgentFilter {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
}

function parsePositiveInt(v: string | null): number | null {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
}

function updatedLabel(at: number | null, now: number): string {
  if (!at) return "Loading…";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return "Updated just now";
  if (s < 60) return `Updated ${s}s ago`;
  return `Updated ${Math.floor(s / 60)}m ago`;
}

function AccessRestricted() {
  const router = useRouter();
  const { me } = useCurrentUser();
  return (
    <div className="flex-1 overflow-y-auto bg-canvas px-6">
      <div className="max-w-md mx-auto mt-16 bg-white rounded-xl border border-gray-200 shadow-sm p-12 text-center">
        <svg className="w-12 h-12 text-gray-300 mx-auto mb-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
        <h2 className="text-[17px] font-bold text-gray-700 mb-2">Access Restricted</h2>
        <p className="text-[13px] text-gray-400">Supervision is for supervisors and admins. Ask an admin if you need it.</p>
        <button
          type="button"
          onClick={() => router.push(homePathFor(me))}
          className="mt-6 inline-flex items-center gap-2 bg-brand hover:bg-[#2f5840] active:bg-[#264a33] text-white text-[13px] font-semibold px-5 py-2.5 rounded-xl transition-colors cursor-pointer"
        >
          Go back
        </button>
      </div>
    </div>
  );
}

function SupervisionScreen() {
  const params = useSearchParams();
  const toast = useToast();
  const { numbers } = useActiveNumber();
  const { can } = useCurrentUser();

  // ── Selection (mirrored to the URL) ──
  const [filter, setFilter] = useState<SupervisionFilter>(() => {
    const f = params.get("filter");
    return FILTER_TABS.some((t) => t.value === f) ? (f as SupervisionFilter) : "waiting";
  });
  // The filters inside Waiting, After 24h and Browsing.
  const [chatFilters, setChatFilters] = useState<Record<FilterPlace, ChatFilters>>({ waiting: NO_FILTERS, after_24h: NO_FILTERS, browsing: NO_FILTERS });
  const filterPlace = filter === "waiting" || filter === "after_24h" || filter === "browsing" ? filter : null;
  const activeFilters = filterPlace ? chatFilters[filterPlace] : NO_FILTERS;
  const filtered = Object.keys(activeFilters).length > 0;
  const [agentFilter, setAgentFilter] = useState<AgentFilter>(() => parseAgent(params.get("agent")));
  const [numberId, setNumberId] = useState<number | undefined>(() => parsePositiveInt(params.get("number")) ?? undefined);
  const [selectedId, setSelectedId] = useState<number | null>(() => parsePositiveInt(params.get("c")));
  // The Details menu beside the chat: stays as it is from one chat to the next.
  const [menu, setMenu] = useState<DetailMenu>({ open: false, section: null });
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  // Only chats with a message in the last N days (0 = any time).
  const [days, setDays] = useState<number>(() => parsePositiveInt(params.get("days")) ?? 0);

  // ── Data ──
  const [overview, setOverview] = useState<SupervisionOverview | null>(null);
  const [overviewError, setOverviewError] = useState<Error | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [list, setList] = useState<ListState | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const listRef = useRef<ListState | null>(null);

  useEffect(() => {
    listRef.current = list;
  }, [list]);

  useEffect(() => {
    const q = new URLSearchParams();
    if (filter !== "waiting") q.set("filter", filter);
    if (days) q.set("days", String(days));
    if (agentFilter !== null) q.set("agent", String(agentFilter));
    if (numberId) q.set("number", String(numberId));
    if (selectedId) q.set("c", String(selectedId));
    const qs = q.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [filter, days, agentFilter, numberId, selectedId]);

  // Search is server-side; wait for the typing to settle.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  // Clock for "x ago" labels.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, []);

  // ── Live: socket events (debounced) + poll ──
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => setRefreshKey((k) => k + 1);
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(bump, DEBOUNCE_MS);
    };
    const socket = getSocket();
    LIVE_EVENTS.forEach((e) => socket.on(e, schedule));
    const poll = setInterval(() => {
      if (!document.hidden) bump();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) bump();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      LIVE_EVENTS.forEach((e) => socket.off(e, schedule));
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // ── Overview (KPIs + agents) ──
  useEffect(() => {
    let cancelled = false;
    apiGetSupervisionOverview(numberId)
      .then((res) => {
        if (cancelled) return;
        setOverview(res.data);
        setOverviewError(null);
        setLastUpdated(Date.now());
      })
      .catch((err) => {
        if (!cancelled) setOverviewError(err instanceof Error ? err : new Error(String(err)));
      });
    return () => {
      cancelled = true;
    };
  }, [numberId, refreshKey, retry]);

  // ── The number on every tab, for the same agent, line, period and search ──
  const countsKey = `${days}|${agentFilter ?? ""}|${numberId ?? ""}|${query}`;
  const [tabCounts, setTabCounts] = useState<{ key: string; counts: Record<SupervisionFilter, number> } | null>(null);
  useEffect(() => {
    let cancelled = false;
    apiGetSupervisionCounts({ agentId: agentFilter ?? undefined, numberId, search: query || undefined, days: days || undefined })
      .then((res) => {
        if (!cancelled) setTabCounts({ key: countsKey, counts: res.data });
      })
      .catch(() => {}); // the tabs still work without their numbers; the next refresh tries again
    return () => {
      cancelled = true;
    };
  }, [countsKey, agentFilter, numberId, query, days, refreshKey, retry]);
  const counts = tabCounts?.key === countsKey ? tabCounts.counts : null;

  // ── Chat list ──
  const listKey = `${filter}|${days}|${agentFilter ?? ""}|${numberId ?? ""}|${query}|${JSON.stringify(activeFilters)}`;

  useEffect(() => {
    let cancelled = false;
    const prev = listRef.current;
    const prevRows = prev && prev.key === listKey ? prev.rows : null;
    // A refresh reloads everything already on screen (up to 100), so live
    // updates don't snap a scrolled list back to its first page.
    const loaded = prevRows?.length ?? 0;
    const limit = prevRows ? Math.min(100, Math.max(PAGE, Math.ceil(loaded / PAGE) * PAGE)) : PAGE;
    apiGetSupervisionConversations({
      ...activeFilters,
      filter,
      agentId: agentFilter ?? undefined,
      numberId,
      search: query || undefined,
      days: days || undefined,
      page: 1,
      limit,
    })
      .then((res) => {
        if (cancelled) return;
        let rows = res.data;
        if (prevRows && loaded > limit) {
          const seen = new Set(rows.map((r) => r.id));
          rows = [...rows, ...prevRows.slice(limit).filter((r) => !seen.has(r.id))];
        }
        setList({ key: listKey, rows, total: res.pagination.total, error: null });
      })
      .catch((err) => {
        if (cancelled) return;
        setList((p) =>
          p && p.key === listKey && p.rows ? p : { key: listKey, rows: null, total: null, error: err instanceof Error ? err : new Error(String(err)) },
        );
      });
    return () => {
      cancelled = true;
    };
  }, [listKey, filter, activeFilters, days, agentFilter, numberId, query, refreshKey, retry]);

  const current = list && list.key === listKey ? list : null;
  const rows = current?.rows ?? null;
  const total = current?.total ?? null;
  const hasMore = !!rows && total !== null && rows.length < total;

  const loadMore = useCallback(async () => {
    const cur = listRef.current;
    if (!cur?.rows || loadingMore || cur.key !== listKey || cur.rows.length >= (cur.total ?? 0)) return;
    setLoadingMore(true);
    try {
      const res = await apiGetSupervisionConversations({
        ...activeFilters,
        filter,
        agentId: agentFilter ?? undefined,
        numberId,
        search: query || undefined,
        days: days || undefined,
        page: Math.floor(cur.rows.length / PAGE) + 1,
        limit: PAGE,
      });
      setList((p) => {
        if (!p || p.key !== cur.key || !p.rows) return p;
        const seen = new Set(p.rows.map((r) => r.id));
        return { ...p, rows: [...p.rows, ...res.data.filter((r) => !seen.has(r.id))], total: res.pagination.total };
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't load more chats");
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, listKey, filter, activeFilters, days, agentFilter, numberId, query, toast]);

  // ── Giving chats out by hand ──
  // The ticked patients, on this list only: another tab or filter starts again.
  const [picks, setPicks] = useState<{ key: string; ids: ReadonlySet<number> }>({ key: "", ids: NONE });
  const [assigning, setAssigning] = useState(false);
  const ticked = picks.key === listKey ? picks.ids : NONE;
  const tick = (ids: number[], on: boolean) => {
    const next = new Set(ticked);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    setPicks({ key: listKey, ids: next });
  };
  // One that left the list meanwhile (answered, given automatically) isn't among them.
  const chosen = (rows ?? []).filter((r) => ticked.has(r.id) && r.status !== "RESOLVED");

  async function assignChosen(agentId: number): Promise<string | null> {
    // A patient on two lines goes to one person, unless a colleague has the other chat.
    const chats = chosen.flatMap((r) => [r, ...r.otherChats.filter((o) => !o.assignedAgent || o.assignedAgent.id === r.assignedAgent?.id)]);
    try {
      const { data } = await apiSupervisionAssign(agentId, chats.map((c) => ({ id: c.id, agentId: c.assignedAgent?.id ?? null })));
      const [done, moved] = [data.assigned.length, data.changed.length];
      if (done) toast.success(`${done} chat${done === 1 ? "" : "s"} given to ${personName(data.agent)}`);
      if (moved) toast.info(`${moved} chat${moved === 1 ? " had" : "s had"} just gone to someone else, so ${moved === 1 ? "it stays" : "they stay"} there.`);
      if (!done && !moved) toast.info(`${personName(data.agent)} already has ${chosen.length === 1 ? "this chat" : "these chats"}.`);
      setAssigning(false);
      setPicks({ key: "", ids: NONE });
      refreshNow();
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "Couldn't assign the chats";
    }
  }

  // ── Derived ──
  const agentLabel = useMemo(() => {
    if (agentFilter === null) return null;
    const a = overview?.agents.find((x) => x.id === agentFilter);
    return a ? `${personName(a)}’s chats` : "One agent’s chats";
  }, [agentFilter, overview]);

  const loadOptions = useCallback((place: FilterPlace) => apiGetSupervisionFilterOptions(place, numberId), [numberId]);
  const filterOptions = useChatFilterOptions(filterPlace, loadOptions);

  const slaMinutes = overview?.slaMinutes ?? 30;

  const pickFilter = (f: SupervisionFilter) => setFilter(f);
  // An agent's card opens their chats; the other tabs hold nobody's.
  const pickAgent = (a: AgentFilter) => {
    setAgentFilter(a);
    if (a !== null && (filter === "waiting" || filter === "after_24h" || filter === "browsing" || filter === "resolved")) setFilter("with_agents");
  };
  const refreshNow = () => setRefreshKey((k) => k + 1);

  // Escape closes the open chat (mostly for the mobile drawer).
  useEffect(() => {
    if (selectedId === null) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "Escape" || t?.closest("input, textarea, [role=listbox]")) return;
      setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  if (overviewError && !overview) {
    return <ErrorPanel error={overviewError} reset={() => setRetry((n) => n + 1)} title="Couldn't load Supervision" />;
  }

  return (
    <div className={`flex-1 overflow-y-auto bg-canvas ${SECTION_SCROLL}`}>
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-[22px] font-bold text-gray-900 flex items-center gap-2">
              <Eye className="w-5 h-5 text-brand-fg" />
              Supervision
            </h1>
            <p className="text-[13px] text-gray-400 mt-0.5">
              Who&apos;s waiting, what every agent is doing, and every chat across all WhatsApp lines — live.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {numbers.length > 1 && (
              <select
                value={numberId ?? ""}
                onChange={(e) => setNumberId(e.target.value ? Number(e.target.value) : undefined)}
                aria-label="WhatsApp line"
                className="h-[38px] text-[13px] font-medium text-gray-700 bg-white border border-gray-200 hover:border-gray-300 rounded-xl pl-3 pr-8 outline-none focus:border-brand/50 cursor-pointer"
              >
                <option value="">All lines</option>
                {numbers.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                    {n.displayPhoneNumber ? ` · ${n.displayPhoneNumber}` : ""}
                  </option>
                ))}
              </select>
            )}
            <Link
              href={`/supervision/live${numberId ? `?number=${numberId}` : ""}`}
              title="Full-screen live dashboard for a wall screen"
              className="flex items-center gap-1.5 h-[38px] text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5840] px-3.5 rounded-xl transition-colors"
            >
              <MonitorPlay className="w-4 h-4" />
              Live view
            </Link>
            <Link
              href={`/supervision/reports${numberId ? `?number=${numberId}` : ""}`}
              title="Supervisor reports for a period — PDF, CSV and Excel"
              className="flex items-center gap-1.5 h-[38px] text-[13px] font-semibold text-brand-fg bg-white border border-brand/30 hover:bg-brand-100 px-3.5 rounded-xl transition-colors"
            >
              <FileText className="w-4 h-4" />
              Report
            </Link>
            <button
              type="button"
              onClick={refreshNow}
              title="Refresh now"
              className="flex items-center gap-1.5 h-[38px] text-[12px] text-gray-500 hover:text-gray-800 border border-gray-200 hover:bg-gray-50 bg-white px-3 rounded-xl transition-colors cursor-pointer"
            >
              <span className="relative flex w-2 h-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60 animate-ping" />
                <span className="relative inline-flex w-2 h-2 rounded-full bg-green-500" />
              </span>
              <span className="tabular-nums">{updatedLabel(lastUpdated, now)}</span>
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {assigning && chosen.length > 0 && (
          <HandOverDialog
            title={`Assign ${chosen.length} ${chosen.length === 1 ? "chat" : "chats"}`}
            intro="They get an alert, and the chats move to their My chats."
            heading="Give to"
            excludeUserId={null}
            allowNobody={false}
            detail={(id) => {
              const n = overview?.agents.find((a) => a.id === id)?.waiting;
              return n ? `${n} waiting` : null;
            }}
            // Agents first, online ones with the fewest patients waiting on top.
            rank={(u) => {
              const a = overview?.agents.find((x) => x.id === u.id);
              return (a?.role === "AGENT" ? 0 : 1e6) + (u.status === "ONLINE" ? 0 : u.status === "ON_BREAK" ? 1e4 : 2e4) + (a?.waiting ?? 0);
            }}
            confirmLabel="Assign"
            onCancel={() => setAssigning(false)}
            onConfirm={(id) => (id ? assignChosen(id) : Promise.resolve("Choose who to give them to"))}
          />
        )}

        <KpiStrip overview={overview} loading={!overview} filter={filter} onFilter={pickFilter} />

        <AgentBoard overview={overview} loading={!overview} agentFilter={agentFilter} onAgentFilter={pickAgent} now={now} onHandedOver={refreshNow} />

        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden lg:grid lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:h-[calc(100dvh-7rem)] lg:min-h-[560px]">
          {/* Master: the chat list */}
          <div className="flex flex-col min-h-0 h-[75dvh] lg:h-auto lg:border-r border-gray-100">
            {current?.error && !rows ? (
              <ErrorPanel compact error={current.error} reset={() => setRetry((n) => n + 1)} title="Couldn't load chats" />
            ) : (
              <ConversationList
                filter={filter}
                onFilter={setFilter}
                counts={counts}
                search={search}
                onSearch={setSearch}
                days={days}
                onDays={setDays}
                rows={rows}
                total={total}
                loading={!current}
                loadingMore={loadingMore}
                hasMore={hasMore}
                onLoadMore={loadMore}
                selectedId={selectedId}
                onSelect={setSelectedId}
                slaMinutes={slaMinutes}
                now={now}
                scopeLabel={agentLabel}
                filtered={filtered}
                showLine={numbers.length > 1 && !numberId}
                ticked={ticked}
                onTick={tick}
                onAssign={can("conversation:assign") ? () => setAssigning(true) : undefined}
                filterBar={filterPlace && (
                  <ChatFilterBar
                    place={filterPlace}
                    filters={activeFilters}
                    options={filterOptions}
                    showHalfway
                    onChange={(next) => setChatFilters((f) => ({ ...f, [filterPlace]: next }))}
                  />
                )}
              />
            )}
          </div>

          {/* Detail: a column on desktop, a full-screen drawer below lg */}
          {selectedId !== null ? (
            <div className="fixed inset-0 z-[70] flex flex-col bg-white lg:static lg:z-auto min-h-0">
              <ConversationDetail
                key={selectedId}
                conversationId={selectedId}
                refreshKey={refreshKey}
                now={now}
                onClose={() => setSelectedId(null)}
                onChanged={refreshNow}
                onOpenChat={(id) => setSelectedId(id)}
                menu={menu}
                onMenu={setMenu}
              />
            </div>
          ) : (
            <div className="hidden lg:flex flex-col items-center justify-center text-center px-8 bg-canvas">
              <div className="w-12 h-12 rounded-2xl bg-white border border-gray-100 flex items-center justify-center mb-3">
                <MessagesSquare className="w-5 h-5 text-gray-300" />
              </div>
              <p className="text-[14px] font-semibold text-gray-700">Pick a chat to see it in full</p>
              <p className="text-[12.5px] text-gray-400 mt-1 max-w-xs">
                Every message, and which agents wrote. The patient&apos;s journey, reply times, notes and history are under Details.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SupervisionPage() {
  const { ready, can } = useCurrentUser();
  if (!ready) return <PageSpinner />;
  if (!can("team:supervise")) return <AccessRestricted />;
  // useSearchParams needs a Suspense boundary in the app router.
  return (
    <Suspense fallback={<PageSpinner />}>
      <SupervisionScreen />
    </Suspense>
  );
}
