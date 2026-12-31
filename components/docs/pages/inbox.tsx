import { Bell, CalendarClock, Clock, Contact, Inbox, MessageSquareText, Ban, UserCheck } from "lucide-react";
import { rolesWith, type DocCtx, type DocPage } from "../model";
import { Bilingual, Bullets, Callout, DocLink, H, Kbd, Lead, P, Shot, Steps, Table, Ui, Who } from "../primitives";

// The inbox pages are in English and Arabic, like the agent guide: these are
// the pages the people answering patients read. Button and tab names stay in
// English (<Ui>) because that's how they appear in the app.

const GROUP = "Inbox";
const inboxUser = (ctx: DocCtx) => ctx.can("conversation:write");

const inbox: DocPage = {
  key: "inbox",
  label: "The inbox",
  group: GROUP,
  icon: Inbox,
  description: "Tabs, filters and what each chat row tells you",
  keywords: "chats conversations waiting my chats browsing follow-ups filters resolve tick journey search المحادثات",
  visible: inboxUser,
  body: (ctx) => (
    <Bilingual>
      {(t) => (
        <>
          <Who roles={rolesWith("conversation:write")} />
          <Lead>
            {t(
              ctx.can("team:supervise")
                ? "The inbox opens on Waiting: the patients who need a person and have none, the newest first. Click a chat to open it on the right."
                : "The inbox opens on My chats: the patients given to you, the longest wait first. Click a chat to open it on the right.",
              ctx.can("team:supervise")
                ? "يفتح صندوق المحادثات على تبويب Waiting: المرضى الذين يحتاجون إلى موظف وليس لهم أحد، الأحدث أولاً. اضغط على أي محادثة لفتحها على اليمين."
                : "يفتح صندوق المحادثات على تبويب My chats: المرضى الذين أُسندوا إليك، الأطول انتظاراً أولاً. اضغط على أي محادثة لفتحها على اليمين.",
            )}
          </Lead>
          <Shot name={ctx.role === "AGENT" ? "agent-inbox" : "inbox"} alt={t("The inbox", "صندوق المحادثات")} />
          <H>{t("Tabs", "التبويبات")}</H>
          <Table
            head={[t("Tab", "التبويب"), t("Shows", "يعرض")]}
            rows={[
              [<Ui key="t">Waiting</Ui>, t(
                `Patients who need a reply and have no agent, or whose agent is offline${ctx.can("team:supervise") ? "" : ", and who last wrote less than 24 hours ago"}. The newest is first. ${ctx.can("team:supervise")
                  ? "The ones past 24 hours are here too, marked Window closed. Agents see this list without those, and can't open the chats: assign them on Supervision."
                  : "You can see who they are, but the chats open only for the agent they are given to."}`,
                `مرضى ينتظرون الرد وليس لهم موظف، أو موظفهم غير متصل${ctx.can("team:supervise") ? "" : "، وآخر رسالة منهم قبل أقل من 24 ساعة"}. الأحدث أولاً. ${ctx.can("team:supervise")
                  ? "ومن مرّت عليهم 24 ساعة يظهرون هنا أيضاً بعلامة Window closed. يرى الموظفون القائمة من دونهم ولا يستطيعون فتح محادثاتها: أسندها من صفحة Supervision."
                  : "يمكنك رؤية من هم، لكن المحادثة تُفتح فقط للموظف الذي تُسند إليه."}`,
              )],
              [<Ui key="t">After 24h</Ui>, t(
                `The same patients, once 24 hours have passed since their last message. WhatsApp then allows only a template. ${ctx.can("team:supervise")
                  ? "Nobody gets these automatically: send a template, assign them, or resolve them."
                  : "A supervisor takes care of them."}`,
                `نفس المرضى بعد مرور 24 ساعة على آخر رسالة منهم. عندها يسمح WhatsApp بإرسال قالب فقط. ${ctx.can("team:supervise")
                  ? "لا تُسند تلقائياً لأحد: أرسل قالباً، أو أسندها، أو أنهها."
                  : "يتولى المشرف أمرهم."}`,
              )],
              ...(ctx.role === "ADMIN"
                ? []
                : [[<Ui key="t">My chats</Ui>, t(
                    "Your open chats. Needs reply is on top; Patient quiet is below: you answered and they haven't written back.",
                    "محادثاتك المفتوحة. في الأعلى Needs reply (تحتاج ردك)، وتحتها Patient quiet: رددت عليهم ولم يكتبوا بعد.",
                  )]]),
              [<Ui key="t">Browsing</Ui>, t(
                "Patients who only tapped buttons in a campaign and asked for nobody. Each row shows what interested them, so you can write to them when nobody is waiting for you.",
                "مرضى ضغطوا على أزرار الحملة فقط ولم يطلبوا أحداً. يظهر في كل سطر ما يهمهم، لتراسلهم عندما لا ينتظر أحد ردك.",
              )],
              [<Ui key="t">Follow-ups</Ui>, t(
                "Chats with a follow-up set, soonest first. The red badge counts the ones due now.",
                "محادثات عليها متابعة، الأقرب موعداً أولاً. الرقم الأحمر يعدّ المتابعات المستحقة الآن.",
              )],
              [<Ui key="t">All</Ui>, ctx.role === "ADMIN"
                ? t(
                    "Every chat on the line, newest first, resolved ones too. Admins answer patients but chats are never theirs, so they have no My chats.",
                    "كل المحادثات على هذا الرقم، الأحدث أولاً، وحتى المنتهية منها. مدير النظام يرد على المرضى لكن المحادثات لا تُسند إليه، لذلك لا يوجد لديه My chats.",
                  )
                : t(
                    "Every chat on the line, newest first, resolved ones too. Each row says whose chat it is.",
                    "كل المحادثات على هذا الرقم، الأحدث أولاً، وحتى المنتهية منها. يوضح كل سطر لمن المحادثة.",
                  )],
            ]}
          />
          <P>
            {t(
              <>Filters sit under the tabs. In <Ui>Waiting</Ui>: why they’re waiting (asked for an agent, new, came back), how long, which
                campaign, and <Ui>Closing soon</Ui> for chats whose 24 hours are almost over. In <Ui>Browsing</Ui>: interest, last tap,
                campaign, and <Ui>Can write now</Ui>. The search box looks through every chat on the line, whatever tab it’s in, resolved
                ones too.</>,
              <>الفلاتر تحت التبويبات. في <Ui>Waiting</Ui>: سبب الانتظار (طلب موظفاً، جديد، عاد من جديد)، ومدة الانتظار، والحملة، و{" "}
                <Ui>Closing soon</Ui> للمحادثات التي أوشكت مهلة الـ 24 ساعة فيها على الانتهاء. وفي <Ui>Browsing</Ui>: الاهتمام، وآخر ضغطة،
                والحملة، و <Ui>Can write now</Ui>. خانة البحث تبحث في كل محادثات الرقم في أي تبويب، وحتى المنتهية منها.</>,
            )}
          </P>
          <H>{t("Reading a chat row", "قراءة سطر المحادثة")}</H>
          <Bullets
            items={[
              t(
                <>The <b>name</b> (or number), the time of the last message and a preview. <b>&ldquo;You:&rdquo;</b> means someone on the
                  team wrote last. A <b>⚡</b> means an automation (a flow) wrote last.</>,
                <><b>الاسم</b> (أو الرقم)، ووقت آخر رسالة، ومعاينة لها. <b>&ldquo;You:&rdquo;</b> تعني أن أحد أفراد الفريق كتب آخر
                  رسالة، و <b>⚡</b> تعني أن آخر رسالة أرسلها رد آلي (Flow).</>,
              ),
              t(<>A green <b>number bubble</b> counts unread messages.</>, <><b>الرقم الأخضر</b> يعدّ الرسائل غير المقروءة.</>),
              t(
                <><b>Waiting</b> timer: how long the patient has waited for a reply. Grey under 15 minutes,{" "}
                  <span className="text-amber-600 font-semibold">amber from 15</span>, <span className="text-red-600 font-semibold">red
                  from 30</span>.</>,
                <><b>مؤقت الانتظار</b>: المدة التي ينتظرها المريض للرد. رمادي أقل من 15 دقيقة،{" "}
                  <span className="text-amber-600 font-semibold">برتقالي من 15 دقيقة</span>، و{" "}
                  <span className="text-red-600 font-semibold">أحمر من 30 دقيقة</span>.</>,
              ),
              t(
                <>In Waiting, <b>why they’re there</b>: Asked for an agent, New, Came back, or “Omar is offline” when their agent isn’t
                  here. The green label is what they were looking at.</>,
                <>في Waiting يظهر <b>سبب وجودهم</b>: Asked for an agent (طلب موظفاً)، أو New (جديد)، أو Came back (عاد من جديد)، أو مثلاً
                  “Omar is offline” إذا كان موظفهم غير متصل. والعلامة الخضراء هي ما كانوا يتصفحونه.</>,
              ),
              t(
                <><b>Tapped: …</b> in My chats means the patient pressed a campaign button after your last reply. The app answered the tap;
                  the chat is still yours.</>,
                <><b>Tapped: …</b> في My chats تعني أن المريض ضغط على زر في الحملة بعد آخر رد منك. التطبيق رد على الضغطة، والمحادثة ما زالت لك.</>,
              ),
              t(
                <>A red row with <b>Window closed</b>: the patient last wrote more than 24 hours ago. Only templates can be sent. See{" "}
                  <DocLink to="window">The 24-hour window</DocLink>.</>,
                <>سطر أحمر مكتوب عليه <b>Window closed</b>: آخر رسالة من المريض كانت قبل أكثر من 24 ساعة، ولا يمكن إرسال إلا قوالب
                  معتمدة. راجع <DocLink to="window">مهلة الـ 24 ساعة</DocLink>.</>,
              ),
              t(
                <>A <b>Follow up</b> chip when a follow-up is set. It turns red once it&apos;s due.</>,
                <>شارة <b>Follow up</b> عند وجود متابعة، وتتحول إلى الأحمر عند حلول موعدها.</>,
              ),
            ]}
          />
          <Callout tone="tip">
            {t(
              "Drag the edge of the chat list to make it wider (up to 30% of the window). Double-click the edge to reset it.",
              "اسحب حافة قائمة المحادثات لتوسيعها (حتى 30% من الشاشة). انقر مرتين على الحافة لإرجاعها كما كانت.",
            )}
          </Callout>
          <H>{t("Searching messages", "البحث في الرسائل")}</H>
          <P>
            {t(
              <>To find a message by its text across every chat on the line, open <b>/search</b>. It shows the 20 most recent matches,
                each with a link to its conversation. To search inside one chat, use <Ui>Search</Ui> in its contact panel.</>,
              <>للبحث عن رسالة بنصّها في كل محادثات الرقم، افتح صفحة <b>/search</b>. تعرض آخر 20 نتيجة، ولكل نتيجة رابط لمحادثتها.
                وللبحث داخل محادثة واحدة استخدم <Ui>Search</Ui> في لوحة بيانات المريض.</>,
            )}
          </P>
        </>
      )}
    </Bilingual>
  ),
};

