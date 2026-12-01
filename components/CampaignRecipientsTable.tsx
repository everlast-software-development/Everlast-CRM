"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Clock, SkipForward } from "lucide-react";
import { apiGetCampaignRecipients } from "@/lib/api";
import type { CampaignRecipient } from "@/types";

// A campaign's recipients, a page at a time. The server pages, filters and
// searches (GET /api/campaigns/:id/recipients), so a campaign of thousands
// opens as fast as one of ten.

const PAGE_SIZE = 50;

const STATUS_ICON: Record<string, React.ReactNode> = {
  SENT: <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />,
  FAILED: <AlertCircle className="w-3.5 h-3.5 text-red-500" />,
  SKIPPED: <SkipForward className="w-3.5 h-3.5 text-gray-400" />,
  PENDING: <Clock className="w-3.5 h-3.5 text-amber-400" />,
  SENDING: <Clock className="w-3.5 h-3.5 text-blue-500 animate-pulse" />,
};
const STATUS_LABEL: Record<string, string> = { SENT: "Sent", FAILED: "Failed", SKIPPED: "Skipped", PENDING: "Pending", SENDING: "Sending" };
const STATUS_CLASS: Record<string, string> = {
  SENT: "bg-green-50 text-green-700",
  FAILED: "bg-red-50 text-red-600",
  SKIPPED: "bg-gray-100 text-gray-500",
  PENDING: "bg-amber-50 text-amber-600",
  SENDING: "bg-blue-50 text-blue-600",
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) + " · " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
function initials(name: string | null | undefined): string {
  if (!name) return "?";
  return name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

type Counts = { ALL: number; SENT: number; FAILED: number; SKIPPED: number; PENDING: number };

export function CampaignRecipientsTable({ campaignId }: { campaignId: number }) {
  const [rows, setRows] = useState<CampaignRecipient[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  // Search a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => alive && setLoading(true));
    apiGetCampaignRecipients(campaignId, { page, limit: PAGE_SIZE, status: statusFilter, search: query })
      .then((res) => {
        if (!alive) return;
        setRows(res.data);
        setCounts(res.counts);
        setTotal(res.pagination.total);
        setTotalPages(res.pagination.totalPages);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [campaignId, page, statusFilter, query]);

  const countOf = (s: string) => (counts ? counts[s as keyof Counts] : 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
        <p className="text-[11px] font-bold tracking-wider text-gray-400 uppercase">Recipients · {counts ? counts.ALL.toLocaleString() : "…"}</p>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-xl p-1">
            {["ALL", "SENT", "FAILED", "SKIPPED", "PENDING"].map((s) => (
              <button
                key={s}
                onClick={() => {
                  setStatusFilter(s);
                  setPage(1);
                }}
                className={`text-[11px] font-medium px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  statusFilter === s ? "bg-gray-900 text-white dark:text-gray-50" : "text-gray-500 hover:text-gray-700"
                }`}
              >
                {s === "ALL" ? "All" : STATUS_LABEL[s]}
                {s !== "ALL" && <span className="ml-1 opacity-60">({countOf(s).toLocaleString()})</span>}
              </button>
            ))}
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or phone…"
            className="text-[13px] border border-gray-200 rounded-xl px-3 py-1.5 outline-none focus:border-brand focus:ring-1 focus:ring-brand/20 w-48"
          />
        </div>
      </div>

      <div className={`bg-white border border-gray-200 rounded-2xl overflow-hidden transition-opacity ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left px-5 py-3 font-semibold text-gray-500 text-[11px] uppercase tracking-wider">Contact</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-500 text-[11px] uppercase tracking-wider">Phone</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-500 text-[11px] uppercase tracking-wider">Status</th>
              <th className="text-left px-4 py-3 font-semibold text-gray-500 text-[11px] uppercase tracking-wider">Sent at</th>
              <th className="text-left px-5 py-3 font-semibold text-gray-500 text-[11px] uppercase tracking-wider">Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-10 text-center text-gray-400 text-[13px]">
                  {loading ? "Loading…" : "No recipients match your filter."}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-brand/10 flex items-center justify-center text-[11px] font-bold text-brand-fg shrink-0">
                        {initials(r.customer?.name)}
                      </div>
                      <span className="font-medium text-gray-800">{r.customer?.name ?? "—"}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{r.customer?.phone ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${STATUS_CLASS[r.status]}`}>
                      {STATUS_ICON[r.status]}
                      {STATUS_LABEL[r.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-[12px]">{r.sentAt ? formatDateTime(r.sentAt) : "—"}</td>
                  <td className="px-5 py-3 text-[12px] text-red-500 max-w-[200px] truncate" title={r.error ?? undefined}>
                    {r.error ?? "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-3 text-[12.5px] text-gray-500">
          <span>
            {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, total).toLocaleString()} of {total.toLocaleString()}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              aria-label="Previous page"
              className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              aria-label="Next page"
              className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
