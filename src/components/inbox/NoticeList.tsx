import Link from 'next/link'
import { AdmIcon } from '@/components/AdmIcon'
import type { FyiGroup, FyiItem } from '@/lib/inbox'
import { ago, arCount, dayLabel, kindLook, noticeHref, noticeText, qatarDay } from './words'

function Ico({ kind }: { kind: string }) {
  const look = kindLook(kind)
  return <span className={`ibx-ico t-${look.tone}`} aria-hidden="true"><AdmIcon name={look.icon} size={18} /></span>
}

/** «تمّ» for one notice or several: marks them read for this staff member only. */
function ReadButton({ ids, back, label = 'تمّ', title }: { ids: string[]; back: string; label?: string; title?: string }) {
  return (
    <form method="post" action="/admin/do/notice-read" className="ibx-read">
      {ids.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
      <input type="hidden" name="back" value={back} />
      <button type="submit" title={title ?? 'علّمه كمقروء'}><AdmIcon name="check" size={15} />{label}</button>
    </form>
  )
}

function Row({ n, now, back, read }: { n: FyiItem; now: number; back: string; read: boolean }) {
  return (
    <>
      <Link className="ibx-link" href={noticeHref(n.kind, n.booking_id)}>
        <Ico kind={n.kind} />
        <span className="ibx-text"><b>{noticeText(n.kind, n.text)}</b><small dir="ltr">{n.number}</small></span>
        <span className="ibx-time">{ago(n.created_at, now)}</span>
      </Link>
      {!read && <ReadButton ids={[n.id]} back={back} />}
    </>
  )
}

/** Unread notices, grouped by kind within a Qatar day: one line «4 حجوزات جديدة» that opens to the list. */
export function NoticeGroups({ groups, now, back }: { groups: FyiGroup[]; now: Date; back: string }) {
  const days: { day: string; groups: FyiGroup[] }[] = []
  for (const g of groups) { const d = days.find((x) => x.day === g.day); if (d) d.groups.push(g); else days.push({ day: g.day, groups: [g] }) }
  return (
    <>
      {days.map((d) => (
        <section key={d.day}>
          <h2 className="ntf-day">{dayLabel(d.day, now)}</h2>
          <ul className="ibx-list">
            {d.groups.map((g) => g.items.length === 1 ? (
              <li key={g.items[0].id} className="ibx-row"><Row n={g.items[0]} now={now.getTime()} back={back} read={false} /></li>
            ) : (
              <li key={`${g.kind}:${g.day}`} className="ibx-group">
                <details>
                  <summary>
                    <Ico kind={g.kind} />
                    <span className="ibx-text"><b>{arCount(g.items.length, kindLook(g.kind))}</b><small>آخرها: {noticeText(g.kind, g.items[0].text)}</small></span>
                    <span className="ibx-time">{ago(g.items[0].created_at, now.getTime())}</span>
                    <AdmIcon name="chevron" size={16} className="ibx-caret" />
                  </summary>
                  <ul>
                    {g.items.map((n) => <li key={n.id} className="ibx-row"><Row n={n} now={now.getTime()} back={back} read={false} /></li>)}
                  </ul>
                </details>
                <ReadButton ids={g.items.map((n) => n.id)} back={back} label="تمّ للكل" title="علّم هذه المجموعة كمقروءة" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

/** Notices already read, by day, muted. */
export function ReadNotices({ items, now }: { items: FyiItem[]; now: Date }) {
  const days: { day: string; items: FyiItem[] }[] = []
  for (const n of items) {
    const d = qatarDay(n.created_at)
    const g = days.find((x) => x.day === d); if (g) g.items.push(n); else days.push({ day: d, items: [n] })
  }
  return (
    <>
      {days.map((d) => (
        <section key={d.day}>
          <h2 className="ntf-day">{dayLabel(d.day, now)}</h2>
          <ul className="ibx-list done">
            {d.items.map((n) => <li key={n.id} className="ibx-row"><Row n={n} now={now.getTime()} back="" read /></li>)}
          </ul>
        </section>
      ))}
    </>
  )
}