const chatting: DocPage = {
  key: "chatting",
  label: "Replying to patients",
  group: GROUP,
  icon: MessageSquareText,
  description: "Text, saved replies, files, what patients send, message status",
  keywords:
    "send message reply media image pdf attach emoji saved replies slash / voice note location sticker reaction copy quote ticks read delivered viewing typing seen by take over الرد الردود الجاهزة",
  visible: inboxUser,
  body: (ctx) => (
    <Bilingual>
      {(t) => (
        <>
          <Who roles={rolesWith("message:send")} />
          <Lead>
            {t(
              <>Open a chat from the inbox. The header shows the patient, their follow-up and who owns the chat.</>,
              <>افتح المحادثة من صندوق المحادثات. يعرض أعلى المحادثة اسم المريض والمتابعة وصاحب المحادثة.</>,
            )}
          </Lead>
          <H>{t("What they did before asking", "ماذا فعل المريض قبل أن يطلب موظفاً")}</H>
          <P>
            {t(
              <>When a patient came from a campaign, a bar at the top of the chat shows their journey: the campaign they got, every button
                they tapped with its time, what they answered, and when they asked for an agent. It’s open while they wait and folds to one
                line after you reply. Read it first, so you don’t ask what they already told us.</>,
              <>إذا جاء المريض من حملة، يظهر شريط أعلى المحادثة فيه رحلته: الحملة التي وصلته، وكل زر ضغط عليه ووقته، وإجاباته، ومتى طلب
                موظفاً. يبقى الشريط مفتوحاً أثناء انتظاره ويُطوى في سطر واحد بعد ردك. اقرأه أولاً حتى لا تسأله عما أخبرنا به.</>,
            )}
          </P>
          <Shot name="chat" alt={t("An open conversation", "محادثة مفتوحة")} />

          <H>{t("Sending text", "إرسال رسالة نصية")}</H>
          <Bullets
            items={[
              t(
                <>Type in <Ui>Type a message...</Ui> and press <Kbd>Enter</Kbd> (or click <Ui>Send</Ui>). <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd>{" "}
                  adds a new line.</>,
                <>اكتب في خانة <Ui>Type a message...</Ui> ثم اضغط <Kbd>Enter</Kbd> (أو <Ui>Send</Ui>). للانتقال إلى سطر جديد اضغط{" "}
                  <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd>.</>,
              ),
              t(<>The smiley button opens the emoji picker.</>, <>زر الوجه المبتسم يفتح قائمة الإيموجي.</>),
              t(
                <>WhatsApp formatting works: <b>*bold*</b>, <i>_italic_</i>, <s>~strike~</s>. The chat shows it the way the patient sees it.</>,
                <>تنسيق واتساب يعمل: <b>*عريض*</b> و <i>_مائل_</i> و <s>~يتوسطه خط~</s>. تظهر الرسالة في المحادثة كما يراها المريض.</>,
              ),
              t(
                <>Arabic text reads right-to-left by itself, in the chat and in the box you type in.</>,
                <>النص العربي يُعرض من اليمين إلى اليسار تلقائياً، في المحادثة وفي خانة الكتابة.</>,
              ),
              t(
                <>While you type, the patient sees WhatsApp&apos;s &ldquo;typing…&rdquo;. A double click or a double <Kbd>Enter</Kbd> still
                  sends the message only once.</>,
                <>أثناء الكتابة يرى المريض &ldquo;يكتب…&rdquo; في واتساب. الضغط مرتين على Send أو <Kbd>Enter</Kbd> يرسل الرسالة مرة
                  واحدة فقط.</>,
              ),
            ]}
          />

          {ctx.can("saved_reply:read") && (
            <>
              <H>{t("Saved replies", "الردود الجاهزة")}</H>
              <P>
                {t(
                  <>Ready-made answers for common questions, such as opening hours or prices. Type <Kbd>/</Kbd> in the message box, or
                    click the speech-bubble button next to the emoji button.</>,
                  <>إجابات جاهزة للأسئلة المتكررة مثل مواعيد العمل أو الأسعار. اكتب <Kbd>/</Kbd> في خانة الرسالة، أو اضغط زر فقاعة
                    الكلام بجانب زر الإيموجي.</>,
                )}
              </P>
              <Steps
                items={[
                  t(
                    <>Keep typing after the <Kbd>/</Kbd> to search, for example <b>/hours</b>.</>,
                    <>تابع الكتابة بعد <Kbd>/</Kbd> للبحث، مثلاً <b>/hours</b>.</>,
                  ),
                  t(
                    <>Use <Kbd>↑</Kbd> <Kbd>↓</Kbd> to choose, and <Kbd>Enter</Kbd> or <Kbd>Tab</Kbd> to insert it. <Kbd>Esc</Kbd> closes
                      the list.</>,
                    <>استخدم <Kbd>↑</Kbd> <Kbd>↓</Kbd> للاختيار، ثم <Kbd>Enter</Kbd> أو <Kbd>Tab</Kbd> للإضافة. <Kbd>Esc</Kbd> يغلق
                      القائمة.</>,
                  ),
                  t(
                    <>The reply goes into the box with the patient&apos;s name filled in. Check it, change it if needed, then press{" "}
                      <Ui>Send</Ui>.</>,
                    <>يُضاف الرد إلى خانة الكتابة مع اسم المريض. راجعه وعدّله إن لزم، ثم اضغط <Ui>Send</Ui>.</>,
                  ),
                ]}
              />
              <Callout tone="note">
                {t(
                  <>Nothing is sent by itself: a saved reply only fills the box. {ctx.can("saved_reply:write")
                    ? <>You can add and edit saved replies in <b>Patient Messages</b>.</>
                    : <>Supervisors and admins write the saved replies.</>}</>,
                  <>لا يُرسل أي شيء تلقائياً: الرد الجاهز يملأ خانة الكتابة فقط. {ctx.can("saved_reply:write")
                    ? <>يمكنك إضافة الردود الجاهزة وتعديلها من صفحة <b>Patient Messages</b>.</>
                    : <>المشرفون ومديرو النظام هم من يكتبون الردود الجاهزة.</>}</>,
                )}
              </Callout>
              <Shot name="guide-saved-replies" alt={t("The saved replies list above the message box", "قائمة الردود الجاهزة فوق خانة الكتابة")} />
            </>
          )}

          <H>{t("Sending files", "إرسال الملفات")}</H>
          <Steps
            items={[
              t(
                <>Click the paperclip, or drag files onto the chat (you&apos;ll see <b>Drop files to send</b>).</>,
                <>اضغط على مشبك الورق، أو اسحب الملفات إلى المحادثة (ستظهر عبارة <b>Drop files to send</b>).</>,
              ),
              t(
                <>In the preview, add an optional caption for each file. Use <b>+</b> to add more files and <b>×</b> to remove one.</>,
                <>في المعاينة، أضف تعليقاً لكل ملف إن أردت. استخدم <b>+</b> لإضافة ملفات أخرى و <b>×</b> لحذف ملف.</>,
              ),
              t(
                <>Click send. Each caption goes out as a short text just before its file.</>,
                <>اضغط إرسال. يُرسل كل تعليق كرسالة نصية قصيرة قبل ملفه مباشرة.</>,
              ),
            ]}
          />
          <P>
            {t(
              <>Allowed: images, MP4/3GPP video, audio, PDF, Word and Excel, up to <b>16 MB</b> per file.</>,
              <>المسموح: الصور، والفيديو بصيغة MP4/3GPP، والصوت، وملفات PDF و Word و Excel، بحد أقصى <b>16 ميغابايت</b> للملف.</>,
            )}
          </P>

          <H>{t("What patients can send you", "ما يمكن أن يرسله المريض")}</H>
          <Table
            head={[t("They send", "يرسل"), t("You see", "يظهر لك")]}
            rows={[
              [t("Photo, video, sticker", "صورة، فيديو، ملصق"), t("The picture or video in the chat. Click a photo to enlarge it.", "الصورة أو الفيديو داخل المحادثة. اضغط على الصورة لتكبيرها.")],
              [t("Voice note", "رسالة صوتية"), t("A player: press play to listen.", "مشغّل صوت: اضغط تشغيل للاستماع.")],
              [t("Document", "مستند"), t("A file card with its name. Click it to open or download.", "بطاقة ملف باسمه. اضغط عليها للفتح أو التنزيل.")],
              [t("Location", "موقع"), t("A location card with the place's name and address. Click it to open the map.", "بطاقة موقع فيها اسم المكان وعنوانه. اضغط عليها لفتح الخريطة.")],
              [t("Reaction (👍 ❤️ …)", "تفاعل (👍 ❤️ …)"), t("A small emoji under the message they reacted to.", "إيموجي صغير تحت الرسالة التي تفاعل معها.")],
              [t("Anything else (a poll, a contact card…)", "أي شيء آخر (استطلاع، بطاقة جهة اتصال…)"), t(
                "An \"Unsupported message\" card. Ask the patient to send it as text or a photo.",
                "بطاقة \"Unsupported message\" (رسالة غير مدعومة). اطلب من المريض إرسالها كنص أو صورة.",
              )],
            ]}
          />

          <H>{t("Message status", "حالة الرسالة")}</H>
          <Table
            head={[t("Mark", "العلامة"), t("Meaning", "المعنى")]}
            rows={[
              [t("Animated dots", "نقاط متحركة"), t("Sending", "جارٍ الإرسال")],
              ["✓", t("Sent to WhatsApp", "أُرسلت إلى واتساب")],
              ["✓✓", t("Delivered to the patient's phone", "وصلت إلى هاتف المريض")],
              [<span key="r" className="text-sky-600 font-bold">✓✓</span>, t("Read", "قرأها المريض")],
              [<span key="f" className="text-red-600 font-bold">!</span>, t("Not delivered. Hover it for the reason.", "لم تصل. مرّر الماوس فوقها لمعرفة السبب.")],
            ]}
          />
          <P>
            {t(
              <>Team messages are green and show who sent them. Automation messages are grey with an <b>Automation</b>{" "}label. A
                patient&apos;s reply to a campaign shows <b>Reply to &ldquo;campaign name&rdquo;</b> above it.</>,
              <>رسائل الفريق خضراء ويظهر فوقها اسم من أرسلها. الرسائل الآلية رمادية وعليها <b>Automation</b>. وإذا ردّ المريض على حملة
                يظهر فوق رده <b>Reply to &ldquo;اسم الحملة&rdquo;</b>.</>,
            )}
          </P>

          <H>{t("The message menu", "قائمة الرسالة")}</H>
          <P>{t("Hover a message and click the small arrow to:", "مرّر الماوس فوق الرسالة واضغط السهم الصغير لـ:")}</P>
          <Bullets
            items={[
              t(
                <><Ui>Reply</Ui>: quote it. A bar appears above the message box; × cancels it.</>,
                <><Ui>Reply</Ui>: الرد على رسالة محددة. يظهر شريط فوق خانة الكتابة، و × يلغيه.</>,
              ),
              t(<><Ui>Copy</Ui>: copy the text.</>, <><Ui>Copy</Ui>: نسخ النص.</>),
              t(
                <>A sent message can&apos;t be edited or deleted: WhatsApp doesn&apos;t allow it for business accounts. To fix a mistake, reply to it with the correction.</>,
                <>لا يمكن تعديل الرسالة بعد إرسالها أو حذفها: واتساب لا يسمح بذلك لحسابات الأعمال. لتصحيح خطأ، رُدّ على الرسالة بالتصحيح.</>,
              ),
            ]}
          />

          <H>{t("Replying in a colleague's chat", "الرد في محادثة زميل")}</H>
          <P>
            {t(
              ctx.can("team:supervise")
                ? <>If the chat belongs to someone else, you’re asked once: <b>“This chat is assigned to …”</b>. Click <Ui>Reply anyway</Ui>{" "}
                    to send. The owner sees your reply, and the chat stays theirs.</>
                : <>While a colleague is online, only they can write in their chat: <Ui>Send</Ui> is off, and a line above the message box
                    says who has it. If they’re on a break, you’re asked first: click <Ui>Reply anyway</Ui>, and the chat stays theirs. If
                    they’re offline and the patient is waiting, the patient is in <Ui>Waiting</Ui> and goes to an agent who is online.</>,
              ctx.can("team:supervise")
                ? <>إذا كانت المحادثة لزميل آخر، يُطلب منك التأكيد مرة واحدة: <b>“This chat is assigned to …”</b>. اضغط <Ui>Reply anyway</Ui>{" "}
                    للإرسال. سيرى صاحب المحادثة ردك، وتبقى المحادثة له.</>
                : <>طالما الزميل متصل، لا يكتب في محادثته غيره: زر <Ui>Send</Ui> متوقف، وسطر فوق خانة الكتابة يوضح لمن المحادثة. إذا كان في
                    استراحة، يُطلب منك التأكيد أولاً: اضغط <Ui>Reply anyway</Ui> وتبقى المحادثة له. وإذا كان غير متصل والمريض ينتظر، يظهر
                    المريض في <Ui>Waiting</Ui> ويُسند إلى موظف متصل.</>,
            )}
          </P>
          <P>
            {t(
              <>If a colleague replied while you were writing, your message is held and stays in the box. Read theirs first. Your own second
                and third messages are never held.</>,
              <>إذا رد زميل وأنت تكتب، تتوقف رسالتك وتبقى في خانة الكتابة. اقرأ رده أولاً. أما رسائلك الثانية والثالثة أنت فلا تتوقف أبداً.</>,
            )}
          </P>
          <H>{t("Who else is in the chat", "من يشاهد المحادثة معك")}</H>
          <P>
            {t(
              <>Small avatars next to the patient&apos;s name show colleagues who have the same chat open right now. They turn amber with
                &ldquo;is typing…&rdquo; while one of them is writing, so two people don&apos;t answer the same patient at once.</>,
              <>الصور الصغيرة بجانب اسم المريض تُظهر الزملاء الذين يفتحون نفس المحادثة الآن. وتتحول إلى البرتقالي مع &ldquo;is
                typing…&rdquo; عندما يكتب أحدهم، حتى لا يرد شخصان على نفس المريض في الوقت نفسه.</>,
            )}
          </P>
          {ctx.can("team:supervise") && (
            <P>
              {t(
                <><b>Seen by</b> (in the contact panel, and on a chat in Supervision) lists who opened the chat while it belonged to
                  someone else, how many times and when. Only supervisors and admins see it; opening your own chat or one with no agent
                  isn&apos;t recorded.</>,
                <><b>Seen by</b> (في لوحة بيانات المريض، وفي صفحة Supervision) يعرض من فتح المحادثة وهي لزميل آخر، وكم مرة، ومتى.
                  يراه المشرفون ومديرو النظام فقط، ولا يُسجَّل فتح محادثتك أو محادثة بلا موظف.</>,
              )}
            </P>
          )}
        </>
      )}
    </Bilingual>
  ),
};

