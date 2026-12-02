import Link from 'next/link'
import { searchAll, serviceLabel, statusLabel } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dayMonth, money } from '@/lib/format'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'بحث' }

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = ((await searchParams).q ?? '').trim()
  const hits = await searchAll(db, q)
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin">→ اليوم</Link>
      <header className="adm-top"><div><h1 className="h">بحث</h1><p>في كل الرحلات: بالاسم أو الجوال أو الجواز أو رقم الحجز</p></div></header>
      <form className="adm-search" action="/admin/search" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="اكتب حرفين على الأقل" aria-label="بحث" enterKeyHint="search" autoFocus={!q} />
      </form>
      {q.length >= 2 && hits.length === 0 && <p className="adm-empty">لا توجد نتائج لـ «{q}».</p>}
      {hits.length === 50 && <p className="reg-hint">تظهر أول 50 نتيجة. اكتب أكثر لتضييق البحث.</p>}
      <ul className="adm-list">
        {hits.map((b) => (
          <li key={b.id}>
            <Link href={`/admin/bookings/${b.id}`}>
              <span className="adm-row"><strong>{b.lead_name}</strong><span className={`tag ${b.status}`}>{b.status === 'pending' && b.paid > 0 ? 'دفع عربونًا' : statusLabel(b.status)}</span></span>
              <span className="adm-row sub"><span dir="ltr">{b.number}</span><span>{b.trip_name} · {dayMonth(b.depart_date)}</span></span>
              <span className="adm-row sub"><span>{serviceLabel(b.service)} · {b.people_count > 1 ? `${b.people_count} أفراد` : 'فرد'}</span>{staff.role === 'admin' && <b>{b.amount == null ? '—' : `${money(b.amount)} ريال`}</b>}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
