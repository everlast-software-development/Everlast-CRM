"use client";

import { useEffect, useState } from "react";
import { CalendarRange } from "lucide-react";
import { apiGetCampaignActivity } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { Spinner } from "@/components/ui/spinner";
import type { CampaignActivity } from "@/types";

export type CampaignPeriodValue = { from: string; to: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const OFFSET_MS = 4 * 60 * 60 * 1000; // Dubai, no daylight saving

/** An instant → its Dubai day, "2026-12-21". */
export function dubaiDay(t: string | number | Date): string {
  return new Date(new Date(t).getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const dayName = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** From the campaign's first day until today. */
export function wholeCampaign(startIso: string): CampaignPeriodValue {
  return { from: dubaiDay(startIso), to: dubaiDay(Date.now()) };
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="bg-gray-50 rounded-xl px-3.5 py-2.5">
      <p className="text-[11px] font-medium text-gray-400">{label}</p>
      <p className="text-[20px] font-bold text-gray-800 tabular-nums leading-tight">{value.toLocaleString()}</p>
      {sub && <p className="text-[10.5px] text-gray-400">{sub}</p>}
    </div>
  );
}

/**
 * Follow a campaign over a period of days (Dubai time): who replied, who
 * tapped a button, who was handed to the team — in total and day by day.
 * The same period narrows the replies list and the Excel export.
 */
export function CampaignPeriod({
  campaignId,
  startIso,
  value,
  onChange,
}: {
  campaignId: number;
  startIso: string;
  value: CampaignPeriodValue;
  onChange: (v: CampaignPeriodValue) => void;
}) {
  const [data, setData] = useState<{ key: string; activity: CampaignActivity | null; error: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const key = `${value.from}|${value.to}`;

  const start = dubaiDay(startIso);
  // The server says what today is once loaded (a page left open past midnight).
  const [openedOn] = useState(() => dubaiDay(Date.now()));
  const today = data?.activity?.today ?? openedOn;
  const presets: { label: string; v: CampaignPeriodValue }[] = [
    { label: "Whole campaign", v: { from: start, to: today } },
    { label: "Today", v: { from: today, to: today } },
    { label: "Yesterday", v: { from: shiftDay(today, -1), to: shiftDay(today, -1) } },
    { label: "Last 7 days", v: { from: shiftDay(today, -6) < start ? start : shiftDay(today, -6), to: today } },
  ];

  useEffect(() => {
    let cancelled = false;
    apiGetCampaignActivity(campaignId, value.from, value.to)
      .then((res) => { if (!cancelled) setData({ key, activity: res.data, error: false }); })
      .catch(() => { if (!cancelled) setData((p) => (p && p.key === key && p.activity ? p : { key, activity: null, error: true })); });
    return () => { cancelled = true; };
  }, [campaignId, value.from, value.to, key, tick]);

  // New replies move today's numbers.
  useEffect(() => {
    const socket = getSocket();
    let t: ReturnType<typeof setTimeout> | null = null;
    const onReplied = (p: { campaignId?: number }) => {
      if (p?.campaignId !== campaignId) return;
      if (t) clearTimeout(t);
      t = setTimeout(() => setTick((n) => n + 1), 1500);
    };
    socket.on("campaign.replied", onReplied);
    return () => {
      if (t) clearTimeout(t);
      socket.off("campaign.replied", onReplied);
    };
  }, [campaignId]);

  const current = data && data.key === key ? data : null;
  const a = current?.activity ?? null;

  const setFrom = (from: string) => onChange({ from, to: from > value.to ? from : value.to });
  const setTo = (to: string) => onChange({ from: to < value.from ? to : value.from, to });

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <p className="flex items-center gap-2 text-[13.5px] font-bold text-gray-900 mr-auto">
          <CalendarRange className="w-4 h-4 text-gray-400" />
          Period
        </p>
        <div className="flex items-center gap-1 flex-wrap">
          {presets.map((p) => {
            const active = p.v.from === value.from && p.v.to === value.to;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onChange(p.v)}
                className={`text-[12px] font-semibold px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                  active ? "bg-brand-200 text-brand-fg border-brand/30" : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 text-[12.5px] text-gray-500">
          <input
            type="date"
            value={value.from}
            min={start}
            max={today}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
            aria-label="From"
            className="border border-gray-200 rounded-lg px-2 py-1 text-[12.5px] text-gray-700 outline-none focus:border-brand/40"
          />
          <span>to</span>
          <input
            type="date"
            value={value.to}
            min={start}
            max={today}
            onChange={(e) => e.target.value && setTo(e.target.value)}
            aria-label="To"
            className="border border-gray-200 rounded-lg px-2 py-1 text-[12.5px] text-gray-700 outline-none focus:border-brand/40"
          />
        </div>
      </div>

      {!a && !current?.error ? (
        <div className="flex justify-center py-6"><Spinner size="sm" label="Loading period" /></div>
      ) : !a ? (
        <p className="text-[13px] text-gray-400 text-center py-4">Couldn&apos;t load this period.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Stat label="Replied" value={a.totals.replied} sub={`${a.totals.messages.toLocaleString()} messages · ${a.totals.newRepliers.toLocaleString()} first-time`} />
            <Stat label="Clicked a button" value={a.totals.clicked} sub={`${a.totals.taps.toLocaleString()} taps`} />
            <Stat label="Handed to the team" value={a.totals.handedOff} sub="Contact us / hand-off" />
            <Stat label="Days" value={a.days.length} sub={a.days.length === 1 ? dayName(a.days[0]?.date ?? value.from) : `${dayName(value.from)} – ${dayName(value.to)}`} />
          </div>

          {a.days.length > 1 && (
            <div className="border border-gray-100 rounded-xl overflow-hidden">
              <div className="max-h-[320px] overflow-y-auto">
                <table className="w-full text-[12.5px]">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr className="text-left text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
                      <th className="px-3 py-2">Day</th>
                      <th className="px-3 py-2 text-right">Replied</th>
                      <th className="px-3 py-2 text-right">First-time</th>
                      <th className="px-3 py-2 text-right">Messages</th>
                      <th className="px-3 py-2 text-right">Clicked</th>
                      <th className="px-3 py-2 text-right">Taps</th>
                      <th className="px-3 py-2 text-right">Handed off</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {a.days.map((d) => {
                      const empty = !d.replied && !d.clicked && !d.handedOff;
                      return (
                        <tr
                          key={d.date}
                          onClick={() => onChange({ from: d.date, to: d.date })}
                          title="Show just this day"
                          className={`cursor-pointer hover:bg-gray-50 tabular-nums ${empty ? "text-gray-300" : "text-gray-700"}`}
                        >
                          <td className="px-3 py-1.5 font-medium">
                            {dayName(d.date)}
                            {d.date === today && <span className="ml-1.5 text-[10px] font-semibold text-brand-fg">today</span>}
                          </td>
                          <td className="px-3 py-1.5 text-right">{d.replied}</td>
                          <td className="px-3 py-1.5 text-right">{d.newRepliers}</td>
                          <td className="px-3 py-1.5 text-right">{d.messages}</td>
                          <td className="px-3 py-1.5 text-right">{d.clicked}</td>
                          <td className="px-3 py-1.5 text-right">{d.taps}</td>
                          <td className="px-3 py-1.5 text-right">{d.handedOff}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="text-[11px] text-gray-400">
            Dubai days. The replies list below and Export follow this period; the totals at the top are for the whole campaign.
            Replies count for 7 days after a patient received the campaign.
          </p>
        </>
      )}
    </div>
  );
}
