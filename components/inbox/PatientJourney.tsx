"use client";

import { Fragment, useEffect, useState } from "react";
import { ChevronDown, Headset, Megaphone, MessageCircle, MousePointerClick, Route } from "lucide-react";
import { apiGetJourney } from "@/lib/api";
import { fmtElapsed, personName } from "@/lib/chatOutcome";
import type { JourneyStep, PatientJourney } from "@/types";

// What the patient did before they needed a person: the campaign that reached
// them, each button they tapped, what they answered, and when they asked for an
// agent (the API's utils/patientJourney.js). Shown at the top of a chat and on
// the Supervision page.

const STEP: Record<JourneyStep["kind"], { icon: typeof Megaphone; label: string; dot: string }> = {
  campaign: { icon: Megaphone, label: "Received", dot: "bg-gray-100 text-gray-500" },
  tap: { icon: MousePointerClick, label: "Tapped", dot: "bg-brand-100 text-brand-fg" },
  answer: { icon: MessageCircle, label: "Answered", dot: "bg-brand-100 text-brand-fg" },
  reply: { icon: MessageCircle, label: "Replied", dot: "bg-brand-100 text-brand-fg" },
  asked: { icon: Headset, label: "Asked for an agent", dot: "bg-violet-100 text-violet-700" },
};

// The clock is written the way the message bubbles write it, so a tap here can
// be matched to the same tap in the chat.
function when(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return time;
  const year = d.getFullYear() !== now.getFullYear() ? ({ year: "numeric" } as const) : {};
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...year })}, ${time}`;
}

const msBetween = (from: string, to: string | number) => new Date(to).getTime() - new Date(from).getTime();

/** Every step with its time, then who answered (or that nobody has yet). */
export function JourneySteps({ journey, now }: { journey: PatientJourney; now: number }) {
  const [showEarlier, setShowEarlier] = useState(false);
  const { earlier, answered, askedAt, stillWaiting } = journey;
  const steps = showEarlier ? [...earlier, ...journey.steps] : journey.steps;
  return (
    <div>
      {earlier.length > 0 && (
        <button type="button" onClick={() => setShowEarlier((v) => !v)} className="mb-2 text-[12px] font-semibold text-brand-fg hover:underline cursor-pointer">
          {showEarlier ? "Hide earlier visits" : `Show earlier visits (${earlier.length} ${earlier.length === 1 ? "step" : "steps"})`}
        </button>
      )}
      <ol>
        {steps.map((s, i) => {
          const { icon: Icon, label, dot } = STEP[s.kind];
          return (
            <li key={`${s.at}-${i}`} className="relative flex items-start gap-2.5 pb-2 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden className="absolute left-[10px] top-5 bottom-0 w-px bg-gray-200" />}
              <span className={`relative w-[21px] h-[21px] rounded-full flex items-center justify-center shrink-0 ${dot}`}><Icon className="w-3 h-3" /></span>
              <p className="min-w-0 flex-1 text-[12.5px] leading-[21px] text-gray-500 break-words">
                {label}
                {s.text && s.kind !== "asked" && <> <span className="font-semibold text-gray-800" dir="auto">{s.text}</span></>}
              </p>
              <time dateTime={s.at} className="shrink-0 text-[11.5px] leading-[21px] text-gray-400 tabular-nums">{when(s.at)}</time>
            </li>
          );
        })}
      </ol>
      {askedAt && (answered || stillWaiting) && (
        <p className={`mt-2 text-[12.5px] font-semibold ${answered ? "text-brand-fg" : "text-amber-700"}`}>
          {answered
            ? `${personName(answered.by)} answered after ${fmtElapsed(msBetween(askedAt, answered.at))}`
            : `Nobody has answered yet · ${fmtElapsed(msBetween(askedAt, now))}`}
        </p>
      )}
    </div>
  );
}

/**
 * The bar at the top of a chat. Open while they wait for the agent they asked
 * for; otherwise one line that opens on a click.
 * @param version  changes when the patient taps, asks or is answered: read again
 */
export function JourneyBar({ conversationId, version, now }: { conversationId: string; version: string; now: number }) {
  const [journey, setJourney] = useState<PatientJourney | null>(null);
  const [choice, setChoice] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    // Several live events can land together (the tap, the flow's answer).
    const t = setTimeout(() => {
      apiGetJourney(conversationId)
        .then((r) => { if (alive) setJourney(r.data); })
        .catch(() => {});
    }, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [conversationId, version]);

  if (!journey) return null;
  const open = choice ?? journey.stillWaiting;
  const looked = journey.steps.filter((s) => s.kind !== "campaign" && s.kind !== "asked" && s.text);
  const title = journey.stillWaiting ? "Asked for an agent" : "What they looked at";

  return (
    <section aria-label="Patient journey" className={`relative z-20 shrink-0 border-b ${journey.stillWaiting ? "bg-violet-50 border-violet-200" : "bg-white border-gray-100"}`}>
      <button
        type="button"
        onClick={() => setChoice(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-5 py-2 text-left text-[12.5px] cursor-pointer"
      >
        {journey.stillWaiting ? <Headset className="w-4 h-4 text-violet-700 shrink-0" /> : <Route className="w-4 h-4 text-gray-400 shrink-0" />}
        <span className={`shrink-0 font-semibold ${journey.stillWaiting ? "text-violet-900" : "text-gray-700"}`}>
          {title}
          {journey.stillWaiting && journey.askedAt && <span className="font-normal"> {fmtElapsed(msBetween(journey.askedAt, now))} ago</span>}
        </span>
        {/* Always first → last from left to right: as one text, Arabic steps
            swapped places around an arrow that kept pointing right. */}
        <span className="min-w-0 flex-1 truncate text-gray-500" dir="ltr">
          {journey.stillWaiting && journey.interest
            ? <>Interested in <bdi>{journey.interest}</bdi></>
            : !open && looked.map((s, i) => (
              <Fragment key={`${s.at}-${i}`}>
                {i > 0 && <span className="mx-1.5 text-gray-400">→</span>}
                <bdi>{s.text}</bdi>
              </Fragment>
            ))}
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="max-h-[min(17rem,38vh)] overflow-y-auto px-5 pb-3">
          <div className="max-w-lg"><JourneySteps journey={journey} now={now} /></div>
        </div>
      )}
    </section>
  );
}
