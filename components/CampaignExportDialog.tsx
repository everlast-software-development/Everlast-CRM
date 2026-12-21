"use client";

import { useState } from "react";
import { CalendarRange, Download, Loader2, X } from "lucide-react";
import { apiExportCampaign } from "@/lib/api";
import { downloadCampaignXlsx } from "@/components/campaignExportXlsx";
import { useToast } from "@/components/ui/toast";

const DAY_MS = 24 * 60 * 60 * 1000;
const OFFSET_MS = 4 * 60 * 60 * 1000; // Dubai, no daylight saving

/** An instant → its Dubai day, "2026-12-21". */
const dubaiDay = (t: string | number) => new Date(new Date(t).getTime() + OFFSET_MS).toISOString().slice(0, 10);
const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * Export a campaign for a period (Dubai days): the replies, clicks and
 * hand-offs that happened in it. Opens on the whole campaign.
 */
export function CampaignExportDialog({ campaignId, startIso, onClose }: { campaignId: number; startIso: string; onClose: () => void }) {
  const toast = useToast();
  const [today] = useState(() => dubaiDay(Date.now()));
  const start = dubaiDay(startIso) <= today ? dubaiDay(startIso) : today;
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(today);
  const [exporting, setExporting] = useState(false);

  const presets = [
    { label: "Whole campaign", from: start, to: today },
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: shiftDay(today, -1), to: shiftDay(today, -1) },
    { label: "Last 7 days", from: shiftDay(today, -6) < start ? start : shiftDay(today, -6), to: today },
  ].filter((p) => p.to >= start);

  const whole = from === start && to === today;

  async function run() {
    setExporting(true);
    try {
      const res = await apiExportCampaign(campaignId, whole ? undefined : { from, to });
      await downloadCampaignXlsx(res.data);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't export the campaign");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4" onClick={() => !exporting && onClose()}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-brand/10 flex items-center justify-center shrink-0">
            <CalendarRange className="w-5 h-5 text-brand-fg" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[16px] font-bold text-gray-900">Export period</h2>
            <p className="text-[12.5px] text-gray-400 mt-0.5">Replies, clicks and hand-offs from these days (Dubai time).</p>
          </div>
          <button type="button" onClick={onClose} disabled={exporting} aria-label="Close" className="p-1 text-gray-300 hover:text-gray-500 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => {
            const active = p.from === from && p.to === to;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => { setFrom(p.from); setTo(p.to); }}
                className={`text-[12.5px] font-semibold px-3 py-1.5 rounded-full border transition-colors cursor-pointer ${
                  active ? "bg-brand-200 text-brand-fg border-brand/30" : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[12px] font-medium text-gray-500">From</span>
            <input
              type="date"
              value={from}
              min={start}
              max={today}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                setFrom(v);
                if (v > to) setTo(v);
              }}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-[13px] text-gray-700 outline-none focus:border-brand/40"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[12px] font-medium text-gray-500">To</span>
            <input
              type="date"
              value={to}
              min={start}
              max={today}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                setTo(v);
                if (v < from) setFrom(v);
              }}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-[13px] text-gray-700 outline-none focus:border-brand/40"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="text-[13px] font-medium text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2 rounded-xl cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={run}
            disabled={exporting}
            className="flex items-center gap-1.5 text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5540] px-4 py-2 rounded-xl cursor-pointer disabled:opacity-60"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {exporting ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>
    </div>
  );
}