const windowPage: DocPage = {
  key: "window",
  label: "The 24-hour window",
  group: GROUP,
  icon: Clock,
  description: "Free text within 24 hours, templates and their blanks",
  keywords: "24h window closed template re-engagement approved meta fill in date time doctor branch appointment reminder مهلة قالب موعد",
  visible: inboxUser,
  body: () => (
    <Bilingual>
      {(t) => (
        <>
          <Lead>
            {t(
              <>WhatsApp only lets a business send free-form messages within <b>24 hours of the patient&apos;s last message</b>. After
                that, you can only start the conversation again with a template Meta has approved.</>,
              <>يسمح واتساب بإرسال رسائل عادية فقط خلال <b>24 ساعة من آخر رسالة أرسلها المريض</b>. بعد ذلك لا يمكنك إعادة فتح المحادثة
                إلا بقالب (Template) معتمد من Meta.</>,
            )}
          </Lead>
          <Shot
            name="chat-window-closed"
            alt={t("A chat whose 24-hour window has closed", "محادثة انتهت مهلة الـ 24 ساعة فيها")}
            caption={t(
              "Window closed: the message box is locked and the Template button turns red.",
              "انتهت المهلة: خانة الكتابة مقفلة وزر Template أصبح أحمر.",
            )}
          />
          <H>{t("When the window is closed", "عند انتهاء المهلة")}</H>
          <Bullets
            items={[
              t(
                <>The message box is disabled and says <b>Messaging disabled — 24h window closed</b>.</>,
                <>تُقفل خانة الكتابة ويظهر فيها <b>Messaging disabled — 24h window closed</b>.</>,
              ),
              t(
                <>A contact who has never written counts as closed. Start with a template.</>,
                <>المريض الذي لم يراسلك من قبل تُعتبر محادثته مغلقة، فابدأ بقالب.</>,
              ),
              t(
                <>If you were typing when the window closed, your text is kept, an error appears and the template picker opens.</>,
                <>إذا انتهت المهلة وأنت تكتب، يبقى نصك محفوظاً، وتظهر رسالة خطأ، وتُفتح قائمة القوالب.</>,
              ),
            ]}
          />
          <H>{t("Sending a template", "إرسال قالب")}</H>
          <Steps
            items={[
              t(<>Click <Ui>Template</Ui> next to the message box.</>, <>اضغط <Ui>Template</Ui> بجانب خانة الكتابة.</>),
              t(
                <>Inside the window you get <b>Insert Template</b>: approved general templates and patient-care templates (appointment
                  reminders, results ready…). Outside it you get <b>Send an approved template</b>: only templates Meta approved.</>,
                <>خلال المهلة تظهر نافذة <b>Insert Template</b>: القوالب العامة المعتمدة وقوالب رعاية المرضى (تذكير بموعد، جاهزية
                  النتائج…). بعد انتهاء المهلة تظهر <b>Send an approved template</b>: القوالب المعتمدة من Meta فقط.</>,
              ),
              t(
                <>Pick one. If it has blanks, fill them in (see below).</>,
                <>اختر القالب. إذا كان فيه فراغات، املأها (انظر بالأسفل).</>,
              ),
              t(
                <>Check the <b>Preview</b>: it shows the patient&apos;s name and what you typed. Then click <Ui>Send Template</Ui> or{" "}
                  <Ui>Send Re-engagement</Ui>.</>,
                <>راجع <b>Preview</b>: تظهر فيها رسالة المريض باسمه وبما كتبته. ثم اضغط <Ui>Send Template</Ui> أو{" "}
                  <Ui>Send Re-engagement</Ui>.</>,
              ),
            ]}
          />
          <Shot name="chat-template-picker" alt={t("The template picker", "قائمة القوالب")} />
          <H>{t("Templates with blanks: date, time, doctor…", "قوالب فيها فراغات: التاريخ، الوقت، الطبيب…")}</H>
          <P>
            {t(
              <>Patient-care templates such as an appointment reminder have blanks the app can&apos;t know, so <b>you type them each time
                you send</b>. Nothing is taken from a calendar or a booking.</>,
              <>قوالب رعاية المرضى مثل التذكير بالموعد فيها فراغات لا يعرفها النظام، لذلك <b>تكتبها أنت في كل مرة ترسل فيها</b>.
                لا يُؤخذ أي شيء من التقويم أو من الحجوزات.</>,
            )}
          </P>
          <Table
            head={[t("Blank", "الفراغ"), t("Filled by", "من يملؤه")]}
            rows={[
              [t("Patient's first name", "الاسم الأول للمريض"), t(
                "Automatically, from the contact's name. No name saved? It says \"Customer\".",
                "تلقائياً من اسم المريض المحفوظ. إذا لم يكن هناك اسم يُكتب \"Customer\".",
              )],
              [<><Ui>Date</Ui> · <Ui>Time</Ui> · <Ui>Doctor</Ui> · <Ui>Branch</Ui> · <Ui>Details</Ui></>, t(
                "You, in the Fill in boxes that appear when you pick the template.",
                "أنت، في خانات Fill in التي تظهر عند اختيار القالب.",
              )],
            ]}
          />
          <Bullets
            items={[
              t(
                <>Each box shows an example, like <i>e.g. Monday 10 November</i> or <i>e.g. 4:30 PM</i>. Write it the way the patient
                  should read it. Arabic is fine: <i>الاثنين 10 نوفمبر</i>.</>,
                <>كل خانة فيها مثال، مثل <i>e.g. Monday 10 November</i> أو <i>e.g. 4:30 PM</i>. اكتب القيمة كما تريد أن يقرأها
                  المريض، والعربية مقبولة: <i>الاثنين 10 نوفمبر</i>.</>,
              ),
              t(
                <>The preview shows <b>[Date]</b>, <b>[Time]</b>… for any box still empty, and <Ui>Send Template</Ui> stays disabled
                  until every box is filled.</>,
                <>تُظهر المعاينة <b>[Date]</b> و <b>[Time]</b>… لكل خانة فارغة، ويبقى زر <Ui>Send Template</Ui> معطلاً حتى تملأ كل
                  الخانات.</>,
              ),
              t(
                <>What you type is sent exactly as written, on one line. Double-check the date and time before sending.</>,
                <>يُرسل ما تكتبه كما هو وفي سطر واحد، فراجع التاريخ والوقت جيداً قبل الإرسال.</>,
              ),
            ]}
          />
          <Callout tone="warn" title={t("Opted-out patients", "المرضى الذين ألغوا الاشتراك")}>
            {t(
              <>If the patient opted out, marketing templates are hidden from the picker and can&apos;t be sent. Patient-care templates
                still work. See <DocLink to="opt-outs">Opt-outs</DocLink>.</>,
              <>إذا ألغى المريض الاشتراك في الرسائل التسويقية، تختفي القوالب التسويقية من القائمة ولا يمكن إرسالها، لكن قوالب رعاية
                المرضى تبقى متاحة. راجع <DocLink to="opt-outs">إلغاء الاشتراك</DocLink>.</>,
            )}
          </Callout>
          <P>
            {t(
              <>No suitable template? Ask a supervisor: patient-care templates are written in <b>Patient Messages</b> and need Meta&apos;s
                approval before they appear here.</>,
              <>لا يوجد قالب مناسب؟ اطلب من المشرف: قوالب رعاية المرضى تُكتب في صفحة <b>Patient Messages</b> وتحتاج موافقة Meta قبل
                أن تظهر هنا.</>,
            )}
          </P>
        </>
      )}
    </Bilingual>
  ),
};

