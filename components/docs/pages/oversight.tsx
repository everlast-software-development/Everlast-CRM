import { Activity, ClipboardList, Eye, FileBarChart, LayoutDashboard, Megaphone, MonitorPlay } from "lucide-react";
import { rolesWith, type DocPage } from "../model";
import { Bullets, Callout, Code, DocLink, H, Lead, P, Shot, Steps, Table, Ui, Who } from "../primitives";

const GROUP = "Oversight";

const supervision: DocPage = {
  key: "supervision",
  label: "Supervision",
  group: GROUP,
  icon: Eye,
  description: "Who's waiting, what every agent is doing, every chat",
  keywords: "supervision kpi waiting sla response time agent board not resolved browsing dropped halfway asked for an agent journey hand over assign tick",
  visible: (ctx) => ctx.can("team:supervise"),
  body: (ctx) => (
    <>
      <Who roles={rolesWith("team:supervise")} />
      <Lead>
        Supervision shows the whole team at once: who&apos;s waiting, how fast they&apos;re answered, and every chat on <b>every
        line</b>, whichever line the top-bar switcher shows. It updates live.
      </Lead>
      <Shot name={ctx.role === "SUPERVISOR" ? "supervisor-supervision" : "supervision"} alt="The Supervision page" />
      <H>The numbers at the top</H>
      <Table
        head={["Card", "Shows"]}
        rows={[
          ["Waiting", "Patients who need a reply and have no agent, or whose agent is offline: how many over 30 minutes, and the longest wait. In red, how many of them nobody answered within 24 hours"],
          ["Waiting for their agent", "Patients waiting in a chat an online agent has"],
          ["Not resolved", "Answered and quiet, but the chat is still open with an agent"],
          ["Browsing", "Patients who only tapped campaign buttons, and how many dropped halfway through a flow today"],
          ["Follow-ups due", "Follow-ups due now or overdue"],
          ["Answered today", "Patients the team replied to today, the average first reply, and how many are still unanswered"],
        ]}
      />
      <Callout tone="note" title="The response target">
        The target is <b>30 minutes of working time</b>. Quiet hours (21:00–09:00 by default) don&apos;t count.
      </Callout>
      <H>The team board</H>
      <P>
        One card per agent with presence (Online, On break, Offline), open chats, patients waiting on them, <b>To resolve</b> (answered
        but not resolved) and today’s replies. Click a card to see that person’s chats; click <b>Everyone</b> to go back. Admins see their
        own card too, with no chats on it: admins reply without taking a chat.
      </P>
      <P>
        To move someone&apos;s open chats to a colleague, or to whoever is online, use <Ui>Hand over …&apos;s chats…</Ui> on their
        card. You can&apos;t hand over your own work this way (use your status menu), and supervisors
        can&apos;t hand over an admin&apos;s.
      </P>
      <H>The chat list and detail</H>
      <Shot name="supervision-chat" alt="A chat open on Supervision with the Details menu beside it" />
      <Bullets
        items={[
          <>Tabs: <Ui>Waiting</Ui>, <Ui>After 24h</Ui> (only those in Waiting nobody answered within 24 hours: a template can be sent, or call them), <Ui>With agents</Ui>, <Ui>Browsing</Ui>, <Ui>Follow-ups</Ui>, <Ui>Resolved</Ui>, <Ui>All</Ui>. In{" "}
            <Ui>Waiting</Ui> the newest is on top; in <Ui>With agents</Ui>, the longest wait. One row per patient, with “Also on &lt;line&gt;” when they wrote to several lines.</>,
          <>Filters under the tabs narrow <Ui>Waiting</Ui> (asked for an agent, new, came back, how long they’ve waited, campaign, closing
            soon) and <Ui>Browsing</Ui> (interest, last tap, campaign, can write now, dropped halfway).</>,
          <><b>Give chats to an agent:</b> tick them (the box above the list ticks every chat shown), press <Ui>Assign</Ui> and choose who.
            They get an alert. A chat that went to someone else a moment earlier stays there, and you’re told. Agents can’t open the chats
            in Waiting, or <Ui>After 24h</Ui>, so anyone the app hasn’t given out is waiting for you.</>,
          <>Click a row to read the whole chat. Above it: the patient, the agent who has the chat, and <b>every agent who wrote in it</b> with
            how many messages each sent, plus <Ui>Open in inbox</Ui> and <Ui>Reply</Ui>.</>,
          <><Ui>Resolve</Ui> closes the chat you are looking at, on any line: use it when it was settled by phone. The chat leaves Waiting
            and has no agent; it comes back if the patient writes again. Resolved by mistake? Press <Ui>Reopen</Ui> and choose an agent.</>,
          <><Ui>Details</Ui> opens a menu beside the chat. Click a line to open it: <b>Patient journey</b> (the campaign, each button they
            tapped with its time, when they asked for an agent, and who answered), <b>Response timeline</b>, <b>Flow progress</b>,{" "}
            <b>Notes</b>, <b>History</b> and <b>Seen by</b>. The menu stays open when you go to another chat.</>,
          <>To change the agent of the open chat or add a note, the chat must be on your active line. Otherwise the panel offers <Ui>Switch to &lt;line&gt;</Ui>.</>,
          <>Filters, the open chat and the selected agent are kept in the address, so you can bookmark or share a view.</>,
        ]}
      />
    </>
  ),
};

