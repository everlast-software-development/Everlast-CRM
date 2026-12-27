// One campaign as an Excel workbook: Summary, Recipients (one row each),
// Clicked, Clicked with no call center, Outcomes, Failures and Replies. Data from GET /api/campaigns/:id/export.
// exceljs is large, so it's loaded only when someone exports.

import type { CampaignExport } from "@/types";
import { downloadBlob } from "@/components/supervision/report/exportFiles";

const TZ = "Asia/Dubai";
const HEADER_FILL = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFEEF4F0" } };

// 2026-09-30 15:32 (Dubai)
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", "") : "";
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 1000) / 10}%` : "—");
const yesNo = (b: boolean | null | undefined) => (b === null || b === undefined ? "" : b ? "Yes" : "No");

function audienceText(a: CampaignExport["campaign"]["audience"]): string {
  if (!a) return "";
  const parts: string[] = [];
  if (a.resend) parts.push(`Resend of "${a.resend.fromCampaignName}"`);
  if (a.source === "SEGMENT") parts.push(`Segment: ${a.segmentName ?? ""}`);
  if (a.lists?.length) parts.push(`List${a.lists.length > 1 ? "s" : ""}: ${a.lists.map((l) => l.name).join(", ")}`);
  if (a.extraContacts) parts.push(`${a.extraContacts} picked one by one`);
  if (!parts.length) parts.push("Picked contacts");
  return parts.join(" · ");
}

export async function downloadCampaignXlsx(data: CampaignExport) {
  const mod = await import("exceljs");
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const { campaign: c } = data;
  const period = data.period;
  // Dubai day of an instant, to test "inside the period".
  const dayOf = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 4 * 3600e3).toISOString().slice(0, 10) : null);
  const inPeriod = (iso: string | null) => {
    const d = dayOf(iso);
    return !!d && (!period?.from || d >= period.from) && (!period?.to || d <= period.to);
  };
  // A period keeps only what happened in it: people sent the campaign in it,
  // or who wrote back / tapped in it.
  const rows = period
    ? data.rows.filter((r) => inPeriod(r.sentAt) || (r.repliesInPeriod ?? 0) > 0 || r.clicked)
    : data.rows;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Everlast CRM";
  wb.created = new Date();

  const sent = rows.filter((r) => r.sendStatus === "SENT").length;
  const failedLater = rows.filter((r) => r.sendStatus === "SENT" && r.messageStatus === "FAILED").length;
  const accepted = sent - failedLater;
  const delivered = rows.filter((r) => r.delivered).length;
  const read = rows.filter((r) => r.read).length;
  const replied = rows.filter((r) => r.repliedAt).length;
  const clicked = rows.filter((r) => r.clicked).length;
  const clickedNoCallCenter = rows.filter((r) => r.clicked && !r.callCenter).length;
  const repliedInPeriod = period ? rows.filter((r) => (r.repliesInPeriod ?? 0) > 0).length : replied;
  const periodText = period ? `${period.from ?? "start"} to ${period.to ?? "today"} (Dubai days)` : "";
  const failed = rows.filter((r) => r.sendStatus === "FAILED").length + failedLater;
  const skipped = rows.filter((r) => r.sendStatus === "SKIPPED").length;
  const pending = rows.filter((r) => r.sendStatus === "PENDING" || r.sendStatus === "SENDING").length;
  const charged = rows.filter((r) => r.billable === true).length;
  const optedOutNow = rows.filter((r) => r.optedOutNow).length;

  // ── Summary ──
  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ key: "k", width: 30 }, { key: "v", width: 60 }, { key: "p", width: 14 }];
  const section = (title: string) => {
    const row = sum.addRow([title]);
    row.font = { bold: true, size: 12 };
    row.getCell(1).fill = HEADER_FILL;
    row.getCell(2).fill = HEADER_FILL;
    row.getCell(3).fill = HEADER_FILL;
  };
  const kv = (k: string, v: string | number | null | undefined, p?: string) => {
    const row = sum.addRow([k, v ?? "", p ?? ""]);
    row.getCell(1).font = { color: { argb: "FF6B7280" } };
  };
  section("Campaign");
  kv("Name", c.name);
  kv("Status", c.status);
  kv("Category", c.category);
  kv("Template", [c.template, c.templateLanguage, c.metaCategory && `Meta: ${c.metaCategory}`].filter(Boolean).join(" · "));
  kv("WhatsApp line", c.line);
  kv("Automation (flow)", c.flow ?? "None");
  kv("Audience", audienceText(c.audience));
  if (period) kv("Period of this export", periodText);
  if (c.headerMediaUrl) kv("Campaign image / media", c.headerMediaUrl);
  kv("Created", [when(c.createdAt), c.createdBy].filter(Boolean).join(" · "));
  if (c.submittedAt) kv("Submitted", [when(c.submittedAt), c.submittedBy].filter(Boolean).join(" · "));
  if (c.approvedAt) kv("Approved", [when(c.approvedAt), c.approvedBy].filter(Boolean).join(" · "));
  if (c.scheduledAt) kv("Scheduled for", when(c.scheduledAt));
  kv("Started", when(c.startedAt));
  kv("Completed", when(c.completedAt));
  if (c.pause) kv("Paused", c.pause);
  sum.addRow([]);
  section("Results");
  sum.addRow(["", "", "% of sent"]).font = { color: { argb: "FF9CA3AF" }, italic: true };
  kv("Recipients (whole campaign)", data.rows.length);
  kv("Accepted by Meta", accepted, pct(accepted, sent));
  kv("Delivered", delivered, pct(delivered, sent));
  kv("Read", read, pct(read, sent));
  if (period) {
    kv("People in this period", rows.length);
    kv("Wrote back in the period", repliedInPeriod, pct(repliedInPeriod, sent));
  } else {
    kv("Replied", replied, pct(replied, sent));
  }
  kv(period ? "Clicked a button in the period" : "Clicked a button", clicked, pct(clicked, sent));
  kv("Clicked, no call center", clickedNoCallCenter, pct(clickedNoCallCenter, sent));
  kv("Failed (not delivered)", failed, pct(failed, sent));
  kv("Skipped (opted out / frequency limit)", skipped);
  if (pending) kv("Not sent yet", pending);
  kv("Charged by Meta", charged);
  kv("Opted out (as of today)", optedOutNow);
  sum.addRow([]);
  sum.addRow([`Exported ${when(new Date().toISOString())} (Dubai time). Delivered and read are what Meta last reported; WhatsApp doesn't report a read when the person turned read receipts off. Clicks are taps on the campaign's and its flow's buttons and list options; WhatsApp doesn't report when a link button is opened. "Call center" means they asked for the team, the automation handed them over, or a staff member wrote to them since the campaign.`]).font = { italic: true, color: { argb: "FF6B7280" } };

  // ── Recipients ──
  const ws = wb.addWorksheet("Recipients", { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }] });
  ws.columns = [
    { header: "Name", key: "name", width: 26 },
    { header: "Phone", key: "phone", width: 17 },
    { header: "Chart number", key: "chartNumber", width: 14 },
    { header: "Outcome", key: "outcome", width: 34 },
    { header: "Sent at", key: "sentAt", width: 17 },
    { header: "Delivered", key: "delivered", width: 10 },
    { header: "Read", key: "read", width: 8 },
    { header: "Replied at", key: "repliedAt", width: 17 },
    { header: "Replies", key: "replies", width: 9 },
    ...(period ? [{ header: "Replies in period", key: "repliesInPeriod", width: 16 }] : []),
    ...(data.includesReplyText ? [{ header: "First reply", key: "firstReply", width: 40 }] : []),
    { header: "Clicked", key: "clicked", width: 9 },
    { header: "Buttons tapped", key: "buttonsTapped", width: 40 },
    { header: "Error code", key: "errorCode", width: 11 },
    { header: "Error", key: "error", width: 44 },
    { header: "Send attempts", key: "attempts", width: 13 },
    { header: "Charged", key: "billable", width: 9 },
    { header: "Opted out now", key: "optedOutNow", width: 14 },
    ...(c.flow ? [{ header: "Flow status", key: "flowStatus", width: 13 }, { header: "Flow answers", key: "flowAnswers", width: 40 }] : []),
    { header: "Tags", key: "tags", width: 24 },
    { header: "Contact id", key: "customerId", width: 11 },
  ];
  for (const r of rows) {
    ws.addRow({
      ...r,
      sentAt: when(r.sentAt),
      repliedAt: when(r.repliedAt),
      delivered: yesNo(r.delivered),
      read: yesNo(r.read),
      clicked: r.clicked ? "Yes" : "",
      billable: yesNo(r.billable),
      optedOutNow: r.optedOutNow ? "Yes" : "",
      errorCode: r.errorCode ?? "",
      error: r.error ?? "",
      firstReply: r.firstReply ?? "",
      flowStatus: r.flowStatus ?? "",
    });
  }
  ws.getColumn("phone").numFmt = "@";
  ws.getColumn("chartNumber").numFmt = "@";
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  // ── Clicked: everyone who tapped a button or list option, then the same
  // people without those who went to the call center ──
  const clickedSheet = (title: string, people: typeof rows, nobody: string, showCallCenter: boolean) => {
    const ck = wb.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1 }] });
    ck.columns = [
      { header: "Name", key: "name", width: 26 },
      { header: "Phone", key: "phone", width: 17 },
      { header: "Chart number", key: "chartNumber", width: 14 },
      { header: "First click at", key: "firstClickAt", width: 17 },
      { header: "Taps", key: "clicks", width: 7 },
      { header: "Buttons tapped", key: "buttonsTapped", width: 60 },
      ...(showCallCenter ? [{ header: "Call center", key: "callCenter", width: 12 }] : []),
      ...(c.flow ? [{ header: "Flow status", key: "flowStatus", width: 13 }] : []),
    ];
    [...people]
      .sort((a, b) => ((a.firstClickAt ?? "") < (b.firstClickAt ?? "") ? -1 : 1))
      .forEach((r) =>
        ck.addRow({
          name: r.name,
          phone: r.phone,
          chartNumber: r.chartNumber,
          firstClickAt: when(r.firstClickAt),
          clicks: r.clicks,
          buttonsTapped: r.buttonsTapped,
          callCenter: yesNo(r.callCenter),
          flowStatus: r.flowStatus ?? "",
        }),
      );
    if (!people.length) ck.addRow({ name: nobody });
    ck.getColumn("phone").numFmt = "@";
    ck.getColumn("chartNumber").numFmt = "@";
    ck.getRow(1).font = { bold: true };
    ck.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; });
    ck.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ck.columnCount } };
  };
  clickedSheet("Clicked", rows.filter((r) => r.clicked), "Nobody has tapped a button yet", true);
  clickedSheet("Clicked, no call center", rows.filter((r) => r.clicked && !r.callCenter), "Nobody: everyone who clicked went to the call center, or nobody clicked", false);

  // ── Outcomes ──
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.outcome, (counts.get(r.outcome) ?? 0) + 1);
  const oc = wb.addWorksheet("Outcomes");
  oc.columns = [{ header: "Outcome", key: "o", width: 40 }, { header: "People", key: "n", width: 10 }, { header: "% of recipients", key: "p", width: 16 }];
  [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([o, n]) => oc.addRow({ o, n, p: pct(n, rows.length) }));
  oc.getRow(1).font = { bold: true };
  oc.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; });

  // ── Failures, by reason ──
  const fails = new Map<string, { code: number | string; reason: string; n: number }>();
  for (const r of rows) {
    if (!(r.sendStatus === "FAILED" || r.messageStatus === "FAILED")) continue;
    const key = `${r.errorCode ?? ""}|${r.error ?? ""}`;
    const cur = fails.get(key) ?? { code: r.errorCode ?? "", reason: r.error ?? "Unknown", n: 0 };
    cur.n += 1;
    fails.set(key, cur);
  }
  const fs = wb.addWorksheet("Failures");
  fs.columns = [{ header: "Error code", key: "code", width: 12 }, { header: "Reason", key: "reason", width: 70 }, { header: "People", key: "n", width: 10 }];
  [...fails.values()].sort((a, b) => b.n - a.n).forEach((f) => fs.addRow(f));
  if (!fails.size) fs.addRow({ reason: "No failures" });
  fs.getRow(1).font = { bold: true };
  fs.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; });

  // ── Replies ──
  const rep = wb.addWorksheet("Replies", { views: [{ state: "frozen", ySplit: 1 }] });
  rep.columns = [
    { header: "Name", key: "name", width: 26 },
    { header: "Phone", key: "phone", width: 17 },
    { header: "Chart number", key: "chartNumber", width: 14 },
    { header: "Replied at", key: "repliedAt", width: 17 },
    { header: "Replies", key: "replies", width: 9 },
    ...(data.includesReplyText ? [{ header: "First reply", key: "firstReply", width: 60 }] : []),
  ];
  rows
    .filter((r) => r.repliedAt && (!period || (r.repliesInPeriod ?? 0) > 0))
    .sort((a, b) => (a.repliedAt! < b.repliedAt! ? -1 : 1))
    .forEach((r) => rep.addRow({ name: r.name, phone: r.phone, chartNumber: r.chartNumber, repliedAt: when(r.repliedAt), replies: r.replies, firstReply: r.firstReply ?? "" }));
  rep.getColumn("phone").numFmt = "@";
  rep.getRow(1).font = { bold: true };
  rep.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; });
  if (!data.includesReplyText) rep.addRow([]).getCell(1).value = "Reply text is shown only to people who can read chats.";

  const buf = await wb.xlsx.writeBuffer();
  const safe = c.name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || `campaign-${c.id}`;
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `${safe} - details ${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
}