const ownership: DocPage = {
  key: "ownership",
  label: "Assigning & handing over",
  group: GROUP,
  icon: UserCheck,
  description: "Who owns a chat, taking over and handing over at the end of a shift",
  keywords: "assign assignee claim owner take over hand over shift end إسناد تسليم",
  visible: inboxUser,
  body: (ctx) => (
    <Bilingual>
      {(t) => (
        <>
          <Lead>
            {t(
              "Every chat has at most one owner. Owning a chat means the patient is waiting on you.",
              "لكل محادثة صاحب واحد على الأكثر. أن تكون صاحب المحادثة يعني أن المريض ينتظر ردك أنت.",
            )}
          </Lead>
          <H>{t("Who gets a chat", "من تُسند إليه المحادثة")}</H>
          <Bullets
            items={[
              t(
                <><b>Patients are given out automatically.</b> Each one who needs a person goes to one agent who is online, the one with the
                  fewest patients waiting on them. You get a card with a sound, and the chat is in <Ui>My chats</Ui>. Nobody gets new
                  patients while they’re on a break or offline.</>,
                <><b>تُوزَّع المحادثات تلقائياً.</b> كل مريض يحتاج إلى موظف يُسند إلى موظف واحد متصل، من لديه أقل عدد من المرضى المنتظرين.
                  تصلك بطاقة مع صوت تنبيه وتظهر المحادثة في <Ui>My chats</Ui>. ولا تُسند محادثات جديدة إلى من هو في استراحة أو غير متصل.</>,
              ),
              t(
                <><b>Answer within 15 minutes</b> (an admin can change the time). After that, a chat given automatically goes to another
                  agent who is online. Once you have answered, it stays yours.</>,
                <><b>رُدّ خلال 15 دقيقة</b> (يمكن لمدير النظام تغيير المدة). بعدها تنتقل المحادثة المسندة تلقائياً إلى موظف آخر متصل. وبعد
                  أن ترد تبقى لك.</>,
              ),
              t(
                <><b>Supervisors can assign any chat</b> on <Ui>Supervision</Ui>. Until a patient has an agent they are in{" "}
                  <Ui>Waiting</Ui>: agents see who is there but can’t open the chat.</>,
                <><b>يمكن للمشرف إسناد أي محادثة</b> من صفحة <Ui>Supervision</Ui>. وحتى يصبح للمريض موظف يبقى في <Ui>Waiting</Ui>: يراه
                  الموظفون ولا يستطيعون فتح محادثته.</>,
              ),
              t(
                <><b>Writing to someone in Browsing makes the chat yours.</b> Your first message moves it to <Ui>My chats</Ui>. If two
                  people send at the same moment, only the first message goes out; the other person keeps their text and is told who replied,
                  so the patient never gets two answers.</>,
                <><b>مراسلة مريض في Browsing تجعل المحادثة لك.</b> أول رسالة منك تنقلها إلى <Ui>My chats</Ui>. وإذا أرسل شخصان في نفس
                  اللحظة، تصل الرسالة الأولى فقط؛ ويبقى نص الآخر في الخانة ويُخبره التطبيق بمن رد، فلا يصل المريض ردّان.</>,
              ),
              t(
                <><b>Keep as many chats open as you need.</b> Move between them freely; the ones you answered stay yours until you
                  resolve them, hand them over, or go offline while the patient is waiting.</>,
                <><b>افتح أي عدد من المحادثات.</b> تنقّل بينها بحرية؛ ما رددت عليه يبقى لك حتى تنهيه أو تسلّمه، أو تصبح غير متصل والمريض ينتظر.</>,
              ),
              ctx.can("conversation:assign")
                ? t(
                    <>The button with the agent’s name in the header (or <b>No agent</b>) gives the chat to a teammate; a dot shows whether
                      they’re online, on break or offline. <Ui>Let this chat go</Ui> leaves it with no agent; if the
                      patient is waiting, another agent gets it.</>,
                    <>الزر الذي عليه اسم الموظف في الأعلى (أو <b>No agent</b>) يعطي المحادثة لزميل؛ وتُظهر النقطة إن كان متصلاً أو في استراحة
                      أو غير متصل. و <Ui>Let this chat go</Ui> يترك المحادثة بلا موظف؛ وإذا كان المريض ينتظر تُسند إلى موظف آخر.</>,
                  )
                : t(
                    <>Your role can&apos;t reassign chats. The header shows who owns it.</>,
                    <>صلاحياتك لا تسمح بإعادة إسناد المحادثات. يظهر صاحب المحادثة في الأعلى.</>,
                  ),
              ...(ctx.can("conversation:assign") && !ctx.can("team:supervise")
                ? [t(
                    <>A <b>colleague’s chat</b> is theirs to answer, hand over or follow up. You can read it, and <Ui>Take over</Ui> it only
                      while they’re away. The switch is recorded. If they’re online, ask them or a supervisor.</>,
                    <><b>محادثة الزميل</b> تخصه هو في الرد والتسليم والمتابعة. يمكنك قراءتها، ويمكنك <Ui>Take over</Ui> (أخذها) فقط إذا كان
                      في استراحة أو غير متصل، ويُسجَّل التغيير. إذا كان متصلاً، اطلب منه أو من المشرف.</>,
                  )]
                : ctx.can("team:supervise")
                  ? [t(
                      <>As a supervisor you can reassign, resolve or follow up <b>any</b> chat. Agents can only change their own and those with
                        no agent, and take over a colleague’s chat while that colleague is away.</>,
                      <>كمشرف يمكنك إعادة إسناد <b>أي</b> محادثة أو إنهاؤها أو وضع متابعة عليها. الموظفون يغيّرون محادثاتهم والتي بلا موظف فقط،
                        ويأخذون محادثة الزميل عندما يكون غائباً.</>,
                    )]
                  : []),
              t(
                <>If a colleague changed the owner a moment before you, you&apos;re told who has it now. Nothing is overwritten.</>,
                <>إذا غيّر زميل صاحب المحادثة قبلك بلحظة، يظهر لك من استلمها. لا يُلغى تغيير أحد.</>,
              ),
            ]}
          />
          <H>{t("Resolve when you're finished", "أنهِ المحادثة عند الانتهاء")}</H>
          <P>
            {t(
              <>Nothing is resolved for you. When the matter is closed, click <Ui>Resolve</Ui> in the chat. Finished with several? In{" "}
                <Ui>My chats</Ui>, tick them (or tick <b>Patient quiet</b> to take the whole group) and click <Ui>Resolve</Ui> at the bottom.</>,
              <>لا تنتهي أي محادثة من تلقاء نفسها. عند انتهاء الموضوع اضغط <Ui>Resolve</Ui> في المحادثة. انتهيت من عدة محادثات؟ في{" "}
                <Ui>My chats</Ui> ضع علامة عليها (أو على <b>Patient quiet</b> لاختيار المجموعة كلها) ثم اضغط <Ui>Resolve</Ui> في الأسفل.</>,
            )}
          </P>
          <P>
            {t(
              <>A resolved chat leaves your list and has no agent. If the patient writes again, it opens again and goes to an agent who is
                online. Waiting on the patient for something? Set a <DocLink to="outcomes">follow-up</DocLink> instead.</>,
              <>المحادثة المنتهية تخرج من قائمتك ولا يبقى لها موظف. إذا كتب المريض مرة أخرى تُفتح من جديد وتُسند إلى موظف متصل. تنتظر شيئاً من
                المريض؟ ضع <DocLink to="outcomes">متابعة</DocLink> بدلاً من ذلك.</>,
            )}
          </P>
          <H>{t("End of shift", "نهاية الدوام")}</H>
          <P>
            {t(
              <>You don’t have to do anything. About five minutes after you go offline, patients of yours who are waiting go to agents who
                are online. The rest are still in <Ui>My chats</Ui> tomorrow. To pass them all on now:</>,
              <>لا يلزمك فعل شيء. بعد نحو خمس دقائق من عدم اتصالك، ينتقل مرضاك المنتظرون إلى الموظفين المتصلين. والباقي
                يبقى في <Ui>My chats</Ui> للغد. ولتسليمها كلها الآن:</>,
            )}
          </P>
          <Steps
            items={[
              t(
                <>Click your initials at the bottom of the left menu, then your status, then <Ui>Hand over my chats…</Ui>.</>,
                <>اضغط على الأحرف الأولى من اسمك أسفل القائمة اليسرى، ثم على حالتك، ثم <Ui>Hand over my chats…</Ui>.</>,
              ),
              t(
                <>Choose <Ui>No one for now</Ui> (your chats have no agent) or a colleague.</>,
                <>اختر <Ui>No one for now</Ui> (تصبح محادثاتك بلا موظف) أو اختر زميلاً.</>,
              ),
              t(
                <>Click <Ui>Hand over</Ui>.</>,
                <>اضغط <Ui>Hand over</Ui>.</>,
              ),
            ]}
          />
          <Shot name="agent-status-menu" alt={t("The status menu with Hand over my chats", "قائمة الحالة وفيها Hand over my chats")} />
          {ctx.can("team:supervise") && (
            <P>
              {t(
                <>Supervisors can also hand over someone else&apos;s work from the Supervision page. See{" "}
                  <DocLink to="supervision">Supervision</DocLink>.</>,
                <>يمكن للمشرفين أيضاً تسليم محادثات أي موظف من صفحة Supervision. راجع <DocLink to="supervision">Supervision</DocLink>.</>,
              )}
            </P>
          )}
        </>
      )}
    </Bilingual>
  ),
};