const live: DocPage = {
  key: "live-wall",
  label: "Live wall",
  group: GROUP,
  icon: MonitorPlay,
  description: "A full-screen board for a TV in the office",
  keywords: "live wall tv full screen feed board",
  visible: (ctx) => ctx.can("team:supervise"),
  body: () => (
    <>
      <Lead>
        Click <Ui>Live view</Ui> on Supervision for a full-screen board to leave on a TV. It shows the key numbers, each agent&apos;s
        workload, the chats that need attention now, and a live feed of messages and hand-offs.
      </Lead>
      <Shot name="supervision-live" alt="The live wall" />
      <Bullets
        items={[
          <><Ui>Full screen</Ui> (press Esc to leave it), a line selector, and a sound toggle (off by default) for a soft beep on events.</>,
          <>The numbers refresh every 10 seconds and the feed every 3. While the connection is down it shows <b>Reconnecting…</b>.</>,
          <>The clock shows Dubai time. <Ui>Exit</Ui> goes back to Supervision.</>,
        ]}
      />
    </>
  ),
};

const reports: DocPage = {
  key: "reports",
  label: "Reports",
  group: GROUP,
  icon: FileBarChart,
  description: "Overview, team, chats, campaigns and transcripts",
  keywords: "report pdf csv excel export transcripts team performance period",
  visible: (ctx) => ctx.can("team:supervise"),
  body: (ctx) => (
    <>
      <Lead>
        Click <Ui>Report</Ui> on Supervision. Pick a report, a period (up to <b>92 days</b>) and a line. Times are clinic time (Dubai).
      </Lead>
      <Shot name="reports" alt="The reports hub" />
      <Table
        head={["Report", "Download as", "Contains"]}
        rows={[
          ["Overview", "PDF", "Chats, response times, team and campaigns, plus any transcripts you choose"],
          ["Team performance", "PDF, CSV", "Per person: response-time bands, % within target, late replies, follow-ups set and cancelled, daily trend, busiest hours"],
          ["Chats", "PDF, Excel", "One row per chat with a message in the period, with its follow-up if one is set"],
          ...(ctx.can("campaign:read") ? [["Campaigns", "PDF, CSV", "Campaigns started in the period, with opt-outs up to 7 days after sending"]] : []),
          ["Transcripts", "PDF", "Full conversations you tick (up to 100 chats, 300 messages each)"],
        ]}
      />
      <Shot name="report-team" alt="The team performance report" />
      <Steps
        items={[
          <>Choose a period: <Ui>Today</Ui>, <Ui>Yesterday</Ui>, <Ui>This week</Ui> (from Monday), <Ui>Last 7 days</Ui>,{" "}
            <Ui>This month</Ui>, <Ui>Last month</Ui> or <Ui>Custom</Ui>.</>,
          <>For transcripts, use the quick picks (<Ui>Late & unanswered</Ui>, <Ui>None</Ui>, <Ui>All</Ui>) or search and tick chats.</>,
          <><Ui>Download PDF</Ui> opens the print dialog. Choose <b>Save as PDF</b>. Or use <Ui>Download CSV</Ui> / <Ui>Download Excel</Ui>.</>,
        ]}
      />
    </>
  ),
};

