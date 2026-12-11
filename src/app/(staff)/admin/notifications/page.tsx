import Link from 'next/link'
import { AdmIcon } from '@/components/AdmIcon'
import { Notice, PageHead, PageTabs } from '@/components/form/Form'
import { NoticeGroups, ReadNotices } from '@/components/inbox/NoticeList'
import { TaskCard, type Colleague } from '@/components/inbox/TaskCard'
import { arCount, waPhone } from '@/components/inbox/words'
import { getDb } from '@/lib/env'
import { dayMonth, money } from '@/lib/format'
import { TASK_ROLES, groupFyi, listFyi, listTasks, type TaskKind } from '@/lib/inbox'
import { getTemplates, renderTemplate, whatsappLink } from '@/lib/messages'
import { requireStaff } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import type { Role } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الإشعارات' }

type Tab = 'todo' | 'fyi' | 'done'

const DONE: Record<string, string> = {
  assigned: 'فُوِّضت المهمة.', mine: 'المهمة عندك الآن.', unassigned: 'أُلغي التفويض.',
  read: 'عُلِّم كمقروء.', 'read-all': 'عُلِّمت كل الإشعارات كمقروءة.', published: 'نُشر الانطباع.',
}
const ERRORS: Record<string, string> = {
  not_found: 'هذه المهمة لم تعد قائمة، ربما أنجزها أحد الزملاء.', bad_assignee: 'هذا الزميل غير متاح أو لا يملك صلاحية هذا النوع من المهام.', forbidden: 'هذه المهمة ليست من صلاحيتك.',
  invalid: 'تعذّر الحفظ، تحقق من الاختيار.', not_open: 'هذا الإجراء ليس من صلاحيتك.',
  no_consent: 'لم يوافق المعتمر على النشر.', low_rating: 'لا يُنشر رأي تقييمه منخفض.',
}