const outcomes: DocPage = {
  key: "outcomes",
  label: "Follow-ups",
  group: GROUP,
  icon: CalendarClock,
  description: "Set a follow-up, get reminded, cancel it",
  keywords: "follow up follow-up reminder due overdue cancel change outcome متابعة تذكير",
  visible: inboxUser,
  body: () => (
    <Bilingual>
      {(t) => (
        <>
          <Lead>
            {t(
              <>A follow-up is a reminder to get back to a patient at a set time. Set one whenever you&apos;re waiting on the patient,
                such as when they need to check their calendar or said they&apos;ll call back.</>,
              <>المتابعة تذكير بالعودة إلى المريض في وقت محدد. استخدمها كلما كنت تنتظر شيئاً من المريض، مثل أن يراجع مواعيده أو يقول
                إنه سيتصل لاحقاً.</>,
            )}
          </Lead>
          <Shot name="chat-outcome-menu" alt={t("The Follow up menu in the chat header", "قائمة Follow up أعلى المحادثة")} />
          <H>{t("Setting a follow-up", "وضع متابعة")}</H>
          <Steps
            items={[
              t(
                <>In the chat header, click the <Ui>Follow up</Ui> chip and choose <Ui>Follow up…</Ui>.</>,
                <>أعلى المحادثة، اضغط على <Ui>Follow up</Ui> ثم اختر <Ui>Follow up…</Ui>.</>,
              ),
              t(
                <>Pick <Ui>In 1 hour</Ui>, <Ui>Tomorrow 10:00</Ui> (the default), <Ui>In 3 days</Ui>, or any date and time in{" "}
                  <Ui>Follow up on</Ui>.</>,
                <>اختر <Ui>In 1 hour</Ui> (بعد ساعة)، أو <Ui>Tomorrow 10:00</Ui> (غداً الساعة 10، وهو الافتراضي)، أو{" "}
                  <Ui>In 3 days</Ui> (بعد 3 أيام)، أو أي تاريخ ووقت في <Ui>Follow up on</Ui>.</>,
              ),
              t(
                <>Click <Ui>Set follow-up</Ui>. The chip shows the date from then on.</>,
                <>اضغط <Ui>Set follow-up</Ui>. سيظهر الموعد على الزر من الآن.</>,
              ),
            ]}
          />
          <H>{t("What happens next", "ماذا يحدث بعد ذلك")}</H>
          <Bullets
            items={[
              t(
                <>The chat appears in the inbox&apos;s <Ui>Follow-ups</Ui> tab, soonest first, and its chip turns red once it&apos;s due.</>,
                <>تظهر المحادثة في تبويب <Ui>Follow-ups</Ui>، الأقرب موعداً أولاً، ويتحول الزر إلى الأحمر عند حلول الموعد.</>,
              ),
              t(
                <>When it&apos;s due, you get one reminder card: &ldquo;Follow up now · patient&rdquo;. It goes to the chat&apos;s owner,
                  or to whoever set it, or to everyone on the line. Reminders are checked every 5 minutes.</>,
                <>عند حلول الموعد تصلك بطاقة تذكير واحدة: &ldquo;Follow up now · اسم المريض&rdquo;. تذهب لصاحب المحادثة، أو لمن وضع
                  المتابعة، أو لكل من على الرقم. يتم فحص التذكيرات كل 5 دقائق.</>,
              ),
              t(
                <><b>The patient writes again?</b> The follow-up is cancelled automatically: they&apos;re back in touch, so the chat is
                  simply waiting for a reply again.</>,
                <><b>كتب المريض مرة أخرى؟</b> تُلغى المتابعة تلقائياً لأنه عاد للتواصل، وتصبح المحادثة بانتظار ردك فقط.</>,
              ),
            ]}
          />
          <H>{t("Changing or cancelling it", "تعديل المتابعة أو إلغاؤها")}</H>
          <P>
            {t(
              <>Click the chip again: <Ui>Change follow-up…</Ui> picks a new time, and <Ui>Cancel follow-up</Ui> removes it.</>,
              <>اضغط على الزر مرة أخرى: <Ui>Change follow-up…</Ui> لاختيار وقت جديد، و <Ui>Cancel follow-up</Ui> لإلغائها.</>,
            )}
          </P>
          <P>
            {t(
              <>The same menu also has <Ui>Opt out of marketing…</Ui>. See <DocLink to="opt-outs">Opt-outs</DocLink>.</>,
              <>في نفس القائمة يوجد أيضاً <Ui>Opt out of marketing…</Ui>. راجع <DocLink to="opt-outs">إلغاء الاشتراك</DocLink>.</>,
            )}
          </P>
        </>
      )}
    </Bilingual>
  ),
};

