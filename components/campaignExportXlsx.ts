// One campaign as a small Excel workbook: a Summary (sent, delivered, read,
// flow only, asked for an agent) and Recipients, the same figures person by
// person. Data from GET /api/campaigns/:id/export.
// exceljs is large, so it's loaded only when someone exports.

import type { CampaignExport } from "@/types";
import { downloadBlob } from "@/components/supervision/report/exportFiles";

const TZ = "Asia/Dubai";
const HEADER_FILL = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFEEF4F0" } };
const FLOW_ONLY = "Flow only (browsed)";
const AGENT = "Asked for / handed to an agent";

// 2026-09-30 15:32 (Dubai)
const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", "") : "";
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 1000) / 10}%` : "—");
const yesNo = (b: boolean) => (b ? "Yes" : "No");

export async function downloadCampaignXlsx(data: CampaignExport) {
  const mod = await import("exceljs");
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const { campaign: c, period } = data;
  // Dubai day of an instant, to test "inside the period".
  const dayOf = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 4 * 3600e3).toISOString().slice(0, 10) : null);
  const inPeriod = (iso: string | null) => {
    const d = dayOf(iso);
    return !!d && (!period?.from || d >= period.from) && (!period?.to || d <= period.to);
  };
  // A period keeps only what happened in it: people sent the campaign in it,
  // or who wrote back / tapped in it.
  const people = (period ? data.rows.filter((r) => inPeriod(r.sentAt) || (r.repliesInPeriod ?? 0) > 0 || r.clicked) : data.rows).map((r) => ({
    name: r.name,
    phone: r.phone,
    chartNumber: r.chartNumber,
    sent: r.sendStatus === "SENT" && r.messageStatus !== "FAILED",
    delivered: r.delivered,
    read: r.read,
    // Tapped the buttons, never asked for an agent, and no staff member wrote to them.
    flowOnly: r.clicked && !r.callCenter,
    // By tapping or by typing: a flow can hand over someone who only wrote back.
    agent: r.askedForAgent && (!period || r.clicked || (r.repliesInPeriod ?? 0) > 0),
  }));
  const count = (key: "sent" | "delivered" | "read" | "flowOnly" | "agent") => people.filter((p) => p[key]).length;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Everlast CRM";
  wb.created = new Date();

  // ── Summary ──
  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ key: "k", width: 34 }, { key: "v", width: 46 }, { key: "p", width: 12 }];
  sum.addRow(["Campaign", c.name]);
  sum.addRow(["WhatsApp line", c.line ?? ""]);
  sum.addRow(["Started", when(c.startedAt)]);
  if (period) sum.addRow(["Period", `${period.from ?? "start"} to ${period.to ?? "today"}`]);
  sum.addRow([]);
  const head = sum.addRow(["", "People", "% of sent"]);
  head.font = { bold: true };
  head.eachCell({ includeEmpty: true }, (cell) => { cell.fill = HEADER_FILL; });
  const sent = count("sent");
  sum.addRow(["Sent", sent]);
  for (const [label, key] of [["Delivered", "delivered"], ["Read", "read"], [FLOW_ONLY, "flowOnly"], [AGENT, "agent"]] as const) {
    sum.addRow([label, count(key), pct(count(key), sent)]);
  }
  sum.getColumn("v").alignment = { horizontal: "left" };

  // ── Recipients: the same figures, one row per person ──
  const ws = wb.addWorksheet("Recipients", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "Name", key: "name", width: 28 },
    { header: "Phone", key: "phone", width: 17 },
    { header: "Chart number", key: "chartNumber", width: 14 },
    { header: "Delivered", key: "delivered", width: 11 },
    { header: "Read", key: "read", width: 9 },
    { header: FLOW_ONLY, key: "flowOnly", width: 21 },
    { header: AGENT, key: "agent", width: 31 },
  ];
  for (const p of people) {
    ws.addRow({ ...p, delivered: yesNo(p.delivered), read: yesNo(p.read), flowOnly: yesNo(p.flowOnly), agent: yesNo(p.agent) });
  }
  ws.getColumn("phone").numFmt = "@";
  ws.getColumn("chartNumber").numFmt = "@";
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).eachCell((cell) => { cell.fill = HEADER_FILL; });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };

  const buf = await wb.xlsx.writeBuffer();
  const safe = c.name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || `campaign-${c.id}`;
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `${safe} - details ${new Date().toISOString().slice(0, 10)}.xlsx`,
  );
}
