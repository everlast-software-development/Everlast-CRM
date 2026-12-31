"use client";

import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useMemo, useRef, useCallback, useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, CheckCircle2, Lock, LogOut, MessageSquarePlus } from "lucide-react";
import { NewChatDialog } from "@/components/NewChatDialog";
import { useConversations } from "@/hooks/useConversations";
import { disconnectSocket, getSocket } from "@/lib/socket";
import { apiGetChatFilterOptions, apiGetConversationCounts, apiLogout, apiResolveConversations } from "@/lib/api";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { PageSpinner, Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { homePathFor } from "@/lib/permissions";
import { ConversationsContext } from "@/components/ConversationsContext";
import { ChatFilterBar, useChatFilterOptions } from "@/components/inbox/ChatFilterBar";
import { ChatRow } from "@/components/inbox/ChatRow";
import type { ChatFilters, Conversation, ConversationCounts, ConversationView, FilterPlace } from "@/types";
import { isWindowClosed } from "@/lib/messagingWindow";
import type { InboxConversation } from "@/lib/chatOutcome";

const getId = (c: Conversation) => String(c.id ?? c._id);

function LogoutDrawer({ open, onConfirm, onCancel }: { open: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col justify-end duration-300 transition-opacity ${
        open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      }`}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40" />

      {/* Panel */}
      <div
        className={`relative bg-white rounded-t-2xl shadow-2xl px-5 pt-4 pb-10 transition-transform duration-300 ease-out ${
          open ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="w-9 h-1 rounded-full bg-gray-200 mx-auto mb-5" />

        <div className="flex items-center gap-4 mb-6">
          <div className="w-11 h-11 rounded-full bg-red-50 flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <p className="font-semibold text-[15px] text-gray-900">Sign out?</p>
            <p className="text-[13px] text-gray-500 mt-0.5">
              You will be redirected to the login page.
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-3 rounded-xl border border-gray-200 text-[13px] font-semibold text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-[13px] font-semibold text-white transition-colors cursor-pointer"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

// Chat list width (desktop): draggable, at most 30% of the window.
const LIST_DEFAULT_WIDTH = 370;
const LIST_MIN_WIDTH = 260;
const LIST_MAX_FRACTION = 0.3;
const LIST_WIDTH_KEY = "inbox.listWidth";

// The tabs. Which chat belongs where is decided on the server (the API's
// utils/chatPlaces.js), the same for everyone and for the Supervision page.
// Agents answer the chats given to them and only see who is in Waiting;
// supervisors give those out. Admins never own chats, so they have no "My chats".
type Tab = { value: ConversationView; label: string; hint: string };
const WAITING: Tab = { value: "waiting", label: "Waiting", hint: "Patients who need a person and have nobody. You can still write to them freely" };
// Supervisors and admins deal with everyone nobody is there for, so their
// Waiting has the After 24h ones too.
const WAITING_ALL: Tab = { ...WAITING, hint: "Patients who need a person and have nobody, the ones after 24 hours too" };
const AFTER_24H: Tab = { value: "after_24h", label: "After 24h", hint: "Nobody answered them within 24 hours: only a template can be sent" };
const MINE: Tab = { value: "mine", label: "My chats", hint: "Your patients, until you resolve their chats" };
const BROWSING: Tab = { value: "browsing", label: "Browsing", hint: "People only tapping buttons: you can offer them something" };
const FOLLOW_UPS: Tab = { value: "follow_ups", label: "Follow-ups", hint: "Chats with a date to get back to them" };
const ALL: Tab = { value: "all", label: "All", hint: "Every chat on this line, resolved ones too" };
const AGENT_TABS = [MINE, WAITING, AFTER_24H, BROWSING, FOLLOW_UPS, ALL];
const SUPERVISOR_TABS = [WAITING_ALL, AFTER_24H, MINE, BROWSING, FOLLOW_UPS, ALL];
const ADMIN_TABS = [WAITING_ALL, AFTER_24H, ALL, BROWSING, FOLLOW_UPS];

// Each tab's number, and how loud it is: patients waiting for this person, and
// follow-ups due, are work to do now; the others are only counted.
const QUIET = "text-gray-500";
function tabCount(view: ConversationView, counts: ConversationCounts | null, supervises: boolean): { n: number; tone: string; title: string } {
  const n = { waiting: counts?.waiting, after_24h: counts?.after_24h, mine: counts?.mine_needs_reply, browsing: counts?.browsing, follow_ups: counts?.follow_ups_due, all: counts?.all }[view] ?? 0;
  const s = n === 1 ? "" : "s";
  if (view === "waiting") return { n, tone: supervises ? "bg-amber-100 text-amber-700" : QUIET, title: `${n} patient${s} waiting for an agent` };
  if (view === "after_24h") return { n, tone: supervises ? "bg-red-100 text-red-700" : QUIET, title: `${n} patient${s} nobody answered within 24 hours` };
  if (view === "mine") return { n, tone: "bg-brand-200 text-brand-fg", title: `${n} of your chats need${n === 1 ? "s" : ""} a reply` };
  if (view === "follow_ups") return { n, tone: "bg-red-500 text-white", title: `${n} follow-up${s} due now` };
  return { n, tone: QUIET, title: view === "all" ? `${n} chat${s} on this line` : `${n} browsing` };
}

const NO_FILTERS: ChatFilters = {};

/**
 * The numbers on the tabs. Refetched (coalesced to one request per burst)
 * on any event that can move a conversation between views.
 */
function useConversationCounts(): ConversationCounts | null {
  const [counts, setCounts] = useState<ConversationCounts | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      apiGetConversationCounts()
        .then((res) => { if (!cancelled) setCounts(res.data); })
        .catch(() => {});
    };
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(load, 400);
    };
    load();
    const socket = getSocket();
    const events = [
      "conversation.updated", "conversation.created", "conversation.assigned", "conversation.status_changed", "conversation.outcome",
      "follow_up.due", "connect",
    ];
    events.forEach((e) => socket.on(e, schedule));
    // A follow-up falling due, or an agent going offline with patients waiting,
    // has no event of its own on this line: keep the numbers honest with a
    // slow poll.
    const poll = setInterval(schedule, 60_000);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      clearInterval(poll);
      events.forEach((e) => socket.off(e, schedule));
    };
  }, []);

  return counts;
}

