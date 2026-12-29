"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Hourglass, Lock } from "lucide-react";
import { fmtElapsed, personName, waitTone, waitingReason, type InboxConversation } from "@/lib/chatOutcome";

/**
 * What an agent sees when they open a chat that is in Waiting, from a link or
 * Contacts: who is waiting and for how long. It turns into the chat itself the
 * moment it is given to them.
 */
export function WaitingChat({ chat }: { chat: InboxConversation }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const waitingMs = chat.awaitingReplySince ? now - new Date(chat.awaitingReplySince).getTime() : null;
  const reason = waitingReason(chat);
  const owner = chat.assignedAgent;

  return (
    <div className="relative flex-1 flex flex-col items-center justify-center bg-canvas px-6 text-center">
      <Link
        href="/chats"
        aria-label="Back to the inbox"
        className="md:hidden absolute left-3 top-3 w-9 h-9 flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100"
      >
        <ArrowLeft className="w-4 h-4" />
      </Link>
      <span className="w-12 h-12 rounded-2xl bg-white border border-gray-100 flex items-center justify-center text-gray-400">
        <Lock className="w-5 h-5" />
      </span>
      <h2 className="bidi-line mt-4 max-w-full truncate text-[16px] font-bold text-gray-900">{chat.customer?.name || chat.customer?.phone || "This patient"}</h2>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-[12px] font-semibold">
        {waitingMs !== null && (
          <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 tabular-nums ${waitTone(waitingMs)}`}>
            <Hourglass className="w-3.5 h-3.5" /> waiting {fmtElapsed(waitingMs)}
          </span>
        )}
        {reason && <span className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-gray-600">{reason}</span>}
        {owner && <span className="rounded-md border border-gray-200 bg-white px-2 py-0.5 text-gray-600">{personName(owner)} is offline</span>}
      </div>
      <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-gray-500">
        This patient is waiting for an agent. The chat opens for the agent it is given to. If that is you, you get an alert and the chat is in My chats.
      </p>
    </div>
  );
}
