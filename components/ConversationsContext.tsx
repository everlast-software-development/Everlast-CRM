"use client";

import { createContext, useContext } from "react";
import type { Conversation } from "@/types";

interface ConversationsContextValue {
  // The chat on screen, kept live by the same events as the list — whether or
  // not it belongs to the tab that's open. Null while it loads.
  openChat: Conversation | null;
  // The server says it isn't on this line (or doesn't exist).
  openChatMissing: boolean;
  markRead: (id: string) => void;
}

export const ConversationsContext = createContext<ConversationsContextValue>({
  openChat: null,
  openChatMissing: false,
  markRead: () => {},
});

export function useConversationsContext(): ConversationsContextValue {
  return useContext(ConversationsContext);
}
