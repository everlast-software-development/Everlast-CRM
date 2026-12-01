"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, MessageSquare, Search, UserSearch, X } from "lucide-react";
import { apiSearchAppointments } from "@/lib/api";
import type { AppointmentSearchResult, AppointmentStatusGroup } from "@/types";

// Find one person's appointments across all dates (Dok32, read-only): by name
// (every word must match) or phone (the last 9 digits, so 050…, 971… and
// +971 … all work). Newest first; upcoming ones are marked.

const TONE: Record<AppointmentStatusGroup, string> = {
  unconfirmed: "bg-amber-50 text-amber-700 border-amber-200",
  no_answer: "bg-orange-50 text-orange-700 border-orange-200",
  confirmed: "bg-teal-50 text-teal-700 border-teal-200",
  arrived: "bg-sky-50 text-sky-700 border-sky-200",
  done: "bg-gray-100 text-gray-600 border-gray-200",
  cancelled: "bg-red-50 text-red-600 border-red-200",
  other: "bg-gray-50 text-gray-500 border-gray-200",
};

export function AppointmentSearch() {
  const [q, setQ] = useState("");
  const [result, setResult] = useState<AppointmentSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // When the search ran: what counts as "upcoming".
  const [now, setNow] = useState(0);

  async function find(e?: React.FormEvent) {
    e?.preventDefault();
    const text = q.trim();
    if (!text) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiSearchAppointments(text);
      setNow(Date.now());
      setResult(res.data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Couldn't search the appointments");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4">
      <form onSubmit={find} className="flex flex-wrap items-center gap-2">
        <UserSearch className="w-4 h-4 text-gray-400" />
        <span className="text-[13px] font-semibold text-gray-700 mr-1">Find a patient (all dates)</span>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, or phone (050…, 971…)"
            dir="auto"
            className="w-full text-[13px] bg-white border border-gray-200 rounded-xl pl-8 pr-3 py-2 outline-none focus:border-teal-400"
          />
        </div>
        <button type="submit" disabled={loading || !q.trim()} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5540] px-4 py-2 rounded-xl disabled:opacity-50 cursor-pointer">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />} Search
        </button>
        {(result || error) && (
          <button type="button" onClick={() => { setResult(null); setError(null); setQ(""); }} aria-label="Clear the search" className="p-2 rounded-xl text-gray-400 hover:bg-gray-50 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        )}
      </form>

      {error && <p className="mt-3 text-[13px] text-red-600">{error}</p>}

      {result && (
        <div className="mt-4 space-y-4">
          {result.patients.length === 0 ? (
            <p className="text-[13px] text-gray-400">Nobody in Dok32 matches “{result.q}”.</p>
          ) : (
            <>
              <p className="text-[12.5px] text-gray-500">
                {result.patients.length} {result.patients.length === 1 ? "patient" : "patients"} match “{result.q}”
                {result.truncated && " · showing the newest 300 appointments"}
              </p>
              {result.patients.map((p) => {
                const upcoming = p.appointments.filter((a) => new Date(a.startsAt).getTime() > now).length;
                return (
                  <div key={`${p.phone}|${p.name}`} className="rounded-xl border border-gray-200 overflow-hidden">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 bg-gray-50">
                      <span className="text-[14px] font-semibold text-gray-900" dir="auto">{p.name || "—"}</span>
                      <span className="text-[12.5px] text-gray-500 tabular-nums">{p.phone || "no phone"}</span>
                      <span className="text-[12px] text-gray-400">
                        {p.appointments.length} appointment{p.appointments.length === 1 ? "" : "s"}{upcoming ? ` · ${upcoming} upcoming` : ""}
                      </span>
                      <span className="flex-1" />
                      {p.conversationId && (
                        <Link href={`/chats/${p.conversationId}`} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-teal-700 hover:underline">
                          <MessageSquare className="w-3.5 h-3.5" /> Chat
                        </Link>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto">
                      <table className="w-full text-[12.5px]">
                        <tbody>
                          {p.appointments.map((a) => {
                            const ahead = new Date(a.startsAt).getTime() > now;
                            return (
                              <tr key={a.id} className={`border-t border-gray-50 ${ahead ? "bg-teal-50/30" : ""}`}>
                                <td className="px-3 py-1.5 whitespace-nowrap tabular-nums">
                                  <span className="font-semibold text-gray-800">{a.date}</span>
                                  <span className="text-gray-500"> · {a.time}</span>
                                  {ahead && <span className="ml-1.5 text-[10.5px] font-bold text-teal-700">UPCOMING</span>}
                                </td>
                                <td className="px-3 py-1.5 text-gray-700">{a.provider || "—"}</td>
                                <td className="px-3 py-1.5 text-gray-600">{a.session || "—"}</td>
                                <td className="px-3 py-1.5 whitespace-nowrap">
                                  <span className={`inline-block px-2 py-0.5 rounded-full border text-[11.5px] font-medium ${TONE[a.statusGroup]}`}>{a.status}</span>
                                </td>
                                <td className="px-3 py-1.5 whitespace-nowrap text-gray-500">
                                  {a.reminder?.response === "CONFIRMED" ? "Confirmed by patient" : a.reminder?.response === "RESCHEDULE" ? "Wants to reschedule" : a.reminder ? `Reminder ${a.reminder.status.toLowerCase()}` : ""}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