const contactPanel: DocPage = {
  key: "contact-panel",
  label: "Contact panel & notes",
  group: GROUP,
  icon: Contact,
  description: "Patient details, notes, tags and shared media",
  keywords: "contact info panel notes internal tags media docs links search chat ملاحظات بيانات المريض",
  visible: inboxUser,
  body: () => (
    <Bilingual>
      {(t) => (
        <>
          <Lead>
            {t(
              "Click the patient's name in the chat header (or the panel button on the right) to open the contact panel.",
              "اضغط على اسم المريض أعلى المحادثة (أو زر اللوحة على اليمين) لفتح لوحة بيانات المريض.",
            )}
          </Lead>
          <Shot name="chat-contact-panel" alt={t("The contact panel beside a chat", "لوحة بيانات المريض بجانب المحادثة")} />
          <Table
            head={[t("Section", "القسم"), t("What's in it", "ما فيه")]}
            rows={[
              [t("Identity", "البيانات"), t(
                "Name, email, chart number and nationality, editable in place. Copy the number. Search this chat. Open the full contact.",
                "الاسم والبريد الإلكتروني ورقم الملف والجنسية، ويمكن تعديلها مباشرة. نسخ الرقم، والبحث في المحادثة، وفتح ملف المريض كاملاً.",
              )],
              [t("Follow-up", "المتابعة"), t(
                "The follow-up (when it's due and who set it) and the waiting timer.",
                "المتابعة (موعدها ومن وضعها) ومؤقت الانتظار.",
              )],
              [t("Patient notes", "ملاحظات المريض"), t("Long-term notes stored on the contact.", "ملاحظات دائمة محفوظة على ملف المريض.")],
              [t("Chat notes", "ملاحظات المحادثة"), t(
                "Staff-only notes on this chat (up to 2000 characters). Never sent to the patient.",
                "ملاحظات داخلية للفريق على هذه المحادثة (حتى 2000 حرف). لا تُرسل للمريض أبداً.",
              )],
              [t("Tags", "الوسوم"), t("Labels used for filtering.", "تصنيفات تُستخدم في التصفية.")],
              [t("Media, links and docs", "الوسائط والروابط والمستندات"), t(
                "Everything shared in the chat. Click one to jump to its message.",
                "كل ما تمت مشاركته في المحادثة. اضغط على أي عنصر للانتقال إلى رسالته.",
              )],
              [t("Campaigns received", "الحملات المستلمة"), t("Which campaigns reached this patient.", "الحملات التي وصلت لهذا المريض.")],
            ]}
          />
          <Callout tone="tip">
            {t(
              <>Add a chat note with <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd>. You can delete your own notes; supervisors can delete
                anyone&apos;s.</>,
              <>أضف ملاحظة المحادثة بالضغط على <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd>. يمكنك حذف ملاحظاتك فقط، والمشرفون يحذفون ملاحظات
                الجميع.</>,
            )}
          </Callout>
        </>
      )}
    </Bilingual>
  ),
};

