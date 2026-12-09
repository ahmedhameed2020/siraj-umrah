import Link from 'next/link'
import { SEGMENTS, SEGMENT_NAMES, countSegments, isSegment, listCustomers, pickCustomers, type Customer, type Sort } from '@/lib/customers'
import { getDb } from '@/lib/env'
import { dayMonth, showPhone, sinceLabel } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'العملاء' }

const PAGE = 60

function line(c: Customer, now: Date): string {
  if (c.segment === 'upcoming' && c.nextTrip) return `رحلته ${dayMonth(c.nextTrip)}`
  if (c.segment === 'past') return c.trips > 1 ? `اعتمر معنا ${c.trips.toLocaleString('ar-EG')} مرات${c.lastTrip ? ` · آخرها ${dayMonth(c.lastTrip)}` : ''}` : `اعتمر معنا${c.lastTrip ? ` في ${dayMonth(c.lastTrip)}` : ''}`
  if (c.last_message_at) return `آخر رسالة ${sinceLabel(c.last_message_at, now)}`
  return c.source === 'booking' ? 'من الحجوزات' : c.source === 'manual' ? 'أُضيف يدويًّا' : 'من الاستيراد'
}

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ s?: string; q?: string; sort?: string; n?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const p = await searchParams
  const now = new Date()
  const all = await listCustomers(db, qatarDate(now))
  const segment = isSegment(p.s) ? p.s : 'all'
  const sort: Sort = p.sort === 'name' ? 'name' : 'recent'
  const counts = countSegments(all.filter((c) => !c.do_not_contact))
  const shown = pickCustomers(all, { segment, q: p.q, sort })
  const limit = Math.min(Math.max(Number(p.n) || PAGE, PAGE), 5000)
  const href = (o: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ s: segment === 'all' ? undefined : segment, q: p.q || undefined, sort: sort === 'name' ? 'name' : undefined, ...o }).filter(([, v]) => v) as [string, string][])
    return `/admin/customers${q.size ? `?${q}` : ''}`
  }
  const sendable = pickCustomers(all, { segment, includeBlocked: false }).length

  return (
    <main className="adm-main crm-page" data-title="العملاء">
      <header className="adm-top crm-head">
        <div><h1 className="h">العملاء</h1><p>كل رقم تعرفه الحملة، وحالته تتحدّث وحدها من الحجوزات.</p></div>
        <details className="crm-more">
          <summary aria-label="المزيد">⋯</summary>
          <div>
            <Link href="/admin/customers/import">استيراد أرقام</Link>
            <Link href="/admin/customers/new">إضافة رقم</Link>
            <Link href="/admin/customers/campaigns">الإعلانات المرسلة</Link>
          </div>
        </details>
      </header>

      {all.length === 0 ? (
        <section className="crm-card crm-empty">
          <h2>ابدأ بأرقام «واصل»</h2>
          <p>استورد ملف الأرقام من «واصل» أو أي ملف Excel، وتُربط تلقائيًّا بالحجوزات.</p>
          <Link className="btn" href="/admin/customers/import">استيراد أرقام</Link>
        </section>
      ) : (
        <>
          <nav className="crm-tiles" aria-label="حالات العملاء">
            {SEGMENTS.map((s) => (
              <Link key={s} href={segment === s ? href({ s: undefined, n: undefined }) : href({ s, n: undefined })} className={`crm-tile crm-${s}${segment === s ? ' on' : ''}`} aria-current={segment === s ? 'true' : undefined}>
                <span><i aria-hidden="true" />{SEGMENT_NAMES[s]}</span><b>{counts[s].toLocaleString('ar-EG')}</b>
              </Link>
            ))}
          </nav>

          <form className="crm-bar" method="get" action="/admin/customers" role="search">
            {segment !== 'all' && <input type="hidden" name="s" value={segment} />}
            <input name="q" type="search" defaultValue={p.q ?? ''} placeholder="بحث بالاسم أو الرقم…" aria-label="بحث" />
            {sort === 'name' && <input type="hidden" name="sort" value="name" />}
            <button className="back" type="submit">بحث</button>
          </form>

          <div className="crm-lh">
            <span>{segment === 'all' ? 'كل العملاء' : SEGMENT_NAMES[segment]} · {shown.length.toLocaleString('ar-EG')}{p.q ? ` نتيجة لـ«${p.q}»` : ''}</span>
            <span className="crm-sort">
              {sort === 'name' ? <Link href={href({ sort: undefined, n: undefined })}>الأحدث تواصلًا</Link> : <b>الأحدث تواصلًا</b>}
              {' · '}
              {sort === 'name' ? <b>بالاسم</b> : <Link href={href({ sort: 'name', n: undefined })}>بالاسم</Link>}
            </span>
          </div>

          {shown.length ? (
            <ul className="crm-list">
              {shown.slice(0, limit).map((c) => (
                <li key={c.id}>
                  <Link href={`/admin/customers/${c.id}`}>
                    <span className="staff-avatar" aria-hidden="true">{c.name ? c.name.trim().charAt(0) : '#'}</span>
                    <span className="crm-row-main">
                      <b>{c.name ?? <span dir="ltr">{showPhone(c.phone)}</span>}</b>
                      <small>{segment === 'all' && <em className={`crm-dot crm-${c.segment}`}>{SEGMENT_NAMES[c.segment]} · </em>}{c.do_not_contact ? 'لا تراسلني · ' : ''}{line(c, now)}</small>
                    </span>
                    <span className="staff-chevron" aria-hidden="true">‹</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="adm-empty">لا أحد هنا{p.q ? ' بهذا البحث' : ''}.</p>}
          {shown.length > limit && <p className="crm-more-link"><Link className="back" href={href({ n: String(limit + PAGE * 2) })}>عرض المزيد ({(shown.length - limit).toLocaleString('ar-EG')})</Link></p>}

          <div className="crm-foot">
            <span>{sendable.toLocaleString('ar-EG')} شخصًا في {segment === 'all' ? 'كل القوائم' : `«${SEGMENT_NAMES[segment]}»`}</span>
            {sendable > 0 && <Link className="btn" href={`/admin/customers/send/new?s=${segment}`}>أرسل لهم إعلانًا</Link>}
          </div>
        </>
      )}
    </main>
  )
}
