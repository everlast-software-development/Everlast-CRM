"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { ApiError, apiGetConversation, apiGetConversations, apiMarkRead } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import type { ChatFilters, Conversation, ConversationView } from "@/types";
import type { InboxConversation } from "@/lib/chatOutcome";

const PAGE_SIZE = 50;
// A live refresh re-reads everything already scrolled into view, in the API's
// largest pages, up to this many of them.
const REFRESH_PAGE_SIZE = 100;
const MAX_REFRESH_PAGES = 3;

const idOf = (c: Conversation) => String(c.id ?? c._id);
const at = (iso: string | null | undefined, missing: number) => (iso ? new Date(iso).getTime() : missing);

// The server's order for each tab (modules/conversations), applied again here
// so a row patched by a live event stays where the server will put it. Read
// state never moves a row: opening a chat must not make it jump.
const newest = (a: InboxConversation, b: InboxConversation) => at(b.lastMessageAt, 0) - at(a.lastMessageAt, 0);
const longestWait = (a: InboxConversation, b: InboxConversation) => {
  const [x, y] = [at(a.awaitingReplySince, Infinity), at(b.awaitingReplySince, Infinity)];
  return x === y ? 0 : x - y;
};
const newestFromPatient = (a: InboxConversation, b: InboxConversation) => at(b.lastCustomerMessageAt, 0) - at(a.lastCustomerMessageAt, 0);
const ORDER: Record<ConversationView, (a: InboxConversation, b: InboxConversation) => number> = {
  // Whoever wrote last first.
  waiting: newestFromPatient,
  after_24h: newestFromPatient,
  // Those the patient is waiting in first, then the quiet ones.
  mine: (a, b) => longestWait(a, b) || newest(a, b),
  browsing: (a, b) => at(b.browsingAt, 0) - at(a.browsingAt, 0),
  // A to-do list: soonest first, no date last.
  follow_ups: (a, b) => {
    const [x, y] = [at(a.followUpAt, Infinity), at(b.followUpAt, Infinity)];
    return x === y ? 0 : x - y;
  },
  all: newest,
};
const sortFor = (view: ConversationView, list: Conversation[]) => [...list].sort(ORDER[view]);

interface UseConversationsReturn {
  /** The chats on this tab. */
  conversations: Conversation[];
  /** The chat on screen, on whatever tab it is. */
  openChat: Conversation | null;
  openChatMissing: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  loadMore: () => void;
  error: string | null;
  refresh: () => Promise<void>;
  markRead: (id: string) => void;
}

/**
 * The inbox's list, and the chat on screen.
 *
 * @param view     the tab, filtered on the SERVER, so a match on page 3 still appears
 * @param filters  the filters inside Waiting / Browsing (memoise it)
 * @param search   looks through every chat, whatever the tab
 * @param openId   the chat on screen. It's read on its own when the tab doesn't
 *                 hold it: opened from Contacts or an alert, or moved to another
 *                 tab by the reply just sent.
 */
