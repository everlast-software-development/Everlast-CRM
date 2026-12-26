"use client";

// Alerts the team, whichever line they're viewing, when:
//   - a flow hands a customer to a person ("Connect me" / an Assign step) —
//     "flow.handoff";
//   - a follow-up a chat was set to has fallen due — "follow_up.due", sent only
//     to the agent responsible for it (every tab, any line);
//   - a chat was given to this agent automatically — "chat.assigned_to_you"
//     (Settings → Assigning chats; the API's utils/autoAssign.js), only to them.
// The first goes to every connected user who can reply on that number, on
// EVERY line they may use — nothing here filters by the active line. Shown as:
//   - an alert card that stays until dismissed (a waiting customer shouldn't
//     vanish after five seconds like a toast),
//   - a short chime,
//   - a desktop notification when allowed, for when the CRM is in a background tab.
// Opening one switches to its line first when needed.
//
// A patient asking for a person is kept by the server until someone answers
// them, so whoever logs in later gets the card too (and it returns after a
// reload). Opening the chat removes the card for that person only; a reply, or
// resolving the chat, removes it for everyone.

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellRing, CalendarClock, MessageCircle, X } from "lucide-react";
import { apiGetHandoffAlerts, getActiveNumber } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { useActiveNumber } from "@/components/WhatsAppNumberProvider";
import { fmtWhen } from "@/lib/chatOutcome";
import type { FollowUpDueEvent, HandoffAlert } from "@/types";

type Handoff = HandoffAlert;

// Cards on screen at once; the rest are counted underneath. Inside a chat, one,
// placed above the message box: the cards last, so they mustn't cover Send.
const MAX_CARDS = 3;
const MAX_CARDS_IN_CHAT = 1;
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
  if (!h.agentId) return "Waiting in Unassigned";
  if (meId && h.agentId === meId) return "Assigned to you";
  return `Assigned to ${h.agentUsername || "a teammate"}`;
}

/** The alert's headline. */
function handoffTitle(h: Handoff): string {
  return `${who(h)} wants to talk to an agent`;
}

// A chat the app gave this agent (a new patient, or one waiting in Unassigned).
interface AssignedToYou {
  conversationId: number;
  whatsappNumberId: number;
  customerName: string | null;
  customerPhone: string;
  reason: string;
  // Why it came to them, e.g. the AI's hand-over summary.
  note?: string | null;
  at: string;
}

type Alert =
  | { kind: "handoff"; key: string; at: string; h: Handoff; receivedAt: number }
  | { kind: "follow_up"; key: string; at: string; f: FollowUpDueEvent }
  | { kind: "assigned"; key: string; at: string; c: AssignedToYou };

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

  // Requests already announced, and those closed with X (until a reload).
  const announced = useRef(new Set<string>());
  const closed = useRef(new Set<string>());
  const meId = me?.id;

  const dismiss = useCallback((key: string) => {
    setAlerts((list) => list.filter((a) => a.key !== key));
  }, []);

  const push = useCallback((a: Alert) => {
    setAlerts((list) => [a, ...list.filter((x) => x.key !== a.key)]);
  }, []);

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
  const onScreen = alerts.find((a) => a.kind === "handoff" && String(a.h.conversationId) === openChatId);
  useEffect(() => {
    if (!meId || onScreen?.kind !== "handoff") return;
    const { h, key } = onScreen;
    saveOpened(meId, requestKey(h));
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
      // A colleague's chat isn't raised again for everyone who logs in.
      const mine = waiting.filter((h) =>
        (!h.agentId || h.agentId === meId) && !opened.has(requestKey(h)) && !closed.current.has(requestKey(h)));
      const byChat = new Map(waiting.map((h) => [h.conversationId, h]));
      setAlerts((list) => {
        const mineIds = new Set(mine.map((h) => h.conversationId));
        const kept = list.flatMap((a): Alert[] => {
          // The request card lasts until someone answers, so it takes over.
          if (a.kind === "assigned" && mineIds.has(a.c.conversationId)) return [];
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
      if (fresh.length) chime(); // once, however many are waiting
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

  const openAssigned = useCallback((c: AssignedToYou) => {
    dismiss(`assigned-${c.conversationId}`);
    goTo(c.whatsappNumberId, `/chats/${c.conversationId}`);
  }, [dismiss, goTo]);

  useEffect(() => {
    const socket = getSocket();
    const canNotify = () => typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted";

    const onHandoff = (h: Handoff) => {
      // Everyone who can reply on the line hears it, even when the chat
      // already has an owner — the card says whose it is.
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

    // Already addressed to this agent by the server.
    const onAssigned = (c: AssignedToYou) => {
      // Their request card is already up: it now says "Assigned to you", rather
      // than a second card for the same patient.
      setAlerts((list) => list.some((a) => a.key === `handoff-${c.conversationId}`)
        ? list.map((a) => (a.kind === "handoff" && a.h.conversationId === c.conversationId ? { ...a, h: { ...a.h, agentId: me?.id ?? null, agentUsername: me?.username ?? null } } : a))
        : [{ kind: "assigned", key: `assigned-${c.conversationId}`, at: c.at, c }, ...list.filter((a) => a.key !== `assigned-${c.conversationId}`)]);
      chime();
      if (canNotify()) {
        const n = new Notification(`New chat for you · ${who(c)}`, {
          body: [c.reason === "waiting in Unassigned" ? "Was waiting in Unassigned" : "A patient is waiting for your reply", multiLine ? lineLabel(c.whatsappNumberId) : null].filter(Boolean).join(" · "),
          tag: `assigned-${c.conversationId}`,
        });
        n.onclick = () => { window.focus(); openAssigned(c); n.close(); };
      }
    };

    socket.on("flow.handoff", onHandoff);
    socket.on("follow_up.due", onFollowUp);
    socket.on("chat.assigned_to_you", onAssigned);
    return () => {
      socket.off("flow.handoff", onHandoff);
      socket.off("follow_up.due", onFollowUp);
      socket.off("chat.assigned_to_you", onAssigned);
    };
  }, [me, push, openHandoff, openFollowUp, openAssigned, lineLabel, multiLine]);

  if (alerts.length === 0) return null;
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

  return (
    <div className={`fixed ${openChatId ? "bottom-32" : "bottom-4"} right-4 z-[9998] w-[340px] max-w-[calc(100vw-2rem)] space-y-2`}>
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
                    {ownerLabel(h, me?.id)} · 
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
                  <p className="text-[13px] font-bold text-gray-900 leading-snug">
                    New chat for you · <span className="break-words">{who(c)}</span>
                  </p>
                  <p className="text-[12px] text-gray-600 mt-0.5">
                    {c.reason === "AI hand-over"
                      ? "The AI handed this patient to the team. It's yours now."
                      : c.reason === "waiting in Unassigned" ? "Was waiting in Unassigned. It's yours now." : "A patient is waiting for your reply. It's yours now."}
                  </p>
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
                  {otherLine ? "Switch line & open chat" : "Open chat"}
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
