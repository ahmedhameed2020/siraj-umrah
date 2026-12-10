import Link from 'next/link'
import { listCoupons } from '@/lib/discounts'
import { getDb } from '@/lib/env'
import { dayMonth, money } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { listTrips } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'الخصومات' }

export default async function DiscountsPage() {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const today = qatarDate(new Date())
  const [coupons, trips] = await Promise.all([listCoupons(db), listTrips(db)])
  const state = (c: (typeof coupons)[number]) => !c.active ? 'موقوف' : c.valid_until && today > c.valid_until ? 'منتهٍ' : c.max_uses != null && c.uses >= c.max_uses ? 'نفد' : 'فعّال'
  const upcoming = trips.filter((t) => t.return_date >= today && t.status !== 'draft')

  return (
    <main className="adm-main crm-page" data-title="الخصومات">
      <header className="adm-top crm-head">
        <div><h1 className="h">الخصومات</h1><p>كوبونات بمبلغ ثابت، وخصم المجموعات لكل رحلة. لا يُجمع الاثنان: يأخذ الحجز الأكبر.</p></div>
        <Link className="btn" href="/admin/discounts/new">+ كوبون جديد</Link>
      </header>

      <h2 className="staff-group">الكوبونات</h2>
      {coupons.length ? (
        <ul className="crm-list">
          {coupons.map((c) => {
            const st = state(c)
            return (
              <li key={c.id} className={st === 'فعّال' ? undefined : 'disc-off'}>
                <Link href={`/admin/discounts/${c.id}`}>
                  <span className="crm-row-main">
                    <span><code className="disc-code-tag" dir="ltr">{c.code}</code> <b>{money(c.amount)} ر.ق</b></span>
                    <small>{c.trip_name ?? 'كل الرحلات'}{c.valid_until ? ` · حتى ${dayMonth(c.valid_until)}` : ''} · استُخدم {c.uses}{c.max_uses != null ? ` من ${c.max_uses}` : ''}{c.campaign_name ? ` · مع «${c.campaign_name}»` : ''}</small>
                  </span>
                  <span className="staff-note">{st}</span>
                  <span className="staff-chevron" aria-hidden="true">‹</span>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : <p className="adm-empty">لا كوبونات بعد. أنشئ كوبونًا وضعه في إعلان الرحلة.</p>}

      <h2 className="staff-group">خصم المجموعات</h2>
      {upcoming.length ? (
        <ul className="crm-list">
          {upcoming.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/trips/${t.id}#group`}>
                <span className="crm-row-main"><b>{t.name} · {dayMonth(t.depart_date)}</b>
                  <small>{t.group_min && t.group_off ? `من ${t.group_min} أفراد: ${money(t.group_off)} ر.ق عن كل فرد` : 'غير مفعّل'}</small></span>
                <span className="staff-chevron" aria-hidden="true">‹</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="adm-empty">لا رحلات قادمة.</p>}
      <p className="staff-note" style={{ marginTop: 12 }}>كم خُصم في كل رحلة: في <Link href="/admin/numbers">الأرقام</Link>.</p>
    </main>
  )
}