const optOuts: DocPage = {
  key: "opt-outs",
  label: "Opt-outs",
  group: GROUP,
  icon: Ban,
  description: "STOP, do-not-contact and what you may still send",
  keywords: "opt out stop unsubscribe start marketing do not contact lift إلغاء الاشتراك توقف",
  visible: (ctx) => ctx.can("conversation:write") || ctx.can("contact:write"),
  body: (ctx) => (
    <Bilingual>
      {(t) => (
        <>
          <Lead>
            {t(
              <>A patient who opted out never receives campaigns or marketing templates, with no exceptions. You can still reply within
                24 hours of their last message, and send patient-care templates.</>,
              <>المريض الذي ألغى الاشتراك لا تصله الحملات ولا القوالب التسويقية أبداً. ويمكنك الرد عليه خلال 24 ساعة من آخر رسالة له،
                وإرسال قوالب رعاية المرضى.</>,
            )}
          </Lead>
          <Shot name="chat-opted-out" alt={t("A chat with the opt-out banner", "محادثة عليها شريط إلغاء الاشتراك")} />
          <H>{t("How a patient opts out or back in", "كيف يلغي المريض الاشتراك أو يعود إليه")}</H>
          <Table
            head={[
              t("Patient sends (the whole message, “please” / “من فضلك” allowed)", "يرسل المريض (الرسالة كاملة، ويُقبل معها “please” / “من فضلك”)"),
              t("Effect", "النتيجة"),
            ]}
            rows={[
              [<b key="s">STOP, UNSUBSCRIBE, Stop promotions · توقف، إيقاف، إلغاء الاشتراك، لا أريد رسائل</b>, t(
                "Opted out of marketing on this line. They get a short confirmation in their language.",
                "يُلغى اشتراكه في الرسائل التسويقية على هذا الرقم، ويصله تأكيد قصير بلغته.",
              )],
              [<b key="a">STOPALL, STOP ALL · أوقف الكل، إيقاف الكل</b>, t(
                "Opted out of marketing on every line.",
                "يُلغى اشتراكه في الرسائل التسويقية على كل الأرقام.",
              )],
              [<b key="t">START, SUBSCRIBE, RESUME · اشتراك، ابدأ، تفعيل</b>, t(
                "Lifts only the opt-outs they made themselves (on this line, and a STOP ALL), and confirms it.",
                "يلغي فقط ما أوقفه المريض بنفسه (على هذا الرقم، و STOP ALL)، ويصله تأكيد.",
              )],
              [t("WhatsApp's own “Stop promotions”", "زر “إيقاف العروض” في واتساب نفسه"), t(
                "Honoured like STOP — straight away, or at the latest on the next send (error 131050).",
                "يُعامل مثل STOP — فوراً، أو على الأكثر عند الإرسال التالي (الخطأ 131050).",
              )],
              [<b key="c">Cancel · إلغاء ({t("alone", "وحدها")})</b>, t(
                "Not an opt-out — at a clinic it usually means an appointment.",
                "ليست إلغاء اشتراك — في العيادة تعني غالباً إلغاء موعد.",
              )],
            ]}
          />
          <Callout tone="note">
            {t(
              <>CANCEL, END and QUIT are deliberately <b>not</b> opt-out words. Patients use them in everyday messages.</>,
              <>كلمات CANCEL و END و QUIT <b>ليست</b> كلمات إلغاء اشتراك عن قصد، لأن المرضى يستخدمونها في رسائلهم العادية.</>,
            )}
          </Callout>
          <H>{t("Recording an opt-out yourself", "تسجيل إلغاء الاشتراك بنفسك")}</H>
          <Steps
            items={[
              t(
                <>Click the <Ui>Follow up</Ui> chip in the chat header and choose <Ui>Opt out of marketing…</Ui>.</>,
                <>اضغط على <Ui>Follow up</Ui> أعلى المحادثة واختر <Ui>Opt out of marketing…</Ui>.</>,
              ),
              t(
                <>Pick <Ui>This line only</Ui> or <Ui>All lines (do not contact)</Ui>, and add a reason if you like.</>,
                <>اختر <Ui>This line only</Ui> (هذا الرقم فقط) أو <Ui>All lines (do not contact)</Ui> (كل الأرقام)، وأضف السبب إن
                  أردت.</>,
              ),
              t(
                <>Click <Ui>Opt out</Ui>. A banner on the chat shows the opt-out from then on.</>,
                <>اضغط <Ui>Opt out</Ui>. سيظهر شريط على المحادثة يوضح إلغاء الاشتراك من الآن.</>,
              ),
            ]}
          />
          <P>
            {t(
              <>Opt-outs are remembered <b>by phone number</b>. A deleted contact who comes back (re-imported, or writing in again) is
                still opted out.</>,
              <>يُحفظ إلغاء الاشتراك <b>برقم الهاتف</b>. إذا حُذف المريض ثم عاد (بالاستيراد أو بمراسلتنا من جديد) يبقى اشتراكه ملغى.</>,
            )}
          </P>
          {ctx.can("optout:lift") ? (
            <Callout tone="warn" title={t("Lifting an opt-out (admins)", "إعادة الاشتراك (لمديري النظام)")}>
              {t(
                <>Use <Ui>Lift opt-out…</Ui> in the same menu, or the Marketing toggle on the contact. If the patient opted out
                  themselves, the button reads <Ui>Lift anyway</Ui>. Only do it when the patient clearly asked.</>,
                <>استخدم <Ui>Lift opt-out…</Ui> من نفس القائمة، أو مفتاح Marketing في ملف المريض. إذا كان المريض قد ألغى الاشتراك
                  بنفسه يظهر الزر <Ui>Lift anyway</Ui>. لا تفعل ذلك إلا إذا طلب المريض صراحةً.</>,
              )}
            </Callout>
          ) : (
            <P>{t("Only an admin can lift an opt-out.", "مدير النظام فقط يمكنه إعادة الاشتراك.")}</P>
          )}
        </>
      )}
    </Bilingual>
  ),
};

