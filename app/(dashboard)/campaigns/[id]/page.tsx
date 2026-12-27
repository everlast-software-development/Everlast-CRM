"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Hourglass,
  Pencil,
  Repeat2,
  Download,
  ListPlus,
} from "lucide-react";
import { CampaignResendDialog } from "@/components/CampaignResendDialog";
import { CampaignRecipientsTable } from "@/components/CampaignRecipientsTable";
import type { Campaign } from "@/types";
import { apiGetCampaign, apiSetCampaignFlow } from "@/lib/api";
import Link from "next/link";
import { FlowPicker } from "@/components/flows/FlowPicker";
import { useCurrentUser } from "@/components/CurrentUserProvider";
import { useToast } from "@/components/ui/toast";
import { CampaignReplies } from "@/components/CampaignReplies";
import { CampaignExportDialog } from "@/components/CampaignExportDialog";
import { CampaignClickedListDialog } from "@/components/CampaignClickedListDialog";
import CampaignCategoryBadge from "@/components/CampaignCategoryBadge";
import { useCampaignReview } from "@/components/CampaignApprovalDialogs";
import { getSocket } from "@/lib/socket";

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) +
    " · " +
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function personName(p: { name: string | null; username: string } | null | undefined): string | null {
  return p ? p.name || p.username : null;
}

function pct(num: number, denom: number): string {
  if (denom === 0) return "0%";
  return `${Math.round((num / denom) * 100)}%`;
}

// ── Stat Card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, color = "text-gray-800" }: { label: string; value: number; sub?: string; color?: string }) {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <p className={`text-[28px] font-bold leading-none ${color}`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
      <p className="text-[12px] text-gray-500 mt-2">{label}</p>
    </div>
  );
}