function emptyText(view: ConversationView, searching: boolean, filtered: boolean): string {
  if (searching) return "No chat matches that name or number";
  if (filtered) return "No chat matches these filters";
  if (view === "waiting") return "Nobody is waiting for a reply";
  if (view === "after_24h") return "Nobody was left without an answer for 24 hours";
  if (view === "mine") return "No chats of yours are open. The patients given to you show here.";
  if (view === "browsing") return "Nobody is browsing right now";
  if (view === "follow_ups") return "No follow-ups. Set one with the Follow up button at the top of a chat.";
  return "No conversations found";
}

export default function ChatsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { ready: userReady, can, me } = useCurrentUser();
  const supervises = can("team:supervise");
  // Agents start with their own chats, supervisors with whoever is waiting.
  const [picked, setView] = useState<ConversationView | null>(null);
  const view: ConversationView = picked ?? (supervises ? "waiting" : "mine");
  const [filters, setFilters] = useState<Record<FilterPlace, ChatFilters>>({ waiting: NO_FILTERS, after_24h: NO_FILTERS, browsing: NO_FILTERS });
  const [search, setSearch] = useState("");
  // My chats: the ones ticked to resolve.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [resolving, setResolving] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const activeId = pathname.startsWith("/chats/") ? pathname.split("/chats/")[1] : null;
  const searching = search.trim() !== "";
  const filterPlace = !searching && (view === "waiting" || view === "after_24h" || view === "browsing") ? view : null;
  const viewFilters = filterPlace ? filters[filterPlace] : NO_FILTERS;
  const { conversations: listed, openChat, openChatMissing, loading, loadingMore, hasMore, loadMore, refresh, markRead } =
    useConversations({ view, filters: viewFilters, search, openId: activeId });
  const counts = useConversationCounts();
  const filterOptions = useChatFilterOptions(filterPlace, apiGetChatFilterOptions);
  // Drives the rows' waiting timers and overdue follow-ups.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // A patient whose 24 hours run out while an agent's Waiting is on screen leaves it.
  const conversations = view === "waiting" && !searching && !supervises ? listed.filter((c) => !isWindowClosed(c.lastCustomerMessageAt, now)) : listed;
  const canUseInbox = can("conversation:write");
  // The "+" beside Inbox: add a contact and open their chat (like WhatsApp Web's new chat).
  const canAddContact = can("contact:write");
  const [newChatOpen, setNewChatOpen] = useState(false);
  // /chats is the app's default landing (the site root, and proxy.ts after
  // login both point here), so a role without an inbox is sent on to the first
  // screen it can use rather than stranded on "access denied".
  useEffect(() => {
    if (userReady && !canUseInbox) router.replace(homePathFor(me));
  }, [userReady, canUseInbox, me, router]);

  // Memoised: this object was previously rebuilt inline on every render, so every
  // consumer of the context re-rendered with it.
  const conversationsCtx = useMemo(
    () => ({ openChat, openChatMissing, markRead }),
    [openChat, openChatMissing, markRead],
  );

  function openTab(next: ConversationView) {
    setView(next);
    setSearch("");
    setTicked(new Set());
  }

  // My chats: the patient is waiting for my reply, then those who are quiet.
  const myChats = view === "mine" && !searching;
  const needsReply = (c: Conversation) => !!(c as InboxConversation).awaitingReplySince;
  const groups = myChats
    ? [
        { title: "Needs reply", total: counts?.mine_needs_reply ?? 0, chats: conversations.filter(needsReply) },
        { title: "Patient quiet", total: counts ? counts.mine - counts.mine_needs_reply : 0, chats: conversations.filter((c) => !needsReply(c)) },
      ].filter((g) => g.chats.length > 0)
    : [{ title: null, total: 0, chats: conversations }];
  const toResolve = myChats ? conversations.filter((c) => ticked.has(getId(c))) : [];

  const tick = (chats: Conversation[], on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      for (const c of chats) if (on) next.add(getId(c)); else next.delete(getId(c));
      return next;
    });

  async function resolveTicked() {
    setResolving(true);
    try {
      const { data } = await apiResolveConversations(
        toResolve.map((c) => ({ id: Number(getId(c)), lastCustomerMessageAt: c.lastCustomerMessageAt ?? null })),
      );
      const done = data.resolved.length;
      const kept = data.wroteAgain.length;
      if (done) toast.success(`${done} chat${done === 1 ? "" : "s"} resolved. A chat reopens if the patient writes again.`);
      if (kept) toast.info(`${kept} patient${kept === 1 ? "" : "s"} just wrote again, so ${kept === 1 ? "that chat stays" : "those chats stay"} open.`);
      if (data.notYours.length) toast.info(`${data.notYours.length} chat${data.notYours.length === 1 ? " is" : "s are"} a colleague's now, so left as is.`);
      setTicked(new Set());
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't resolve the chats");
    } finally {
      setResolving(false);
    }
  }

  async function handleLogout() {
    document.cookie = "logged_in=; path=/; max-age=0";
    localStorage.removeItem("user");
    // Was a hand-rolled duplicate of apiLogout(). Kept in one place so
    // NEXT_PUBLIC_API_URL appears only in lib/api.ts.
    try {
      await apiLogout();
    } catch {}
    disconnectSocket();
    router.push("/login");
  }

  // ── Resizable chat list ────────────────────────────────────────────────
  // Width is applied straight to the element (no re-render while dragging),
  // kept within [min, 30% of the window], and remembered in this browser.
  // Below the md breakpoint the list is full-width and not resizable.
  const asideRef = useRef<HTMLElement>(null);
  const clampWidth = useCallback((w: number) => {
    const max = Math.round(window.innerWidth * LIST_MAX_FRACTION);
    return Math.max(Math.min(LIST_MIN_WIDTH, max), Math.min(w, max));
  }, []);
  const applyWidth = useCallback((w: number | null) => {
    const el = asideRef.current;
    if (!el) return;
    if (w === null || window.innerWidth < 768) {
      el.style.width = "";
      return;
    }
    el.style.width = `${clampWidth(w)}px`;
  }, [clampWidth]);
  const storedWidth = useCallback(() => {
    try {
      const v = Number(localStorage.getItem(LIST_WIDTH_KEY));
      return Number.isFinite(v) && v > 0 ? v : LIST_DEFAULT_WIDTH;
    } catch {
      return LIST_DEFAULT_WIDTH;
    }
  }, []);
  useLayoutEffect(() => {
    applyWidth(storedWidth());
    const onResize = () => applyWidth(storedWidth());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [applyWidth, storedWidth, userReady, canUseInbox]);
  const startResize = useCallback((e: React.PointerEvent) => {
    const el = asideRef.current;
    if (!el) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = el.getBoundingClientRect().width;
    let current = startW;
    const move = (ev: PointerEvent) => {
      current = clampWidth(startW + ev.clientX - startX);
      el.style.width = `${current}px`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      try { localStorage.setItem(LIST_WIDTH_KEY, String(Math.round(current))); } catch {}
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }, [clampWidth]);
  const resetWidth = useCallback(() => {
    try { localStorage.removeItem(LIST_WIDTH_KEY); } catch {}
    applyWidth(LIST_DEFAULT_WIDTH);
  }, [applyWidth]);

  const tabs = me?.role === "ADMIN" ? ADMIN_TABS : supervises ? SUPERVISOR_TABS : AGENT_TABS;
  // Shown over Browsing: the patients this person has to see to first.
  const urgent = supervises
    ? { tab: WAITING, n: counts?.waiting ?? 0, text: "waiting" }
    : { tab: MINE, n: counts?.mine_needs_reply ?? 0, text: "waiting for your reply" };

  // On mobile: show sidebar when no conversation is open, show main otherwise
  const sidebarVisible = !activeId;

  // The inbox is for replying, so it needs conversation:write — MARKETING can
  // read conversations for context elsewhere but has no inbox. The sidebar
  // already hides the link; this covers a bookmark or pasted URL, which would
  // otherwise show an inbox where every action fails.
  if (!userReady || !canUseInbox) return <PageSpinner />;

  return (
    <>
      <LogoutDrawer
        open={showLogoutModal}
        onConfirm={handleLogout}
        onCancel={() => setShowLogoutModal(false)}
      />

      <ConversationsContext.Provider value={conversationsCtx}>
      <div className="flex flex-1 min-h-0 font-[family-name:var(--font-geist-sans)]">
        {/* Sidebar */}
        <aside
          ref={asideRef}
          className={`
            relative flex flex-col border-r border-gray-100 bg-white
            w-full md:w-[370px] md:shrink-0
            ${sidebarVisible ? "flex" : "hidden md:flex"}
          `}
        >
          {/* Drag to resize (desktop). Double-click resets. */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize chat list"
            title="Drag to resize · double-click to reset"
            onPointerDown={startResize}
            onDoubleClick={resetWidth}
            className="hidden md:block absolute top-0 -right-1 z-20 h-full w-2 cursor-col-resize group"
          >
            <div className="mx-auto h-full w-px bg-transparent group-hover:bg-brand/40 group-active:bg-brand/60 transition-colors" />
          </div>
          {/* Header */}
          <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
            <Image
              src="/Brand.png"
              alt="Everlast Wellness"
              width={32}
              height={32}
              className="shrink-0 [filter:brightness(0)_saturate(100%)_invert(33%)_sepia(50%)_saturate(600%)_hue-rotate(110deg)_brightness(90%)] dark:[filter:brightness(0)_saturate(100%)_invert(75%)_sepia(30%)_saturate(400%)_hue-rotate(90deg)]"
            />
            <span className="font-bold text-[16px] text-gray-900">Inbox</span>
            {canAddContact && (
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                title="New chat"
                aria-label="New chat"
                className="ml-auto w-9 h-9 rounded-full bg-brand hover:bg-[#2f5840] text-white flex items-center justify-center shadow-sm cursor-pointer shrink-0 transition-colors"
              >
                <MessageSquarePlus className="w-4.5 h-4.5" />
              </button>
            )}
          </div>
          {newChatOpen && <NewChatDialog onClose={() => setNewChatOpen(false)} />}

          {/* Search */}
          <div className="px-4 pb-3">
            <div className="flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2.5">
              <svg className="w-3.5 h-3.5 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search every chat by name or number..."
                className="flex-1 text-[13px] text-gray-600 placeholder:text-gray-400 outline-none bg-transparent"
              />
            </div>
          </div>

          {/* Views (server-side) */}
          {/* A grid, as in Supervision: every tab and its number shows, however narrow the list. */}
          <div
            role="tablist"
            aria-label="Inbox view"
            className="grid gap-1 px-3 pb-2.5 mb-3 border-b border-gray-100"
            style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${96}px, 1fr))` }}
          >
            {tabs.map((v) => {
              const active = view === v.value && !searching;
              const { n, tone, title } = tabCount(v.value, counts, supervises);
              return (
                <button
                  key={v.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={v.hint}
                  onClick={() => openTab(v.value)}
                  className={`min-w-0 flex items-center justify-between gap-1 rounded-lg px-1.5 py-1.5 text-[12.5px] transition-colors cursor-pointer ${
                    active ? "bg-brand-100 text-brand-fg font-semibold" : "text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <span className="truncate">{v.label}</span>
                  {n > 0 && (
                    <span title={title} className={`shrink-0 h-[18px] rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums ${tone === QUIET ? "" : "min-w-[18px] px-1"} ${tone}`}>
                      {n.toLocaleString("en-US")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {filterPlace && (
            <div className="px-4 pb-3">
              <ChatFilterBar
                place={filterPlace}
                filters={viewFilters}
                options={filterOptions}
                onChange={(next) => setFilters((f) => ({ ...f, [filterPlace]: next }))}
              />
            </div>
          )}

          {/* Agents can't open these: said once, above the list. */}
          {(view === "waiting" || view === "after_24h") && !searching && !supervises && (
            <p className="mx-4 mb-3 flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2 text-[12px] leading-snug text-gray-500">
              <Lock className="w-3.5 h-3.5 mt-px shrink-0" />
              {view === "waiting" ? "You can see who is waiting." : "A supervisor takes care of these: only a template can be sent."} A chat opens for the agent it is given to, in their My chats.
            </p>
          )}

          {/* Offering something to people browsing never hides who is waiting. */}
          {view === "browsing" && !searching && urgent.n > 0 && (
            <button
              type="button"
              onClick={() => openTab(urgent.tab.value)}
              className="mx-4 mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-[13px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              {urgent.n} {urgent.n === 1 ? "patient" : "patients"} {urgent.text}
              <span className="ml-auto shrink-0 font-normal text-amber-700">Back to {urgent.tab.label}</span>
            </button>
          )}

          {/* Conversations */}
          <div
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 150) loadMore();
            }}
            className="flex-1 overflow-y-auto [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-brand/25 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-brand/50"
          >
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex gap-3 px-4 py-3 border-b border-gray-100 animate-pulse">
                  <div className="w-11 h-11 rounded-full bg-gray-200 shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 bg-gray-200 rounded w-3/4" />
                    <div className="h-2.5 bg-gray-100 rounded w-full" />
                    <div className="h-2.5 bg-gray-100 rounded w-1/2" />
                  </div>
                </div>
              ))
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-8 py-12 text-center text-[13px] text-gray-500">
                <p>{emptyText(searching ? "all" : view, searching, Object.keys(viewFilters).length > 0)}</p>
                {filterPlace && Object.keys(viewFilters).length > 0 ? (
                  <button type="button" onClick={() => setFilters((f) => ({ ...f, [filterPlace]: NO_FILTERS }))} className="font-semibold text-brand-fg hover:underline cursor-pointer">
                    Clear the filters
                  </button>
                ) : view === "waiting" && !searching && !!counts?.browsing ? (
                  <button type="button" onClick={() => openTab("browsing")} className="font-semibold text-brand-fg hover:underline cursor-pointer">
                    {counts.browsing} {counts.browsing === 1 ? "person is" : "people are"} browsing
                  </button>
                ) : null}
              </div>
            ) : (
              groups.map((g) => {
                const allTicked = g.chats.every((c) => ticked.has(getId(c)));
                return (
                  <section key={g.title ?? "all"} aria-label={g.title ?? undefined}>
                    {g.title && (
                      <label className="sticky top-0 z-10 flex items-center gap-2.5 border-b border-gray-100 bg-gray-50 px-4 py-2 text-[12px] font-semibold text-gray-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allTicked}
                          onChange={(e) => tick(g.chats, e.target.checked)}
                          aria-label={`Select every chat in ${g.title}`}
                          className="w-4 h-4 accent-brand cursor-pointer"
                        />
                        {g.title}
                        <span className="font-normal text-gray-400 tabular-nums">{Math.max(g.total, g.chats.length)}</span>
                      </label>
                    )}
                    {g.chats.map((c) => {
                      const cid = getId(c);
                      return (
                        <ChatRow
                          key={cid}
                          chat={c}
                          view={searching ? "all" : view}
                          isOpen={cid === activeId}
                          meId={me?.id}
                          now={now}
                          selected={ticked.has(cid)}
                          onSelect={myChats ? (on) => tick([c], on) : undefined}
                        />
                      );
                    })}
                  </section>
                );
              })
            )}
            {loadingMore && (
              <div className="flex items-center justify-center py-3 text-[12px] text-gray-400">
                Loading more…
              </div>
            )}
            {!loading && !loadingMore && !hasMore && conversations.length > 0 && (
              <div className="flex items-center justify-center py-3 text-[11px] text-gray-300">
                No more conversations
              </div>
            )}
          </div>

          {/* My chats: resolve the ticked ones together */}
          {toResolve.length > 0 && (
            <div className="flex items-center gap-2 border-t border-gray-200 bg-white px-4 py-3">
              <button
                type="button"
                onClick={resolveTicked}
                disabled={resolving}
                className="flex-1 inline-flex items-center justify-center gap-2 h-10 rounded-xl bg-brand hover:bg-[#2f5840] text-[13px] font-semibold text-white disabled:opacity-60 cursor-pointer transition-colors"
              >
                {resolving ? <Spinner size="xs" label="Resolving" /> : <CheckCircle2 className="w-4 h-4" />}
                Resolve {toResolve.length} {toResolve.length === 1 ? "chat" : "chats"}
              </button>
              <button type="button" onClick={() => setTicked(new Set())} className="h-10 px-3 rounded-xl text-[13px] font-medium text-gray-600 hover:bg-gray-50 cursor-pointer">
                Cancel
              </button>
            </div>
          )}

        </aside>

        {/* Main content */}
        <main
          className={`
            flex-1 flex flex-col overflow-hidden
            ${activeId ? "flex" : "hidden md:flex"}
          `}
        >
          {children}
        </main>
      </div>
      </ConversationsContext.Provider>
    </>
  );
}
