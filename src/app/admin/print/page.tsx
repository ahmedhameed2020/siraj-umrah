import Link from 'next/link'
import { PrintButton } from '@/components/PrintButton'
import { exportRows } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange } from '@/lib/format'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كشف المعتمرين' }

const COLUMNS = ['رقم الحجز', 'الاسم بالعربية', 'الاسم بالإنجليزية', 'الجنسية', 'رقم الجواز', 'انتهاء الجواز', 'الجوال', 'الغرفة', 'الحافلة', 'حالة الحجز']

export default async function PrintRoster({ searchParams }: { searchParams: Promise<{ trip?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const asked = (await searchParams).trip
  const trip = await pickTrip(db, qatarDate(new Date()), asked)
  if (!trip) return <main className="adm-main"><p className="adm-empty">لا توجد رحلة.</p></main>
  const rows = await exportRows(db, trip.id, staff.role)
  const columns = COLUMNS.filter((c) => !rows.length || c in rows[0])
  return (
    <main className="roster">
      <div className="roster-tools">
        <Link className="adm-link" href={asked ? `/admin/bookings?trip=${trip.id}` : '/admin/bookings'}>→ كل المسجلين</Link>
        <PrintButton />
        <span className="reg-hint">في نافذة الطباعة اختر «حفظ كملف PDF».</span>
      </div>
      <header className="roster-head">
        <img src="/media/emblem.jpg" alt="" width={64} height={67} />
        <div>
          <h1>حملة سراج الحرمين للعمرة · كشف المعتمرين</h1>
          <p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)} · العدد {rows.length} · طُبع <span dir="ltr">{qatarDate(new Date())}</span></p>
        </div>
      </header>
      {rows.length === 0 ? <p className="adm-empty">لم يسجّل أحد بعد.</p> : (
        <table>
          <thead><tr><th>م</th>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                {columns.map((c) => <td key={c} dir={['رقم الحجز', 'الاسم بالإنجليزية', 'رقم الجواز', 'انتهاء الجواز', 'الجوال'].includes(c) ? 'ltr' : undefined}>{r[c]}{c === 'الجنسية' && r['الإقامة'] === 'زائر' ? ' (زائر)' : ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  )
}
