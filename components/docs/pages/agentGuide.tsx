"use client";

import { BookOpen } from "lucide-react";
import type { DocPage } from "../model";
import { Bilingual, Callout, H, Kbd, Lead, P, Steps, Ui, type DocLang as Lang } from "../primitives";
import { AnnotatedShot, type Note, type T } from "../guideKit";

// The agent's quick guide: the screen and the inbox, in English or Arabic.
// Screenshots carry numbered arrows drawn over them, so one image serves both
// languages; the numbered list under each one says the same thing in full.

const INBOX_NOTES: Note[] = [
  {
    x: 20.6, y: 23.9, lx: 30, ly: 3.2,
    label: { en: "The lists", ar: "القوائم" },
    more: {
      en: "My chats: the patients given to you. Waiting: patients with no agent yet; you can see them but not open them. After 24 hours without an answer they leave this list and a supervisor takes care of them. Browsing: patients who only tapped buttons. Follow-ups: the ones you set a date for. All: every chat on this line.",
      ar: "My chats: المرضى الذين أُسندوا إليك. Waiting: مرضى ليس لهم موظف بعد؛ تراهم ولا تستطيع فتح محادثاتهم. بعد 24 ساعة دون رد يخرجون من هذه القائمة ويتولى المشرف أمرهم. Browsing: مرضى ضغطوا على الأزرار فقط. Follow-ups: من حددت لهم موعد متابعة. All: كل محادثات هذا الرقم.",
    },
  },
  {
    x: 22, y: 38.5, lx: 36, ly: 47,
    label: { en: "Longest wait first", ar: "الأطول انتظاراً أولاً" },
    more: {
      en: "Under Needs reply, answer from the top: that patient has waited the longest. A green number means unread messages. Patient quiet, lower down, are the ones you already answered.",
      ar: "تحت Needs reply ابدأ من الأعلى: صاحب المحادثة الأولى هو الأطول انتظاراً. الرقم الأخضر يعني رسائل غير مقروءة. وتحتها Patient quiet: من رددت عليهم بالفعل.",
    },
  },
  {
    x: 55, y: 43.8, lx: 55, ly: 54,
    label: { en: "What they did first", ar: "ماذا فعل المريض أولاً" },
    more: {
      en: "For patients who came from a campaign: every button they tapped, with its time, and when they asked for an agent. It folds to one line after you reply; click it to open it again.",
      ar: "للمرضى القادمين من حملة: كل زر ضغطوا عليه ووقته، ومتى طلبوا موظفاً. يُطوى في سطر واحد بعد ردك، واضغط عليه لفتحه من جديد.",
    },
  },
  {
    x: 41.8, y: 78, lx: 57, ly: 76.5,
    label: { en: "Patient's messages", ar: "رسائل المريض" },
    more: {
      en: "The patient's messages and taps are here, on the left, in white.",
      ar: "رسائل المريض وضغطاته تظهر هنا على اليسار باللون الأبيض.",
    },
  },
  {
    x: 78.3, y: 73, lx: 64, ly: 65,
    label: { en: "The app's answers", ar: "ردود التطبيق" },
    more: {
      en: "Automatic answers are blue and marked Automation. Your team's replies are green, with the sender's name above.",
      ar: "الردود الآلية باللون الأزرق وعليها كلمة Automation. ردود الفريق باللون الأخضر واسم المرسل فوقها.",
    },
  },
  {
    x: 50, y: 94.8, lx: 53, ly: 87,
    label: { en: "Type your reply here", ar: "اكتب ردك هنا" },
    more: {
      en: "Write your message, then press Send or Enter. Shift + Enter starts a new line.",
      ar: "اكتب رسالتك ثم اضغط Send أو Enter. للانتقال إلى سطر جديد اضغط Shift + Enter.",
    },
  },
  {
    x: 49.8, y: 9.6, lx: 60, ly: 8.5,
    label: { en: "Patient details", ar: "بيانات المريض" },
    more: {
      en: "Click the patient's name to see their details, notes and earlier chats.",
      ar: "اضغط على اسم المريض لعرض بياناته وملاحظاته ومحادثاته السابقة.",
    },
  },
  {
    x: 83.7, y: 11, lx: 77, ly: 20,
    label: { en: "Who owns the chat", ar: "صاحب المحادثة" },
    more: {
      en: "The agent this chat belongs to. Click it to give the chat to a colleague.",
      ar: "الموظف المسؤول عن المحادثة. اضغط عليه لإعطاء المحادثة لزميل.",
    },
  },
  {
    x: 92, y: 11.2, lx: 89, ly: 29,
    label: { en: "Finished? Resolve", ar: "انتهيت؟ Resolve" },
    more: {
      en: "The chat leaves your list. If the patient writes again, the chat opens again for an agent who is online.",
      ar: "تخرج المحادثة من قائمتك. وإذا كتب المريض من جديد تُفتح مرة أخرى لموظف متصل.",
    },
  },
  {
    x: 84, y: 3, lx: 64, ly: 3.2,
    label: { en: "Your WhatsApp line", ar: "رقم واتساب" },
    more: {
      en: "The WhatsApp number you're answering on. Chats on another number are under that number.",
      ar: "رقم واتساب الذي ترد منه. محادثات الأرقام الأخرى تظهر عند اختيار ذلك الرقم.",
    },
  },
];