const dashboard: DocPage = {
  key: "dashboard",
  label: "Dashboard",
  group: GROUP,
  icon: LayoutDashboard,
  description: "Activity at a glance",
  keywords: "dashboard stats messages agents performance",
  // Marketing's Dashboard is the Marketing dashboard (its own page below).
  visible: (ctx) => ctx.can("stats:read") && !(ctx.can("stats:marketing") && !ctx.can("stats:team")),
  body: (ctx) => (
    <>
      <Who roles={rolesWith("stats:team")} />
      <Lead>The Dashboard sums up the current line: open and pending chats, messages today and this week, and new contacts.</Lead>
      <Shot name="dashboard" alt="The Dashboard" />
      <Bullets
        items={[
          <>A <b>Messages</b> chart for the last 7 days, incoming and outgoing.</>,
          <><b>Agent Performance</b>: each agent&apos;s status, assigned chats, messages (7 days) and average reply time.</>,
          <><b>Recent activity</b>: the latest entries from the audit log{ctx.can("audit:read") ? "." : ". It needs the audit permission, so for your role it stays empty."}</>,
          ...(ctx.can("stats:marketing")
            ? [<>The <Ui>Marketing</Ui> tab at the top opens the <DocLink to="marketing-dashboard">Marketing dashboard</DocLink>.</>]
            : []),
        ]}
      />
    </>
  ),
};

const marketingDashboard: DocPage = {
  key: "marketing-dashboard",
  label: "Marketing dashboard",
  group: GROUP,
  icon: Megaphone,
  description: "Campaign results, flows, audience and line health",
  keywords: "marketing dashboard funnel delivered read replied opt-outs flows audience performance reachable lists segments line health tier",
  visible: (ctx) => ctx.can("stats:marketing"),
  body: (ctx) => (
    <>
      <Who roles={rolesWith("stats:marketing")} />
      <Lead>
        {ctx.can("stats:team")
          ? <>The <Ui>Marketing</Ui> tab on the Dashboard shows how campaigns and flows did and who you can reach.</>
          : <>Your <Ui>Dashboard</Ui> is the Marketing dashboard: how campaigns and flows did, and who you can reach.</>}{" "}
        It shows no figures about individual staff.
      </Lead>
      <P>
        Pick a period at the top (<Ui>Today</Ui>, <Ui>7 days</Ui>, <Ui>30 days</Ui> or <Ui>Custom</Ui>, up to 92 days; days are Dubai
        days) and a WhatsApp line, or <Ui>All lines</Ui>. The ⓘ next to each heading says exactly how it is counted.
      </P>
      <Table
        head={["Section", "Shows"]}
        rows={[
          ["Needs attention", "Only when something needs you: campaigns waiting for approval, rejected back to draft, or paused (with the reason), and templates waiting at Meta, paused or rejected. As of now, whatever the period."],
          ["Campaign funnel", "For campaigns that started in the period: sent → delivered → read → replied, each as a share of sent, plus failed, skipped, still to send, opt-outs, and the top reasons people didn't get it."],
          ["Campaigns", "One row per campaign with the same figures. Click a column to sort; click a name to open the campaign (it switches to the campaign's line)."],
          ["Flows", "For flow runs that started in the period: completed, handed off to a person, dropped, and the buttons patients picked most."],
          ["Audience", "Contacts, new contacts, reachable and opted out (with new opt-outs), plus how many the frequency limit would skip right now when a limit is set. Below, Audience performance groups the period's campaigns by who they went to (a segment, a list, several lists together, or picked contacts) with sent, replied %, opt-out %, failed/skipped and when it was last sent, so you can see which lists and segments respond best. Campaigns created before this was recorded show as Picked contacts."],
          ["Line health", "For each active line: quality rating and status from Meta, how much of the 24-hour messaging limit was used, and templates waiting, paused or rejected."],
        ]}
      />
      <Callout>
        <b>Opt-outs from campaigns</b> are patients who opted out of the campaign&apos;s line within 7 days after it reached them, or who
        answered the campaign with STOP. Each counts once, for that campaign or the latest one before it. <b>Dropped</b> flow runs got
        no answer within 24 hours, were stopped, or sat idle for over an hour without finishing.
      </Callout>
    </>
  ),
};