// ── Automation ────────────────────────────────────────────────────────────────
// The flow is part of what gets reviewed, so it can only be attached, swapped
// or removed while the campaign is a DRAFT (the server refuses otherwise).
function CampaignFlowCard({ campaign, onChanged }: { campaign: Campaign; onChanged: (c: Campaign) => void }) {
  const { can } = useCurrentUser();
  const { success, error } = useToast();
  const [saving, setSaving] = useState(false);

  const change = async (flowId: number | null) => {
    setSaving(true);
    try {
      const res = await apiSetCampaignFlow(campaign.id, flowId);
      onChanged({ ...campaign, flowId: res.data.flowId ?? null, flow: res.data.flow ?? null });
      success(flowId ? "Automation attached" : "Automation removed");
    } catch (err) {
      error(err instanceof Error ? err.message : "Couldn't change the automation");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5">
      <FlowPicker
        template={campaign.template ?? null}
        flowId={campaign.flowId ?? null}
        onChange={change}
        disabled={saving || !can("campaign:write") || campaign.status !== "DRAFT"}
      />
      {campaign.status !== "DRAFT" && (
        <p className="mt-2 text-[12px] text-gray-500">Flows can&apos;t be changed after a campaign is submitted.</p>
      )}
      {campaign.flow && (
        <Link href={`/campaigns/flows/${campaign.flow.id}`} className="inline-block mt-3 text-[12px] font-semibold text-brand-fg hover:underline">
          Open “{campaign.flow.name}” and its responses →
        </Link>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [resendOpen, setResendOpen] = useState(false);
  // The export dialog asks for the period first.
  const [exportOpen, setExportOpen] = useState(false);
  const [clickersOpen, setClickersOpen] = useState(false);
  const { can, me } = useCurrentUser();
  const canSend = can("campaign:send");

  const load = useCallback(() => {
    apiGetCampaign(Number(id))
      .then((res) => {
        setCampaign(res.data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Another admin may approve or reject while this page is open, or the
  // submitter may resubmit — reload when it's this campaign.
  useEffect(() => {
    const socket = getSocket();
    const onReview = (data: { campaignId: number }) => {
      if (data.campaignId === Number(id)) load();
    };
    socket.on("campaign.submitted", onReview);
    socket.on("campaign.approved", onReview);
    socket.on("campaign.rejected", onReview);
    return () => {
      socket.off("campaign.submitted", onReview);
      socket.off("campaign.approved", onReview);
      socket.off("campaign.rejected", onReview);
    };
  }, [id, load]);

  const review = useCampaignReview(load);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <svg className="w-10 h-10 animate-spin text-brand-fg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400 text-[14px]">
        Campaign not found.
      </div>
    );
  }

  const CAMPAIGN_STATUS_CLASS: Record<string, string> = {
    COMPLETED: "bg-green-50 text-green-700",
    RUNNING: "bg-blue-50 text-blue-700",
    SCHEDULED: "bg-amber-50 text-amber-700",
    PENDING_APPROVAL: "bg-amber-50 text-amber-700",
    PAUSED: "bg-orange-50 text-orange-600",
    CANCELLED: "bg-gray-100 text-gray-500",
    DRAFT: "bg-gray-100 text-gray-500",
  };

  const pending = campaign.status === "PENDING_APPROVAL";
  // Back in DRAFT with the reviewer's reason, until it's resubmitted.
  const rejected = campaign.status === "DRAFT" && !!campaign.rejectionReason;
  // Without campaign:send the server only allows editing your own drafts.
  const mayEdit = can("campaign:write") && (canSend || campaign.createdById === me?.id);
  const submitter = personName(campaign.submittedBy);
  const reviewer = personName(campaign.reviewedBy);
  // A review on anything past PENDING_APPROVAL that isn't a sent-back draft is an approval.
  const approved = !!campaign.reviewedAt && !rejected && !pending && campaign.status !== "DRAFT";

  return (
    <div className="flex-1 overflow-y-auto bg-canvas">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">

        {/* Back + header */}
        <div className="flex items-start gap-4">
          <button
            onClick={() => router.push("/campaigns")}
            className="mt-0.5 p-2 rounded-xl text-gray-400 hover:bg-white hover:text-gray-600 border border-transparent hover:border-gray-200 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[20px] font-bold text-gray-900 truncate">{campaign.name}</h1>
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${CAMPAIGN_STATUS_CLASS[campaign.status]}`}>
                {pending ? "AWAITING APPROVAL" : rejected ? "SENT BACK" : campaign.status}
              </span>
              <CampaignCategoryBadge category={campaign.category} />
            </div>
            <p className="text-[13px] text-gray-400 mt-0.5">
              {campaign.template?.name ?? "—"}
              {campaign.startedAt && ` · Started ${formatDateTime(campaign.startedAt)}`}
              {campaign.completedAt && ` · Completed ${formatDateTime(campaign.completedAt)}`}
              {!!campaign.skippedCount && ` · ${campaign.skippedCount} skipped (opted out or over the per-patient limit)`}
            </p>
            {campaign.audienceSnapshot?.resend && (
              <p className="text-[12px] text-gray-400 mt-0.5 flex items-center gap-1">
                <Repeat2 className="w-3.5 h-3.5" />
                Resend of{" "}
                <Link href={`/campaigns/${campaign.audienceSnapshot.resend.fromCampaignId}`} className="text-brand-fg font-medium hover:underline">
                  {campaign.audienceSnapshot.resend.fromCampaignName}
                </Link>
              </p>
            )}
            {!!campaign.resends?.length && (
              <p className="text-[12px] text-gray-400 mt-0.5">
                Resent as:{" "}
                {campaign.resends.map((r, i) => (
                  <span key={r.id}>
                    {i > 0 && " · "}
                    <Link href={`/campaigns/${r.id}`} className="text-brand-fg font-medium hover:underline">{r.name}</Link>
                    <span> ({r.status === "COMPLETED" ? `${r.sentCount} sent` : r.status.toLowerCase().replace("_", " ")})</span>
                  </span>
                ))}
              </p>
            )}
            {/* Approval trail */}
            {(campaign.submittedAt || approved) && (
              <p className="text-[12px] text-gray-400 mt-0.5">
                {campaign.submittedAt && (
                  <>Submitted{submitter && <> by <span className="text-gray-600 font-medium">{submitter}</span></>} · {formatDateTime(campaign.submittedAt)}</>
                )}
                {campaign.submittedAt && approved && " · "}
                {approved && (
                  <>Approved{reviewer && <> by <span className="text-gray-600 font-medium">{reviewer}</span></>} · {formatDateTime(campaign.reviewedAt!)}</>
                )}
              </p>
            )}
          </div>
          {/* Everything about this campaign as an Excel file (anyone who can see it). */}
          {campaign.status !== "DRAFT" && (
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export
            </button>
          )}
          {/* Who clicked but never went to the call center, as a contact list. */}
          {can("list:write") && campaign.startedAt && (
            <button
              type="button"
              onClick={() => setClickersOpen(true)}
              title="Save the people who tapped a button but never went to the call center as a contact list"
              className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
            >
              <ListPlus className="w-4 h-4" />
              Save clickers…
            </button>
          )}
          {/* Resend: marketing and admins, once the campaign is finished. */}
          {can("campaign:write") && (campaign.status === "COMPLETED" || campaign.status === "CANCELLED") && (
            <button
              type="button"
              onClick={() => setResendOpen(true)}
              className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 px-4 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
            >
              <Repeat2 className="w-4 h-4" />
              Resend…
            </button>
          )}
        </div>
        {resendOpen && <CampaignResendDialog campaign={campaign} onClose={() => setResendOpen(false)} />}
        {clickersOpen && <CampaignClickedListDialog campaignId={campaign.id} onClose={() => setClickersOpen(false)} />}
        {exportOpen && (
          <CampaignExportDialog
            campaignId={campaign.id}
            startIso={campaign.startedAt || campaign.scheduledAt || campaign.createdAt}
            onClose={() => setExportOpen(false)}
          />
        )}

        {/* Awaiting approval */}
        {pending && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-4">
            <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0">
              <Hourglass className="w-4 h-4 text-amber-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold text-amber-800">
                {canSend ? "This campaign is waiting for your approval" : "Waiting for approval"}
              </p>
              <p className="text-[12px] text-amber-700 mt-0.5">
                {campaign.totalRecipients} recipient{campaign.totalRecipients !== 1 ? "s" : ""} ·{" "}
                {campaign.scheduledAt ? `proposed for ${formatDateTime(campaign.scheduledAt)}` : "sends as soon as it's approved"}
                {!canSend && " — an admin will approve it or send it back."}
              </p>
            </div>
            {canSend && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => review.startReject(campaign)}
                  disabled={review.reviewing}
                  className="text-[13px] font-medium text-red-500 hover:text-red-600 bg-white border border-red-200 hover:border-red-300 px-4 py-2 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Reject
                </button>
                <button
                  onClick={() => review.startApprove(campaign)}
                  disabled={review.reviewing}
                  className="flex items-center gap-1.5 text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5540] px-4 py-2 rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Approve
                </button>
              </div>
            )}
          </div>
        )}

        {/* Sent back by a reviewer */}
        {rejected && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-4">
            <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0">
              <XCircle className="w-4 h-4 text-red-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[14px] font-semibold text-red-700">
                Rejected{reviewer && ` by ${reviewer}`}
                {campaign.reviewedAt && <span className="font-normal text-red-500 text-[12px]"> · {formatDateTime(campaign.reviewedAt)}</span>}
              </p>
              <p className="text-[13px] text-red-700 mt-1 whitespace-pre-wrap break-words">{campaign.rejectionReason}</p>
            </div>
            {mayEdit && (
              <button
                onClick={() => router.push(`/campaigns/new?draft=${campaign.id}`)}
                className="flex items-center gap-1.5 text-[13px] font-semibold text-white bg-brand hover:bg-[#2f5540] px-4 py-2 rounded-xl transition-colors shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                {canSend ? "Edit" : "Edit & resubmit"}
              </button>
            )}
          </div>
        )}

        {/* Stat cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <StatCard label="Total sent" value={campaign.sentCount} sub={pct(campaign.sentCount, campaign.totalRecipients) + " of recipients"} />
          <StatCard label="Delivered" value={campaign.deliveredCount ?? 0} sub={pct(campaign.deliveredCount ?? 0, campaign.sentCount)} />
          <StatCard label="Read" value={campaign.readCount ?? 0} sub={pct(campaign.readCount ?? 0, campaign.sentCount)} />
          <StatCard label="Replied" value={campaign.repliedCount ?? 0} sub={pct(campaign.repliedCount ?? 0, campaign.sentCount)} />
          <StatCard label="Failed" value={campaign.failedCount} sub={pct(campaign.failedCount, campaign.totalRecipients)} color={campaign.failedCount > 0 ? "text-red-500" : "text-gray-800"} />
        </div>

        <CampaignFlowCard campaign={campaign} onChanged={setCampaign} />

        {/* Replies — who answered, and whether they've been answered back */}
        {campaign.status !== "DRAFT" && <CampaignReplies campaignId={campaign.id} />}

        {/* Recipient table — a page at a time from the server */}
        <CampaignRecipientsTable campaignId={campaign.id} />

      </div>

      {/* Approve / reject / over-limit confirm */}
      {review.dialogs}
    </div>
  );
}
