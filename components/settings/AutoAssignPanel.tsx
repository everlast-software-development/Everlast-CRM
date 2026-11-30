"use client";

import { useCallback, useEffect, useState } from "react";
import { Shuffle } from "lucide-react";
import { apiGetSettings, apiSaveAutoAssign } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { PageSpinner } from "@/components/ui/spinner";
import { LoadError, SectionCard, Toggle, errorMessage } from "@/components/settings/shared";

// Who gets a new chat. On: the app gives it to one online agent straight away
// (the API's utils/autoAssign.js), so agents don't race for patients. Off: the
// first person to reply takes it. Saved the moment it's switched.
export function AutoAssignPanel() {
  const toast = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  // Minutes an agent has to answer an automatically given chat (0 = no limit).
  const [minutes, setMinutes] = useState(15);
  const [savedMinutes, setSavedMinutes] = useState(15);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    return apiGetSettings()
      .then((res) => {
        setEnabled(res.data.autoAssign?.enabled !== false);
        const m = res.data.autoAssign?.replyWithinMinutes ?? 15;
        setMinutes(m);
        setSavedMinutes(m);
        setLoadError(null);
      })
      .catch((err) => setLoadError(errorMessage(err, "Couldn't load the setting.")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function change(next: boolean) {
    const before = enabled;
    setEnabled(next);
    setSaving(true);
    try {
      const res = await apiSaveAutoAssign({ enabled: next });
      setEnabled(res.data.enabled);
      toast.success(next ? "New chats are given out automatically" : "The first person to reply takes a chat");
    } catch (err) {
      setEnabled(before);
      toast.error(errorMessage(err, "Couldn't save the setting."));
    } finally {
      setSaving(false);
    }
  }

  async function saveMinutes() {
    if (minutes === savedMinutes) return;
    setSaving(true);
    try {
      const res = await apiSaveAutoAssign({ enabled: enabled !== false, replyWithinMinutes: minutes });
      const m = res.data.replyWithinMinutes ?? minutes;
      setMinutes(m);
      setSavedMinutes(m);
      toast.success(m > 0 ? `Unanswered chats go to the next agent after ${m} minutes` : "Automatically given chats stay with the agent");
    } catch (err) {
      setMinutes(savedMinutes);
      toast.error(errorMessage(err, "Couldn't save the setting."));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) return <div className="px-6 py-6"><LoadError message={loadError} onRetry={load} /></div>;
  if (enabled === null) return <PageSpinner label="Loading" />;

  return (
    <div className="px-6 py-6 max-w-2xl">
      <SectionCard
        title="Assigning chats"
        description="Who answers a patient nobody is talking to yet."
      >
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold text-gray-700">Give new chats out automatically</p>
              <p className="text-[12px] text-gray-400 mt-0.5">
                {enabled
                  ? "On: each new chat goes to one agent, so two people never answer the same patient."
                  : "Off: the first person to reply takes the chat."}
              </p>
            </div>
            <Toggle checked={enabled} onChange={change} disabled={saving} label="Give new chats out automatically" />
          </div>

          <div className={`flex items-start justify-between gap-4 ${enabled ? "" : "opacity-60"}`}>
            <div>
              <p className="text-[13px] font-semibold text-gray-700">Time to answer</p>
              <p className="text-[12px] text-gray-400 mt-0.5">
                {minutes > 0
                  ? `If the patient is still waiting ${minutes} minutes after a chat was given out, it goes back to Unassigned and on to the next online agent. Chats taken or given by hand stay.`
                  : "0: a chat given out stays with that agent, answered or not."}
              </p>
            </div>
            <label className="flex items-center gap-2 shrink-0 text-[13px] text-gray-600">
              <input
                type="number"
                min={0}
                max={240}
                value={minutes}
                disabled={saving || !enabled}
                onChange={(e) => setMinutes(Math.max(0, Math.min(240, Math.round(Number(e.target.value) || 0))))}
                onBlur={saveMinutes}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                aria-label="Minutes to answer"
                className="w-16 border border-gray-200 rounded-lg px-2 py-1.5 text-[13px]"
              />
              min
            </label>
          </div>

          <div className={`flex items-start gap-3 bg-brand-100 rounded-xl px-4 py-3 ${enabled ? "" : "opacity-60"}`}>
            <Shuffle className="w-4 h-4 text-brand-fg shrink-0 mt-0.5" />
            <ul className="text-[12px] text-gray-600 space-y-1">
              <li>
                When a patient writes and nobody owns the chat, it goes to the <b>online agent with the fewest open chats</b>. When
                agents are level, they take turns.
              </li>
              <li>The agent gets an alert with a chime. Only agents are given chats; supervisors and admins aren&apos;t.</li>
              <li>While a flow is talking to the patient, the chat waits. When the flow hands them over, it goes to one agent.</li>
              <li>
                With nobody online (overnight, for example), chats wait in Unassigned. When agents come online they&apos;re shared
                out, one per agent each minute, oldest first.
              </li>
              <li>A chat someone gives back goes to another agent, not straight back to them. Supervisors can still move any chat.</li>
            </ul>
          </div>

          <p className="text-[12px] text-gray-400">
            Either way, two people can&apos;t both send to an unowned chat by accident: whoever sends first takes it, and the other is
            asked before their message goes out.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