const alerts: DocPage = {
  key: "alerts",
  label: "Hand-off alerts",
  group: GROUP,
  icon: Bell,
  description: "The alert cards: hand-offs and follow-ups",
  keywords: "notification alert card chime desktop handoff flow follow-up تنبيهات",
  visible: inboxUser,
  body: () => (
    <Bilingual>
      {(t) => (
        <>
          <Lead>
            {t(
              <>When a chat is given to you, a patient asks for a person, or a follow-up is due, a card appears in the bottom-right corner with a chime. Up to
                three are shown at a time (one inside a chat). A patient who asked for an agent keeps their card until someone replies or resolves the chat, so you
                also see it if you log in later. Closing it with X hides it until the page reloads.</>,
              <>عندما تُسند إليك محادثة، أو يطلب مريض موظفاً، أو يحين موعد متابعة، تظهر بطاقة في الزاوية السفلية اليمنى مع صوت تنبيه. تظهر حتى
                ثلاث بطاقات معاً (واحدة داخل المحادثة). بطاقة المريض الذي طلب موظفاً تبقى حتى يرد عليه أحد أو تُغلق المحادثة، فتراها حتى لو سجلت الدخول لاحقاً.
                زر X يخفيها حتى إعادة تحميل الصفحة.</>,
            )}
          </Lead>
          <Table
            head={[t("Card", "البطاقة"), t("Means", "المعنى")]}
            rows={[
              [<b key="0">“New chat for you · Name”</b>, t("The chat was given to you, automatically or by a supervisor. The card says why.", "أُسندت المحادثة إليك، تلقائياً أو من المشرف. وتوضح البطاقة السبب.")],
              [<b key="1">“Name wants to talk to an agent”</b>, t("A flow handed the patient over.", "الرد الآلي حوّل المريض إلى موظف.")],
              [<b key="5">“Follow up now · Name”</b>, t("A follow-up you set is due.", "حان موعد متابعة وضعتها.")],
            ]}
          />
          <P>
            {t(
              <>An alert about an agent’s chat goes only to that agent. When nobody is there to answer, it goes to supervisors and admins and
                says <b>In Waiting, no agent yet</b>. Alerts from another line offer <Ui>Switch line & open chat</Ui>. Click <Ui>Enable desktop alerts</Ui> to get them even when the tab
                is in the background.</>,
              <>تنبيه محادثة لها موظف يصل إليه وحده. وإذا لم يوجد من يرد يصل إلى المشرفين ومديري النظام ويظهر فيه <b>In Waiting, no agent yet</b>. وتنبيهات رقم آخر
                فيها زر <Ui>Switch line & open chat</Ui> للانتقال إليه. اضغط <Ui>Enable desktop alerts</Ui> لتصلك التنبيهات حتى
                عندما تكون الصفحة في الخلفية.</>,
            )}
          </P>
        </>
      )}
    </Bilingual>
  ),
};

export const inboxPages: DocPage[] = [inbox, chatting, windowPage, ownership, outcomes, contactPanel, optOuts, alerts];
