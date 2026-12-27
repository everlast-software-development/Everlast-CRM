"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { apiChangeConversationStatus } from "@/lib/api";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { useToast } from "@/components/ui/toast";

// Resolve a chat (the matter is closed: it leaves Mine / Unassigned / Waiting,
// the patient's wait stops and it no longer has an owner) or reopen it. A
// patient writing again reopens it by itself (modules/webhooks). Allowed for the chat's owner, anyone on an
// unowned chat, and supervisors — the server checks the same
// (assertMayChangeChat).
export function ResolveButton({ conversationId, status, owner }: {
  conversationId: string;
  status: "OPEN" | "PENDING" | "RESOLVED";
  owner: { id: number } | null;
}) {
  const { can, me } = useCurrentUser();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!can("conversation:write")) return null;
  const allowed = !owner || owner.id === me?.id || can("team:supervise");
  const resolved = status === "RESOLVED";

  const change = async () => {
    setBusy(true);
    try {
      await apiChangeConversationStatus(conversationId, resolved ? "OPEN" : "RESOLVED");
      toast.success(resolved ? "Chat reopened" : "Chat resolved and unassigned. It reopens if the patient writes again.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't change the chat");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={change}
      disabled={busy || !allowed}
      title={
        !allowed
          ? "Only the chat's owner or a supervisor can resolve it"
          : resolved
            ? "Open this chat again"
            : "The matter is closed: the chat leaves the work lists, stops waiting and is unassigned. If the patient writes again, it reopens for the next available agent."
      }
      className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold rounded-full px-3 py-1.5 border whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        resolved ? "text-gray-600 bg-white border-gray-200 hover:bg-gray-50" : "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
      }`}
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : resolved ? <RotateCcw className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
      {resolved ? "Reopen" : "Resolve"}
    </button>
  );
}