interface HoldRow { id: string; number: string; amount: number | null; paid: number; lead_name: string; trip_name: string; depart_date: string }

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ tab?: string; who?: string; done?: string; error?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const now = new Date()
  const q = await searchParams
  const tab: Tab = q.tab === 'fyi' || q.tab === 'done' ? q.tab : 'todo'
  const who = q.who === 'mine' ? 'mine' : 'all'
  const supervisor = staff.role === 'supervisor'

  // Reads are per notice now: opening the page marks nothing; «تمّ» does.
  const [tasks, unread, read, colleagues] = await Promise.all([
    listTasks(db, staff, now),
    listFyi(db, staff, { read: false }),
    listFyi(db, staff, { read: true, days: 14 }),
    supervisor ? Promise.resolve([]) : db.all<Colleague & { role: Role }>('SELECT id, name, role FROM staff WHERE active = 1 ORDER BY name'),
  ])
  const mine = tasks.filter((t) => t.assignee?.id === staff.id)
  const shown = who === 'mine' ? mine : tasks

  // The payment reminder, filled in for each booking whose hold is running out.
  const holdIds = tab === 'todo' ? shown.filter((t) => t.kind === 'hold' && t.phone).map((t) => t.bookingId) : []
  const [holds, templates, settings] = holdIds.length ? await Promise.all([
    db.all<HoldRow>(
      `SELECT b.id, b.number, b.amount,
              (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS paid,
              l.name_ar AS lead_name, t.name AS trip_name, t.depart_date
       FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 JOIN trips t ON t.id = b.trip_id
       WHERE b.id IN (${holdIds.map(() => '?').join(', ')})`, ...holdIds),
    getTemplates(db), getSettings(db),
  ]) : [[], [], {} as Record<string, string>]
  // A message that carries amounts is the owner's to send, as on the booking page.
  const reminderBody = templates.find((t) => t.key === 'pay_reminder')?.body
  const reminder = reminderBody && (staff.role === 'admin' || !/\{(المبلغ|المدفوع|المتبقي)\}/.test(reminderBody)) ? reminderBody : undefined
  const whatsappFor = (bookingId: string, phone: string | null): string | null => {
    const h = holds.find((x) => x.id === bookingId)
    const to = phone ? waPhone(phone) : null
    if (!h || !to || !reminder) return null
    const amount = h.amount ?? 0
    return whatsappLink(to, renderTemplate(reminder, {
      'الاسم': h.lead_name, 'رقم_الحجز': h.number, 'الرحلة': h.trip_name, 'تاريخ_السفر': dayMonth(h.depart_date),
      'المبلغ': money(amount), 'المدفوع': money(h.paid), 'المتبقي': money(Math.max(0, amount - h.paid)),
      'رقم_المكتب': settings.phone ?? '', 'مكان_التجمع': settings.meeting_point ?? '',
    }))
  }
  const allowed = (kind: TaskKind) => colleagues.filter((c) => TASK_ROLES[kind].includes(c.role))

  const here = `/admin/notifications?tab=${tab}${tab === 'todo' && who === 'mine' ? '&who=mine' : ''}`
  const sub = supervisor ? (tasks.length ? `${arCount(tasks.length, { one: 'بلاغ تائه مفتوح', two: 'بلاغان مفتوحان', few: 'بلاغات مفتوحة', many: 'بلاغًا مفتوحًا' })}` : 'تصلك هنا بلاغات المعتمرين التائهين.')
    : tasks.length === 0 && unread.length === 0 ? 'لا شيء بانتظارك الآن.'
    : [tasks.length && `${arCount(tasks.length, { one: 'مهمة واحدة', two: 'مهمتان', few: 'مهام', many: 'مهمة' })} بانتظار قرار`,
       mine.length && `مُسند إليك: ${mine.length}`,
       unread.length && `${arCount(unread.length, { one: 'إشعار للعلم', two: 'إشعاران للعلم', few: 'إشعارات للعلم', many: 'إشعارًا للعلم' })}`].filter(Boolean).join(' · ')

  return (
    <main className="adm-main ntf-page ibx-page">
      <PageHead title="الإشعارات" sub={sub}
        actions={<Link href="/admin/notifications/settings"><AdmIcon name="bell" size={16} />ما يصلني</Link>} />

      {q.done && DONE[q.done] && <Notice tone="ok">{DONE[q.done]}</Notice>}
      {q.error && <Notice tone="bad">{ERRORS[q.error] ?? 'تعذّر تنفيذ الطلب. حاول مرة أخرى.'}</Notice>}

      {supervisor ? (
        // Supervisors get one kind of task, a lost pilgrim (ADR-009): no notices, no tabs, no handing over.
        tasks.length === 0 ? (
          <div className="ibx-empty">
            <span aria-hidden="true"><AdmIcon name="check" size={26} /></span>
            <b>لا بلاغات تائهين الآن</b>
            <p>إذا ضغط معتمر «تُهت؟» ظهر بلاغه هنا وفي «بلاغات التائهين»، ووصلك تنبيه على جوالك. ما يخص رحلتك تجده في «اليوم» و«الركاب».</p>
          </div>
        ) : (
          <ul className="ibx-tasks">
            {tasks.map((t) => <TaskCard key={t.key} task={t} me={staff.id} now={now.getTime()} back="/admin/notifications" colleagues={[]} canPublish={false} canDelegate={false} />)}
          </ul>
        )
      ) : (
        <>
          <PageTabs current={tab} tabs={[
            { id: 'todo', label: 'يحتاج قرارك', href: '/admin/notifications', badge: String(tasks.length) },
            { id: 'fyi', label: 'للعلم', href: '/admin/notifications?tab=fyi', badge: String(unread.length) },
            { id: 'done', label: 'تمّ', href: '/admin/notifications?tab=done', badge: String(read.length) },
          ]} />

          {tab === 'todo' && (
            <>
              {tasks.length > 0 && (
                <nav className="ibx-filter" aria-label="عرض المهام">
                  <Link href="/admin/notifications" aria-current={who === 'all' ? 'page' : undefined}>الكل <small>{tasks.length}</small></Link>
                  <Link href="/admin/notifications?tab=todo&who=mine" aria-current={who === 'mine' ? 'page' : undefined}>المُسندة إليّ <small>{mine.length}</small></Link>
                </nav>
              )}
              {shown.length === 0 ? (
                <div className="ibx-empty">
                  <span aria-hidden="true"><AdmIcon name="check" size={26} /></span>
                  {who === 'mine' && tasks.length > 0
                    ? <><b>لا مهام مُسندة إليك</b><p>يمكنك أخذ مهمة من «الكل» بزر «أنا عليها».</p></>
                    : <><b>لا شيء ينتظر قرارك</b><p>أحسنت! كل المستندات روجعت، ولا مهلة دفع توشك على الانتهاء. ستظهر هنا أي مهمة جديدة فور وصولها.</p></>}
                </div>
              ) : (
                <ul className="ibx-tasks">
                  {shown.map((t) => (
                    <TaskCard key={t.key} task={t} me={staff.id} now={now.getTime()} back={here} colleagues={allowed(t.kind)}
                      whatsapp={t.kind === 'hold' ? whatsappFor(t.bookingId, t.phone) : undefined} canPublish={staff.role === 'admin'} />
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'fyi' && (
            unread.length === 0 ? (
              <div className="ibx-empty">
                <span aria-hidden="true"><AdmIcon name="bell" size={26} /></span>
                <b>اطّلعت على كل شيء</b>
                <p>لا إشعارات جديدة. تظهر هنا الحجوزات الجديدة والمستندات المرفوعة وما يجري على الحجوزات.</p>
              </div>
            ) : (
              <>
                <form method="post" action="/admin/do/notice-read-all" className="ibx-bar">
                  <input type="hidden" name="back" value={here} />
                  <button type="submit" className="fx-btn ghost"><AdmIcon name="check" size={16} />تعليم الكل كمقروء</button>
                </form>
                <NoticeGroups groups={groupFyi(unread)} now={now} back={here} />
              </>
            )
          )}

          {tab === 'done' && (
            read.length === 0
              ? <div className="ibx-empty"><span aria-hidden="true"><AdmIcon name="clock" size={26} /></span><b>لا شيء هنا بعد</b><p>ما تعلّمه «تمّ» يبقى هنا أربعة عشر يومًا للرجوع إليه.</p></div>
              : <><p className="ibx-hint">ما اطّلعت عليه في آخر أربعة عشر يومًا.</p><ReadNotices items={read} now={now} /></>
          )}
        </>
      )}
    </main>
  )
}
