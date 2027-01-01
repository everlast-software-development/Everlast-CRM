"use client";

// Alerts this person, whichever line they're viewing, when:
//   - a patient asks for a person ("Connect me" / an Assign step in a flow) —
//     "flow.handoff": to the agent whose chat it is, or to supervisors and
//     admins while there is nobody to answer;
//   - a chat was given to them — "chat.assigned_to_you": automatically
//     (Settings → Assigning chats) or by a colleague;
//   - a follow-up a chat was set to has fallen due — "follow_up.due", to the
//     agent responsible for it.
// The server sends each one to the right people only, on every line they use:
// nothing here filters. Shown as:
//   - a card in the bottom-right corner that goes away by itself (HIDE_MS). The
//     patient is still in Waiting, or the agent's My chats; time with the CRM in
//     a background tab or the mouse on the cards doesn't count,
//   - a short chime,
//   - a desktop notification when allowed, for when the CRM is in a background tab.
// Opening one switches to its line first when needed.
//
// A patient asking for a person is kept by the server until someone answers
// them, so the card shows again on the next login or reload. Opening the chat removes the card for that person only; a reply, or
// resolving the chat, removes it for everyone.

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellRing, CalendarClock, MessageCircle, X } from "lucide-react";
import { apiGetHandoffAlerts, getActiveNumber } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { useActiveNumber } from "@/components/WhatsAppNumberProvider";
import { fmtWhen } from "@/lib/chatOutcome";
import type { AssignedToYouEvent, FollowUpDueEvent, HandoffAlert } from "@/types";

type Handoff = HandoffAlert;

// Cards on screen at once; the rest are counted underneath. Inside a chat, one,
// placed above the message box, so it doesn't cover Send.
const MAX_CARDS = 3;
const MAX_CARDS_IN_CHAT = 1;
// How long the cards stay, counted from the last change to them.
const HIDE_MS = 10 * 1000;
// How often answered patients' cards are cleared and missed ones picked up.
const SYNC_MS = 60 * 1000;

// One request for a person. Asking again later is a new one.
const requestKey = (h: Handoff) => `${h.conversationId}:${h.at}`;

// The requests this person has already opened, kept across reloads and logins.
const openedStorageKey = (userId: number) => `handoff-opened:${userId}`;
function readOpened(userId: number): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(openedStorageKey(userId)) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}
function saveOpened(userId: number, key: string) {
  try {
    const keys = readOpened(userId).filter((k) => k !== key);
    localStorage.setItem(openedStorageKey(userId), JSON.stringify([...keys, key].slice(-200)));
  } catch {
    // Storage unavailable: the card comes back after a reload.
  }
}

/** Whose chat it is, for the alert. */
function ownerLabel(h: Handoff, meId: number | undefined): string {
  if (!h.agentId) return "In Waiting, no agent yet";
  if (meId && h.agentId === meId) return "Assigned to you";
  return `Assigned to ${h.agentUsername || "a teammate"}`;
}

/** The alert's headline. */
function handoffTitle(h: Handoff): string {
  return `${who(h)} wants to talk to an agent`;
}

type Alert =
  | { kind: "handoff"; key: string; at: string; h: Handoff; receivedAt: number }
  | { kind: "follow_up"; key: string; at: string; f: FollowUpDueEvent }
  | { kind: "assigned"; key: string; at: string; c: AssignedToYouEvent };

/** "New chat for you · Aisha", or "5 chats for you" when a supervisor gave several. */
const assignedTitle = (c: AssignedToYouEvent) => (c.count > 1 ? `${c.count} chats for you` : `New chat for you · ${who(c)}`);
/** Why it came to them. */
function assignedWhy(c: AssignedToYouEvent): string {
  if (c.by) return c.count > 1 ? `${c.by} gave you these chats` : `${c.by} gave you this chat`;
  if (c.reason === "waiting") return "This patient was in Waiting";
  if (c.reason === "their agent is offline") return "Their agent is offline";
  if (c.reason === "the first agent didn't answer") return "They have been waiting for an answer";
  return "This patient is waiting for your reply";
}

