"use client";

import { useCallback, useEffect, useState } from "react";
import { Shuffle } from "lucide-react";
import { apiGetSettings, apiSaveChatAssigning } from "@/lib/api";
import type { ChatAssigningSetting } from "@/types";
import { useToast } from "@/components/ui/toast";
import { PageSpinner } from "@/components/ui/spinner";
import { LoadError, SectionCard, Toggle, errorMessage } from "@/components/settings/shared";

const MAX_MINUTES = 240;

// Who gets a patient who needs a person. On: the app gives each one to an
// online agent (the API's utils/autoAssign.js). Off: they stay in Waiting until
// a supervisor gives them to someone. Saved the moment it's changed.
export function ChatAssigningPanel() {
  const toast = useToast();
  const [saved, setSaved] = useState<ChatAssigningSetting | null>(null);
  const [minutes, setMinutes] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const show = (value: ChatAssigningSetting) => {
    setSaved(value);
    setMinutes(value.replyWithinMinutes);
  };
  const load = useCallback(() => {
    return apiGetSettings()
      .then((res) => {
        show(res.data.chatAssigning);
        setLoadError(null);
      })
      .catch((err) => setLoadError(errorMessage(err, "Couldn't load the setting.")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(next: ChatAssigningSetting, message: string) {
    setSaving(true);
    try {
      show((await apiSaveChatAssigning(next)).data);
      toast.success(message);
    } catch (err) {
      setMinutes(saved?.replyWithinMinutes ?? 0);
      toast.error(errorMessage(err, "Couldn't save the setting."));
    } finally {
      setSaving(false);
    }
  }

  if (loadError) return <div className="px-6 py-6"><LoadError message={loadError} onRetry={load} /></div>;
  if (!saved) return <PageSpinner label="Loading" />;
  const { enabled } = saved;

  function saveMinutes() {
    if (!saved || minutes === saved.replyWithinMinutes) return;
    save(
      { ...saved, replyWithinMinutes: minutes },
      minutes > 0 ? `Unanswered chats go to another agent after ${minutes} minutes` : "Chats stay with the agent they were given to",
    );
  }

  return (
    <div className="px-6 py-6 max-w-2xl">
      <SectionCard title="Assigning chats" description="Who gets a patient who needs a person.">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[13px] font-semibold text-gray-700">Give patients to agents automatically</p>
              <p className="text-[12px] text-gray-400 mt-0.5">
                {enabled
                  ? "On: each patient goes to one online agent. Supervisors can still assign any chat by hand."
                  : "Off: patients stay in Waiting until a supervisor assigns them in Supervision."}
              </p>
            </div>
            <Toggle
              checked={enabled}
              onChange={(on) => save({ ...saved, enabled: on }, on ? "Patients are given to agents automatically" : "Supervisors assign every patient by hand")}
              disabled={saving}
              label="Give patients to agents automatically"
            />
          </div>

          <div className={`flex items-start justify-between gap-4 ${enabled ? "" : "opacity-60"}`}>
            <div>
              <p className="text-[13px] font-semibold text-gray-700">Time to answer</p>
              <p className="text-[12px] text-gray-400 mt-0.5">
                {minutes > 0
                  ? `If the agent hasn't answered after ${minutes} minutes, the chat goes to another agent who is online. Chats a supervisor assigned stay.`
                  : "0: a chat stays with the agent it was given to, answered or not."}
              </p>
            </div>
            <label className="flex items-center gap-2 shrink-0 text-[13px] text-gray-600">
              <input
                type="number"
                min={0}
                max={MAX_MINUTES}
                value={minutes}
                disabled={saving || !enabled}
                onChange={(e) => setMinutes(Math.max(0, Math.min(MAX_MINUTES, Math.round(Number(e.target.value) || 0))))}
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
              <li>A patient goes to the <b>online agent with the fewest patients waiting on them</b>. When agents are level, they take turns.</li>
              <li>Agents on a break or offline get nothing. Supervisors and admins are never given chats automatically.</li>
              <li>With nobody online, patients stay in Waiting. When agents come online they get one each, the longest wait first, then the next as they answer.</li>
              <li>An agent who goes offline for 5 minutes with patients waiting: those patients go to another online agent.</li>
              <li>Patients who last wrote more than 24 hours ago aren&apos;t given out. They stay in the supervisors&apos; Waiting, marked Window closed: send a template or call them.</li>
            </ul>
          </div>

          <p className="text-[12px] text-gray-400">
            Agents see who is in Waiting and for how long. They can&apos;t open those chats until one is given to them.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