const WAITING_NOTES: Note[] = [
  {
    x: 16.4, y: 61.7, lx: 46, ly: 72,
    label: { en: "Who is waiting, and why", ar: "من ينتظر ولماذا" },
    more: {
      en: "Asked for an agent, New (never answered), Came back (wrote again after their chat was resolved), or their agent is offline. The messages stay hidden.",
      ar: "طلب موظفاً، أو New (لم يُرد عليه بعد)، أو Came back (كتب من جديد بعد إنهاء محادثته)، أو موظفه غير متصل. أما الرسائل فلا تظهر.",
    },
  },
  {
    x: 28.4, y: 51.7, lx: 46, ly: 42,
    label: { en: "How long they've waited", ar: "مدة الانتظار" },
    more: {
      en: "The newest is at the top. They are given out the other way round: whoever has waited longest goes first.",
      ar: "الأحدث في الأعلى. أما التوزيع فبالعكس: من انتظر أطول يُسند أولاً.",
    },
  },
];

const SAVED_NOTES: Note[] = [
  {
    x: 48, y: 62, lx: 58, ly: 53,
    label: { en: "Saved replies", ar: "الردود الجاهزة" },
    more: {
      en: "Type / in the message box to see them. Use ↑ ↓ to choose and Enter to insert, or keep typing to search.",
      ar: "اكتب / في خانة الرسالة لتظهر. استخدم ↑ ↓ للاختيار ثم Enter للإضافة، أو تابع الكتابة للبحث.",
    },
  },
  {
    x: 81.2, y: 95, lx: 92, ly: 82,
    label: { en: "Or click here", ar: "أو اضغط هنا" },
    more: {
      en: "The same list, for when you don't remember a shortcut.",
      ar: "نفس القائمة، إذا لم تتذكر الاختصار.",
    },
  },
];

const CLOSED_NOTES: Note[] = [
  {
    x: 14.3, y: 79.4, lx: 15, ly: 88,
    label: { en: "Window closed", ar: "Window closed" },
    more: {
      en: "The patient's last message was more than 24 hours ago.",
      ar: "آخر رسالة من المريض كانت قبل أكثر من 24 ساعة.",
    },
  },
  {
    x: 42, y: 96, lx: 44, ly: 80,
    label: { en: "Can't type a message", ar: "لا يمكن كتابة رسالة" },
    more: {
      en: "WhatsApp doesn't allow normal messages after 24 hours.",
      ar: "واتساب لا يسمح بالرسائل العادية بعد مرور 24 ساعة.",
    },
  },
  {
    x: 88.6, y: 93.6, lx: 82, ly: 80,
    label: { en: "Send a Template", ar: "أرسل Template" },
    more: {
      en: "Pick an approved template to restart the chat. When the patient replies, you can write normally again.",
      ar: "اختر قالباً معتمداً لإعادة فتح المحادثة. عندما يرد المريض يمكنك الكتابة بشكل عادي مرة أخرى.",
    },
  },
];