const health: DocPage = {
  key: "number-health",
  label: "Number Health",
  group: GROUP,
  icon: Activity,
  description: "Quality rating, status and messaging limit from Meta",
  keywords: "number health quality rating green yellow red tier messaging limit flagged restricted banned",
  visible: (ctx) => ctx.can("number:health"),
  body: () => (
    <>
      <Lead>Number Health shows what Meta thinks of the current line. Check it before a big campaign.</Lead>
      <Table
        head={["Status", "Meaning"]}
        rows={[
          ["Connected", "Sending normally"],
          ["Flagged", "Quality dropped; the line is heading for a lower messaging limit"],
          ["Restricted", "New outgoing conversations are blocked for 24 hours. Replies to patients who wrote in still work."],
          ["Banned", "The line can't send. An appeal through Meta is needed."],
        ]}
      />
      <Bullets
        items={[
          <><b>Quality rating</b>: High (green), Medium (yellow), Low (red). It&apos;s driven by blocks and reports from patients.</>,
          <><b>Messaging limit</b>: how many different people the line can start conversations with in any 24 hours (250 → 1,000 →
            2,000 → 10,000 → 100,000 → Unlimited). The current tier is marked <b>Current</b>.</>,
          <>The table at the bottom lists every number on the WhatsApp account. <Ui>Refresh</Ui> reloads from Meta.</>,
        ]}
      />
      <Callout tone="warn">
        Quality is also checked every 30 minutes. A drop can pause campaigns automatically. See{" "}
        <DocLink to="campaign-rules">Sending rules</DocLink>.
      </Callout>
    </>
  ),
};

const audit: DocPage = {
  key: "audit",
  label: "Audit log",
  group: GROUP,
  icon: ClipboardList,
  description: "Who did what, and when",
  keywords: "audit log history actions security who changed",
  visible: (ctx) => ctx.can("audit:read"),
  body: () => (
    <>
      <Who roles={rolesWith("audit:read")} />
      <Lead>
        The audit log records sign-ins, changes to users, chats, contacts, campaigns, templates, settings and more: who did it, to
        what, and when.
      </Lead>
      <Bullets
        items={[
          <>20 rows at a time; <Ui>Load more</Ui> for older ones. Hover <b>Details</b> to see everything recorded.</>,
          <>Type in <Ui>Filter by action...</Ui> to narrow it: for example <Code>auth.login</Code>, <Code>CAMPAIGN_APPROVED</Code>,{" "}
            <Code>user.</Code>, <Code>CUSTOMER_OPTED_OUT</Code>.</>,
          <>Phone numbers are masked to their last 4 digits.</>,
        ]}
      />
      <Table
        head={["Area", "Actions (examples)"]}
        rows={[
          ["Sign-in", "auth.login · auth.login_failed · auth.logout"],
          ["Users", "user.created · user.updated · user.password_reset · user.handed_over"],
          ["Chats", "conversation.assigned · conversation.outcome_set · message.deleted"],
          ["Contacts", "customer.created · customer.imported · CUSTOMER_OPTED_OUT"],
          ["Campaigns", "CAMPAIGN_SUBMITTED · CAMPAIGN_APPROVED · CAMPAIGN_REJECTED · CAMPAIGN_PAUSED"],
          ["Settings and lines", "SETTINGS_UPDATED · NUMBER_CREATED · NUMBER_QUALITY_DROPPED"],
        ]}
      />
    </>
  ),
};

export const oversightPages: DocPage[] = [supervision, live, reports, dashboard, marketingDashboard, health, audit];