export function useConversations({ view, filters, search, openId }: {
  view: ConversationView;
  filters: ChatFilters;
  search: string;
  openId: string | null;
}): UseConversationsReturn {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The chat on screen when the list doesn't hold it.
  const [other, setOther] = useState<Conversation | null>(null);
  const [missingId, setMissingId] = useState<string | null>(null);

  // What the list shows now. An answer to an older question is dropped.
  const term = search.trim();
  const query = useMemo(
    () => (term ? { view: "all" as const, filters: {}, search: term } : { view, filters, search: "" }),
    [term, view, filters],
  );
  const queryRef = useRef(query);
  const openIdRef = useRef(openId);
  const rowsRef = useRef<Conversation[]>([]);
  const pageRef = useRef(1);
  const hasMoreRef = useRef(false);
  const loadingMoreRef = useRef(false);
  useEffect(() => { rowsRef.current = conversations; }, [conversations]);

  const show = useCallback((rows: Conversation[], pagesLoaded: number, more: boolean) => {
    setConversations(sortFor(queryRef.current.view, rows));
    pageRef.current = pagesLoaded;
    hasMoreRef.current = more;
    setHasMore(more);
  }, []);

  // The chat on screen, when the tab doesn't hold it.
  const readOpenChat = useCallback(async (rows: Conversation[]) => {
    const id = openIdRef.current;
    if (!id || rows.some((c) => idOf(c) === id)) return;
    try {
      const res = await apiGetConversation(id);
      if (openIdRef.current !== id) return;
      setOther(res.data);
      setMissingId(null);
    } catch (err) {
      if (openIdRef.current === id && err instanceof ApiError && err.status === 404) setMissingId(id);
    }
  }, []);

  useEffect(() => {
    openIdRef.current = openId;
    if (!openId) return;
    // Already in the list: keep a copy, for when it moves to another tab.
    const row = rowsRef.current.find((c) => idOf(c) === openId);
    const t = setTimeout(() => (row ? setOther(row) : void readOpenChat([])), 0);
    return () => clearTimeout(t);
  }, [openId, readOpenChat]);

  // A new tab, filter or search: start from its first page.
  useEffect(() => {
    queryRef.current = query;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiGetConversations(1, PAGE_SIZE, undefined, query.search || undefined, query.view, query.filters);
        if (queryRef.current !== query) return;
        show(res.data, 1, res.data.length >= PAGE_SIZE);
      } catch (err) {
        if (queryRef.current !== query) return;
        setError(err instanceof Error ? err.message : "Failed to load conversations");
      }
      if (queryRef.current === query) setLoading(false);
    }, query.search ? 300 : 0);
    return () => clearTimeout(t);
  }, [query, show]);

  // Something changed somewhere: quietly re-read what's shown, so a chat that
  // moved to another tab leaves this one. A burst of events makes one more
  // request, not one each.
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const refresh = useCallback((): Promise<void> => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const once = async () => {
      const asked = queryRef.current;
      const loaded = pageRef.current;
      const size = loaded === 1 ? PAGE_SIZE : REFRESH_PAGE_SIZE;
      const pages = loaded === 1 ? 1 : Math.min(MAX_REFRESH_PAGES, Math.ceil((loaded * PAGE_SIZE) / REFRESH_PAGE_SIZE));
      try {
        const results = await Promise.all(
          Array.from({ length: pages }, (_, i) => apiGetConversations(i + 1, size, undefined, asked.search || undefined, asked.view, asked.filters)),
        );
        // Another tab was opened, or more was scrolled in, meanwhile.
        if (queryRef.current !== asked || pageRef.current !== loaded) return;
        const seen = new Set<string>();
        const rows = results.flatMap((r) => r.data).filter((c) => !seen.has(idOf(c)) && seen.add(idOf(c)));
        show(rows, (pages * size) / PAGE_SIZE, results[pages - 1].data.length >= size);
        await readOpenChat(rows);
      } catch {
        // keep whatever's currently shown
      }
    };
    running.current = (async () => {
      do {
        again.current = false;
        await once();
      } while (again.current);
      running.current = null;
    })();
    return running.current;
  }, [show, readOpenChat]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    const asked = queryRef.current;
    const nextPage = pageRef.current + 1;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await apiGetConversations(nextPage, PAGE_SIZE, undefined, asked.search || undefined, asked.view, asked.filters);
      if (queryRef.current === asked) {
        const known = new Set(rowsRef.current.map(idOf));
        show([...rowsRef.current, ...res.data.filter((c) => !known.has(idOf(c)))], nextPage, res.data.length >= PAGE_SIZE);
      }
    } catch {
      // silently keep what we have
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [show]);

  useEffect(() => {
    const socket = getSocket();
    const patch = (id: string | number, change: Partial<InboxConversation>) => {
      const apply = (c: Conversation): Conversation => (idOf(c) === String(id) ? { ...c, ...change } : c);
      setConversations((prev) => prev.map(apply));
      setOther((prev) => prev && apply(prev));
    };

    // Shown at once, then the refresh moves the chat to its tab.
    const onAssigned = (p: { conversationId: string | number; agentId: number | null; agentUsername: string | null }) => {
      patch(p.conversationId, {
        assignedAgentId: p.agentId ?? null,
        assignedAgent: p.agentId != null ? { id: p.agentId, name: null, username: p.agentUsername ?? "" } : null,
      });
      refresh();
    };
    const onStatus = (p: { conversationId: string | number; status: Conversation["status"] }) => {
      // Resolving also ends the wait, so reopening it doesn't bring an old timer back.
      patch(p.conversationId, { status: p.status, ...(p.status === "RESOLVED" ? { awaitingReplySince: null } : {}) });
      refresh();
    };
    // A follow-up set or cancelled (by staff, or by the server when the patient
    // writes again). The refresh brings its date, which the event doesn't carry.
    const onOutcome = (p: { conversationId: string | number; outcome: InboxConversation["outcome"] }) => {
      patch(p.conversationId, { outcome: p.outcome });
      refresh();
    };

    // `connect` fires on the initial connect AND every reconnect. Socket.IO
    // doesn't replay events broadcast while a client was disconnected (e.g.
    // during a backend restart), so refreshing on every (re)connect closes
    // that gap.
    const events = ["conversation.updated", "conversation.created", "connect"];
    events.forEach((e) => socket.on(e, refresh));
    socket.on("conversation.assigned", onAssigned);
    socket.on("conversation.status_changed", onStatus);
    socket.on("conversation.outcome", onOutcome);
    // An agent going offline moves their waiting patients to Waiting, with no
    // event on the chat itself.
    const poll = setInterval(refresh, 60_000);
    return () => {
      clearInterval(poll);
      events.forEach((e) => socket.off(e, refresh));
      socket.off("conversation.assigned", onAssigned);
      socket.off("conversation.status_changed", onStatus);
      socket.off("conversation.outcome", onOutcome);
    };
  }, [refresh]);

  const markRead = useCallback((id: string) => {
    // Zeroed here right away; the row stays exactly where it is.
    const read = (c: Conversation): Conversation => (idOf(c) === id ? { ...c, unreadCount: 0 } : c);
    setConversations((prev) => prev.map(read));
    setOther((prev) => prev && read(prev));
    apiMarkRead(id).catch(() => {});
  }, []);

  const openChat = openId
    ? conversations.find((c) => idOf(c) === openId) ?? (other && idOf(other) === openId ? other : null)
    : null;
  // Remembered while it's in the list, for the moment it moves to another tab.
  const inList = openChat && openChat !== other ? openChat : null;
  useEffect(() => {
    if (!inList) return;
    const t = setTimeout(() => setOther(inList), 0);
    return () => clearTimeout(t);
  }, [inList]);

  return {
    conversations,
    openChat,
    openChatMissing: !openChat && !!openId && missingId === openId,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    error,
    refresh,
    markRead,
  };
}