const TEXT = {
  lead: {
    en: "Everything you need to answer patients on WhatsApp: where the chats are, where the messages are, and how to reply.",
    ar: "كل ما تحتاجه للرد على المرضى عبر واتساب: أين تجد المحادثات، وأين تظهر الرسائل، وكيف ترد.",
  },
  screen: { en: "The screen", ar: "الشاشة" },
  answer: { en: "Answering a patient", ar: "الرد على مريض" },
  steps: [
    { en: "Stay Online. Patients are given to you, with a card and a sound, and they show in My chats. Start at the top: that patient has waited the longest.", ar: "ابقَ Online. تُسند إليك المحادثات مع بطاقة وصوت تنبيه، وتظهر في My chats. ابدأ من الأعلى: صاحب المحادثة الأولى هو الأطول انتظاراً." },
    { en: "If they came from a campaign, read the bar at the top of the chat first. It shows every button they tapped and when they asked for an agent.", ar: "إذا جاء المريض من حملة، اقرأ أولاً الشريط أعلى المحادثة. يعرض كل زر ضغط عليه ومتى طلب موظفاً." },
    { en: "Type your reply and press Send. Don't leave a new patient unanswered: after 15 minutes the chat goes to another agent who is online. Once you have answered, it stays yours.", ar: "اكتب ردك واضغط Send. لا تترك مريضاً جديداً بلا رد: بعد 15 دقيقة تنتقل المحادثة إلى موظف آخر متصل. وبعد أن ترد تبقى المحادثة لك." },
    { en: "Go on to the next patient. Keep as many chats open as you need: whoever writes back moves to Needs reply at the top of My chats.", ar: "انتقل إلى المريض التالي. افتح أي عدد من المحادثات: من يرد عليك ينتقل إلى Needs reply أعلى My chats." },
    { en: "Finished with a patient? Press Resolve in the chat. For several at once, tick them in My chats and press Resolve at the bottom. If one writes again, the chat opens again for an agent who is online.", ar: "انتهيت مع مريض؟ اضغط Resolve في المحادثة. ولإنهاء عدة محادثات معاً، ضع علامة عليها في My chats واضغط Resolve في الأسفل. وإذا كتب المريض من جديد تُفتح المحادثة مرة أخرى لموظف متصل." },
    { en: "Nobody waiting for you? Open Browsing and write to patients who were looking at something you can help with. Your first message makes the chat yours.", ar: "لا أحد ينتظر ردك؟ افتح Browsing وراسل المرضى الذين كانوا يتصفحون شيئاً يمكنك مساعدتهم فيه. أول رسالة ترسلها تجعل المحادثة لك." },
  ],
  breakTitle: { en: "Going on a break?", ar: "ستأخذ استراحة؟" },
  break: {
    en: "Click your initials at the bottom left and choose On break. No new patients are given to you until you are Online again.",
    ar: "اضغط على الأحرف الأولى من اسمك في الأسفل على اليسار واختر On break. لن تُسند إليك محادثات جديدة حتى تعود Online.",
  },
  list: { en: "Patients in Waiting", ar: "المرضى في Waiting" },
  listText: {
    en: "These patients have no agent yet. You can see who they are, but you can't open their chats. A chat opens for the agent it is given to, automatically or by a supervisor, and then it is in that agent's My chats.",
    ar: "هؤلاء المرضى ليس لهم موظف بعد. يمكنك رؤية من هم، لكن لا يمكنك فتح محادثاتهم. تُفتح المحادثة للموظف الذي تُسند إليه، تلقائياً أو من المشرف، وتظهر عنده في My chats.",
  },
  waiting: {
    en: "The timer under a chat shows how long the patient has been waiting for a reply: grey, then amber after 15 minutes, red after 30.",
    ar: "المؤقت تحت المحادثة يوضح مدة انتظار المريض للرد: رمادي، ثم برتقالي بعد 15 دقيقة، ثم أحمر بعد 30 دقيقة.",
  },
  waitingTitle: { en: "Waiting timer", ar: "مؤقت الانتظار" },
  saved: { en: "Saved replies", ar: "الردود الجاهزة" },
  savedText: {
    en: "Ready-made answers for common questions, like opening hours or prices. The reply goes into the box with the patient's name filled in. Check it, change it if needed, then press Send — nothing is sent by itself.",
    ar: "إجابات جاهزة للأسئلة المتكررة مثل مواعيد العمل أو الأسعار. يُضاف الرد إلى خانة الكتابة مع اسم المريض. راجعه وعدّله إن لزم ثم اضغط Send — لا يُرسل أي شيء تلقائياً.",
  },
  closed: { en: "After 24 hours: the window is closed", ar: "بعد 24 ساعة: انتهاء مهلة المحادثة" },
  closedText: {
    en: "WhatsApp lets you write freely only within 24 hours of the patient's last message. After that, you can only send an approved template.",
    ar: "يسمح واتساب بالكتابة بحرية خلال 24 ساعة فقط من آخر رسالة للمريض. بعد ذلك يمكنك إرسال قالب معتمد فقط.",
  },
  arabicTitle: { en: "Arabic messages", ar: "الرسائل العربية" },
  arabic: {
    en: "Arabic text reads right-to-left by itself, in chats and in the box you type in.",
    ar: "النص العربي يُعرض من اليمين إلى اليسار تلقائياً، في المحادثات وفي خانة الكتابة.",
  },
};