function chime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1000);
  } catch {
    // Audio is a nicety; some browsers block it until the page is clicked.
  }
}

const who = (h: { customerName: string | null; customerPhone: string }) => h.customerName || `+${h.customerPhone}`;
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function HandoffNotifier() {
  const router = useRouter();
  const pathname = usePathname();
  const { me } = useCurrentUser();
  const { activeNumberId, numbers, switchNumber } = useActiveNumber();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported",
  );

  const lineLabel = useCallback(
    (id: number) => numbers.find((n) => n.id === id)?.label ?? `Line #${id}`,
    [numbers],
  );
  // Only worth naming the line when there is more than one.
  const multiLine = numbers.length > 1;

  // Requests already announced, and those closed with X or gone by themselves (until a reload).
  const announced = useRef(new Set<string>());
  const closed = useRef(new Set<string>());
  // Chats just announced as given to them: their request card needs no second chime.
  const given = useRef(new Set<number>());
  const meId = me?.id;

  const dismiss = useCallback((key: string) => {
    setAlerts((list) => list.filter((a) => a.key !== key));
  }, []);

  const push = useCallback((a: Alert) => {
    setAlerts((list) => [a, ...list.filter((x) => x.key !== a.key)]);
  }, []);

  // The cards go away by themselves, all together: one by one, a morning's worth
  // would take minutes. Not while someone is reading them, or isn't there to.
  const [hovered, setHovered] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  useEffect(() => {
    const onChange = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  useEffect(() => {
    if (alerts.length === 0 || hovered || !pageVisible) return;
    const t = setTimeout(() => {
      // So the next sync doesn't bring the same request back.
      for (const a of alerts) if (a.kind === "handoff") closed.current.add(requestKey(a.h));
      setAlerts([]);
    }, HIDE_MS);
    return () => clearTimeout(t);
  }, [alerts, hovered, pageVisible]);

  // Switches to the alert's line first when it isn't the one on screen.
  const goTo = useCallback((numberId: number, path: string) => {
    const go = () => router.push(path);
    if (String(numberId) !== activeNumberId) {
      switchNumber(numberId);
      // A switch guard (unsaved work elsewhere) may have vetoed it.
      if (getActiveNumber() !== String(numberId)) return;
      setTimeout(go, 450); // after the switch has re-scoped the app
    } else {
      go();
    }
  }, [activeNumberId, router, switchNumber]);

  // The card goes once the chat is really open (the effect below), so a line
  // switch that was refused doesn't lose it.
  const openHandoff = useCallback((h: Handoff) => {
    goTo(h.whatsappNumberId, `/chats/${h.conversationId}`);
  }, [goTo]);

  const closeHandoff = useCallback((h: Handoff) => {
    closed.current.add(requestKey(h));
    dismiss(`handoff-${h.conversationId}`);
  }, [dismiss]);

  // Their chat is on screen, however it was opened: this person has seen it.
  const openChatId = pathname?.match(/^\/chats\/(\d+)/)?.[1];
  const onScreen = alerts.find((a) =>
    (a.kind === "handoff" && String(a.h.conversationId) === openChatId)
    || (a.kind === "assigned" && a.c.count === 1 && String(a.c.conversationId) === openChatId));
  useEffect(() => {
    if (!meId || !onScreen) return;
    if (onScreen.kind === "handoff") saveOpened(meId, requestKey(onScreen.h));
    const { key } = onScreen;
    const t = setTimeout(() => dismiss(key), 0);
    return () => clearTimeout(t);
  }, [meId, onScreen, dismiss]);

  // Match the cards to who is still waiting: on login or reload, whenever the
  // connection comes back, and every minute.
  useEffect(() => {
    if (!meId) return;
    let stopped = false;
    const sync = async () => {
      const startedAt = Date.now();
      let waiting: Handoff[];
      try {
        waiting = (await apiGetHandoffAlerts()).data;
      } catch {
        return; // keep what's shown; the next round tries again
      }
      if (stopped) return;
      const opened = new Set(readOpened(meId));
      const mine = waiting.filter((h) => !opened.has(requestKey(h)) && !closed.current.has(requestKey(h)));
      const byChat = new Map(waiting.map((h) => [h.conversationId, h]));
      setAlerts((list) => {
        const mineIds = new Set(mine.map((h) => h.conversationId));
        const kept = list.flatMap((a): Alert[] => {
          // The request card lasts until someone answers, so it takes over.
          if (a.kind === "assigned" && a.c.count === 1 && mineIds.has(a.c.conversationId)) return [];
          if (a.kind !== "handoff" || a.receivedAt >= startedAt) return [a];
          const h = byChat.get(a.h.conversationId);
          return h ? [{ ...a, at: h.at, h }] : []; // answered or resolved
        });
        const shown = new Set(kept.flatMap((a) => (a.kind === "handoff" ? [a.h.conversationId] : [])));
        const missed = mine
          .filter((h) => !shown.has(h.conversationId))
          .map((h): Alert => ({ kind: "handoff", key: `handoff-${h.conversationId}`, at: h.at, h, receivedAt: startedAt }));
        return missed.length ? [...kept, ...missed].sort((a, b) => b.at.localeCompare(a.at)) : kept;
      });
      const fresh = mine.filter((h) => !announced.current.has(requestKey(h)));
      fresh.forEach((h) => announced.current.add(requestKey(h)));
      if (fresh.some((h) => !given.current.has(h.conversationId))) chime(); // once, however many are waiting
    };
    const socket = getSocket();
    sync();
    const timer = setInterval(sync, SYNC_MS);
    socket.on("connect", sync);
    return () => {
      stopped = true;
      clearInterval(timer);
      socket.off("connect", sync);
    };
  }, [meId]);

  const openFollowUp = useCallback((f: FollowUpDueEvent) => {
    dismiss(`follow-up-${f.conversationId}`);
    goTo(f.whatsappNumberId, `/chats/${f.conversationId}`);
  }, [dismiss, goTo]);

  const openAssigned = useCallback((c: AssignedToYouEvent) => {
    dismiss(`assigned-${c.conversationId}`);
    goTo(c.whatsappNumberId, `/chats/${c.conversationId}`); // of several, the one waiting longest
  }, [dismiss, goTo]);

  useEffect(() => {
    const socket = getSocket();
    const canNotify = () => typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted";

    const onHandoff = (h: Handoff) => {
      push({ kind: "handoff", key: `handoff-${h.conversationId}`, at: h.at, h, receivedAt: Date.now() });
      announced.current.add(requestKey(h));
      chime();
      if (canNotify()) {
        const n = new Notification(handoffTitle(h), {
          body: [
            h.flowName === "AI assistant" ? h.interest || "The AI handed this customer to the team" : h.interest ? `Interested in: ${h.interest}` : `From the "${h.flowName}" flow`,
            ownerLabel(h, me?.id),
          ].join(" · "),
          tag: `handoff-${h.conversationId}`,
        });
        n.onclick = () => { window.focus(); openHandoff(h); n.close(); };
      }
    };

    // Already addressed to the right person by the server — no filtering here.
    const onFollowUp = (f: FollowUpDueEvent) => {
      push({ kind: "follow_up", key: `follow-up-${f.conversationId}`, at: new Date().toISOString(), f });
      chime();
      if (canNotify()) {
        const n = new Notification(`Follow up now · ${who(f)}`, {
          body: [`Was due ${fmtWhen(f.followUpAt)}`, multiLine ? lineLabel(f.whatsappNumberId) : null].filter(Boolean).join(" · "),
          tag: `follow-up-${f.conversationId}`,
        });
        n.onclick = () => { window.focus(); openFollowUp(f); n.close(); };
      }
    };

    const onAssigned = (c: AssignedToYouEvent) => {
      if (c.count === 1) given.current.add(c.conversationId);
      // Their request card is already up: it now says "Assigned to you", rather
      // than a second card for the same patient.
      setAlerts((list) => c.count === 1 && list.some((a) => a.key === `handoff-${c.conversationId}`)
        ? list.map((a) => (a.kind === "handoff" && a.h.conversationId === c.conversationId ? { ...a, h: { ...a.h, agentId: me?.id ?? null, agentUsername: me?.username ?? null } } : a))
        : [{ kind: "assigned", key: `assigned-${c.conversationId}`, at: c.at, c }, ...list.filter((a) => a.key !== `assigned-${c.conversationId}`)]);
      chime();
      if (canNotify()) {
        const n = new Notification(assignedTitle(c), {
          body: [assignedWhy(c), multiLine ? lineLabel(c.whatsappNumberId) : null].filter(Boolean).join(" · "),
          tag: `assigned-${c.conversationId}`,
        });
        n.onclick = () => { window.focus(); openAssigned(c); n.close(); };
      }
    };

    // Someone else has it now, or nobody: it is no longer "for you". A request
    // for a person stays up for supervisors until an agent has it.
    const onMoved = (p: { conversationId: number; agentId: number | null }) => {
      if (p.agentId === me?.id) return;
      given.current.delete(p.conversationId);
      const gone = (a: Alert) =>
        (a.kind === "assigned" && a.c.count === 1 && a.c.conversationId === p.conversationId)
        || (a.kind === "handoff" && p.agentId !== null && a.h.conversationId === p.conversationId);
      setAlerts((list) => (list.some(gone) ? list.filter((a) => !gone(a)) : list));
    };

    socket.on("flow.handoff", onHandoff);
    socket.on("follow_up.due", onFollowUp);
    socket.on("chat.assigned_to_you", onAssigned);
    socket.on("conversation.assigned", onMoved);
    return () => {
      socket.off("flow.handoff", onHandoff);
      socket.off("follow_up.due", onFollowUp);
      socket.off("chat.assigned_to_you", onAssigned);
      socket.off("conversation.assigned", onMoved);
    };
  }, [me, push, openHandoff, openFollowUp, openAssigned, lineLabel, multiLine]);

  const maxCards = openChatId ? MAX_CARDS_IN_CHAT : MAX_CARDS;

  const enableDesktop = permission === "default" && (
    <button
      type="button"
      onClick={() => Notification.requestPermission().then(setPermission)}
      className="text-[12px] font-medium text-gray-500 hover:text-gray-800 px-2"
    >
      Enable desktop alerts
    </button>
  );

  // Stays in the page when empty, so the mouse leaving it is always noticed.
  return (
    <div
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      className={`fixed ${openChatId ? "bottom-32" : "bottom-4"} right-4 z-[9998] w-[340px] max-w-[calc(100vw-2rem)] space-y-2`}
    >
      {alerts.slice(0, maxCards).map((a) => {
        if (a.kind === "handoff") {
          const h = a.h;
          const otherLine = multiLine && String(h.whatsappNumberId) !== activeNumberId;
          return (
            <div key={a.key} className="bg-white rounded-2xl shadow-xl border border-amber-200 overflow-hidden animate-in slide-in-from-bottom-2">
              <div className="flex items-start gap-3 p-4">
                <span className="w-9 h-9 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                  <BellRing className="w-4.5 h-4.5" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-bold text-gray-900 leading-snug">{handoffTitle(h)}</p>
                  {h.interest && (h.flowName === "AI assistant" ? (
                    <p className="text-[12px] text-gray-800 mt-1 bg-gray-50 rounded-lg px-2 py-1" dir="auto">{h.interest}</p>
                  ) : (
                    <p className="text-[12px] text-gray-600 mt-0.5">Interested in: <span className="font-semibold">{h.interest}</span></p>
                  ))}
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {ownerLabel(h, me?.id)} ·{" "}
                    {h.flowName} · {fmtTime(h.at)}
                    {otherLine && <span className="font-semibold text-amber-700"> · {lineLabel(h.whatsappNumberId)}</span>}
                  </p>
                </div>
                <button type="button" onClick={() => closeHandoff(h)} title="Hide until the page reloads" className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-600 shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2 px-4 pb-3">
                <button
                  type="button"
                  onClick={() => openHandoff(h)}
                  className="flex-1 text-[13px] font-semibold text-white bg-brand hover:opacity-90 rounded-xl py-2"
                >
                  {otherLine ? "Switch line & open chat" : "Open chat"}
                </button>
                {enableDesktop}
              </div>
            </div>
          );
        }

        if (a.kind === "assigned") {
          const c = a.c;
          const otherLine = multiLine && String(c.whatsappNumberId) !== activeNumberId;
          return (
            <div key={a.key} className="bg-white rounded-2xl shadow-xl border border-brand/30 overflow-hidden animate-in slide-in-from-bottom-2">
              <div className="flex items-start gap-3 p-4">
                <span className="w-9 h-9 rounded-full bg-brand-100 text-brand-fg flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4.5 h-4.5" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-bold text-gray-900 leading-snug break-words">{assignedTitle(c)}</p>
                  <p className="text-[12px] text-gray-600 mt-0.5">{assignedWhy(c)}</p>
                  {c.note && <p className="text-[12px] text-gray-800 mt-1 bg-gray-50 rounded-lg px-2 py-1" dir="auto">{c.note}</p>}
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {fmtTime(c.at)}
                    {multiLine && <span className={otherLine ? "font-semibold text-amber-700" : undefined}> · {lineLabel(c.whatsappNumberId)}</span>}
                  </p>
                </div>
                <button type="button" onClick={() => dismiss(a.key)} title="Dismiss" className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-600 shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2 px-4 pb-3">
                <button type="button" onClick={() => openAssigned(c)} className="flex-1 text-[13px] font-semibold text-white bg-brand hover:opacity-90 rounded-xl py-2">
                  {otherLine ? "Switch line & open chat" : c.count > 1 ? "Open the first chat" : "Open chat"}
                </button>
                {enableDesktop}
              </div>
            </div>
          );
        }

        const f = a.f;
        const otherLine = multiLine && String(f.whatsappNumberId) !== activeNumberId;
        return (
          <div key={a.key} className="bg-white rounded-2xl shadow-xl border border-red-200 overflow-hidden animate-in slide-in-from-bottom-2">
            <div className="flex items-start gap-3 p-4">
              <span className="w-9 h-9 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <CalendarClock className="w-4.5 h-4.5" />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-bold text-gray-900 leading-snug">
                  Follow up now · <span className="break-words">{who(f)}</span>
                </p>
                <p className="text-[12px] text-red-600 font-medium mt-0.5">Was due {fmtWhen(f.followUpAt)}</p>
                {multiLine && (
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    <span className={otherLine ? "font-semibold text-amber-700" : undefined}>{lineLabel(f.whatsappNumberId)}</span>
                  </p>
                )}
              </div>
              <button type="button" onClick={() => dismiss(a.key)} title="Dismiss" className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:bg-gray-100 hover:text-gray-600 shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 px-4 pb-3">
              <button type="button" onClick={() => openFollowUp(f)} className="flex-1 text-[13px] font-semibold text-white bg-brand hover:opacity-90 rounded-xl py-2">
                {otherLine ? "Switch line & open chat" : "Open chat"}
              </button>
              {enableDesktop}
            </div>
          </div>
        );
      })}
      {alerts.length > maxCards && (
        <p className="bg-white rounded-xl shadow-xl border border-gray-200 px-4 py-2 text-[12px] font-medium text-gray-600 text-center">
          +{alerts.length - maxCards} more waiting
        </p>
      )}
    </div>
  );
}
