import Link from 'next/link'
import { PrintButton } from '@/components/PrintButton'
import { getDb } from '@/lib/env'
import { featureState } from '@/lib/features'
import { permissionsOf } from '@/lib/permissions'
import { requireStaff } from '@/lib/session'
import { pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { batchSheet } from '@/lib/visaReport'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'كشف الدفعة' }

export default async function VisaSheetPage({ searchParams }: { searchParams: Promise<{ trip?: string; batch?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = await searchParams
  const trip = await pickTrip(db, qatarDate(new Date()), q.trip)
  if (!(await featureState(db)).visaCentre || !(await permissionsOf(db, staff)).has('visa.view') || !trip) return <main className="adm-main"><p className="adm-empty">ليست لديك صلاحية مركز التأشيرات.</p></main>
  const batch = q.batch ? await db.first<{ id: string; name: string }>('SELECT id, name FROM visa_batches WHERE id = ? AND trip_id = ?', q.batch, trip.id) : null
  const rows = await batchSheet(db, trip.id, batch?.id ?? null)
  const cols = rows.length ? Object.keys(rows[0]) : []
  return (
    <main className="adm-main visa-sheet">
      <div className="no-print visa-sheet-bar">
        <Link className="adm-back" href={`/admin/visa/report?trip=${trip.id}`}>← الدفعات والأرقام</Link>
        <PrintButton />
        <a className="back" href={`/admin/visa/sheet/csv?trip=${trip.id}${batch ? `&batch=${batch.id}` : ''}`}>تنزيل Excel</a>
      </div>
      <h1 className="h">كشف {batch ? batch.name : 'طلبات التأشيرة'}</h1>
      <p>{trip.name}، {rows.length} معتمرين، {new Date().toLocaleDateString('ar-QA-u-nu-latn', { timeZone: 'Asia/Qatar' })}</p>
      {rows.length === 0 ? <p className="adm-empty">لا طلبات في هذا الكشف.</p> : (
        <div className="visa-sheet-table">
          <table>
            <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c} dir={/[A-Za-z0-9]/.test(String(r[c])) && !/[؀-ۿ]/.test(String(r[c])) ? 'ltr' : undefined}>{r[c]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </main>
  )
}