function AgentGuide({ lang }: { lang: Lang }) {
  const t = (x: T) => x[lang];

  return (
    <>
      <Lead>{t(TEXT.lead)}</Lead>

      <H>{t(TEXT.screen)}</H>
      <AnnotatedShot name="guide-inbox" alt="The inbox with a chat open" notes={INBOX_NOTES} lang={lang} />

      <H>{t(TEXT.answer)}</H>
      <Steps items={TEXT.steps.map(t)} />
      <Callout tone="tip" title={t(TEXT.waitingTitle)}>{t(TEXT.waiting)}</Callout>
      <Callout tone="note" title={t(TEXT.breakTitle)}>{t(TEXT.break)}</Callout>

      <H>{t(TEXT.list)}</H>
      <P>{t(TEXT.listText)}</P>
      <AnnotatedShot name="guide-waiting" alt="The Waiting tab as an agent sees it" notes={WAITING_NOTES} lang={lang} />

      <H>{t(TEXT.saved)}</H>
      <P>{t(TEXT.savedText)}</P>
      <AnnotatedShot name="guide-saved-replies" alt="The saved replies list above the message box" notes={SAVED_NOTES} lang={lang} />

      <H>{t(TEXT.closed)}</H>
      <P>{t(TEXT.closedText)}</P>
      <AnnotatedShot name="guide-window-closed" alt="A chat whose 24-hour window has closed" notes={CLOSED_NOTES} lang={lang} />

      <Callout tone="note" title={t(TEXT.arabicTitle)}>{t(TEXT.arabic)}</Callout>
      <P>
        <Kbd>Enter</Kbd> <Ui>Send</Ui> · <Kbd>Shift</Kbd> + <Kbd>Enter</Kbd> {lang === "ar" ? "سطر جديد" : "new line"} · <Kbd>/</Kbd>{" "}
        {lang === "ar" ? "الردود الجاهزة" : "saved replies"}
      </P>
    </>
  );
}

const agentGuide: DocPage = {
  key: "agent-guide",
  label: "Agent guide · دليل الموظف",
  group: "Getting started",
  icon: BookOpen,
  description: "The screen and the inbox, in English and Arabic",
  keywords: "agent quick start arabic عربي inbox chats reply saved replies window closed template",
  // The first page for the people who answer chats (agents, supervisors);
  // admins see it by previewing one of those roles.
  visible: (ctx) => ctx.can("conversation:write") && !ctx.can("settings:write"),
  body: () => <Bilingual>{(_t, lang) => <AgentGuide lang={lang} />}</Bilingual>,
};

export const agentGuidePages: DocPage[] = [agentGuide];
